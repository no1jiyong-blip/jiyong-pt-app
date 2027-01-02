"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { Member, Session, ExerciseRecord, PersonalLog } from "@/lib/types";
import { buildSessionNumberMap } from "@/lib/sessionStatus";
import { isSessionConsumingQuota } from "@/lib/sessionQuota";
import { getTodayISO, addDaysISO } from "@/lib/utils";
import { modalSegmentClass } from "@/lib/uiPresets";
import { JournalMemberSelector, type JournalMemberOption } from "@/components/trainer/JournalMemberSelector";
import { TrainerWorkoutJournalHub } from "@/components/trainer/TrainerWorkoutJournalHub";
import { TrainerMissionCard } from "@/components/trainer/TrainerMissionCard";
import { LiveRecordModal, type LiveRecordModalMode } from "@/components/trainer/LiveRecordModal";
import { InlineSpinner } from "@/components/shared/LoadingUI";

interface Props {
  members: Member[];
  sessions: Session[]; // 전체 회원의 세션 (전역 상태)
  selectedMemberId: string | null;
  onSelectMember: (memberId: string) => void;
  focusSessionId: string | null;
  onFocusConsumed: () => void;
  onUpdate: () => void; // 전역 loadData — 세션/회원 변경 시 호출하면 통계 탭까지 즉시 반영됨
}

export function TrainerJournalSection({
  members, sessions, selectedMemberId, onSelectMember, focusSessionId, onFocusConsumed, onUpdate,
}: Props) {
  const [recordsBySession, setRecordsBySession] = useState<Record<string, ExerciseRecord[]>>({});
  const [loadingRecords, setLoadingRecords] = useState(false);
  // 선택 회원의 자율 개인운동 기록(personal_logs) — 개인 운동통계 캘린더·선택 날짜
  // 카드에서 PT 수업 일지와 합산해 보여주기 위해 별도로 조회
  const [personalLogs, setPersonalLogs] = useState<PersonalLog[]>([]);
  // null = 모달 닫힘. "저장"을 누르기 전까지는 draft 모드에서 DB에 아무 것도 생성되지 않는다
  const [modalMode, setModalMode] = useState<LiveRecordModalMode | null>(null);

  const selectedMember = members.find((m) => m.id === selectedMemberId) ?? null;
  const memberSessions = selectedMemberId ? sessions.filter((s) => s.member_id === selectedMemberId) : [];
  const completedSessions = memberSessions.filter((s) => s.status === "completed");
  // 완료/예정 전체에 걸쳐 회차 번호를 한 번만 계산(?회차 보완 포함)
  const sessionNumberMap = buildSessionNumberMap(memberSessions);
  const maxSessionNumber = Math.max(0, ...Object.values(sessionNumberMap));

  // 회원 목록 화면과 동일하게 명시적 is_active 플래그 기준 — 잔여 세션이
  // 0이어도(재등록 전) 비활성으로 분류하지 않는다
  const memberOptions: JournalMemberOption[] = members.map((m) => ({
    id: m.id, name: m.name, isActive: m.is_active !== false,
  }));

  useEffect(() => {
    if (!selectedMemberId) { setRecordsBySession({}); return; }
    const ids = memberSessions.map((s) => s.id);
    if (ids.length === 0) { setRecordsBySession({}); return; }
    (async () => {
      setLoadingRecords(true);
      const { data: recs } = await supabase
        .from("exercise_records").select("*").in("session_id", ids).order("created_at", { ascending: true });
      const grouped: Record<string, ExerciseRecord[]> = {};
      (recs as ExerciseRecord[] | null ?? []).forEach((r) => { (grouped[r.session_id] ??= []).push(r); });
      setRecordsBySession(grouped);
      setLoadingRecords(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMemberId, sessions]);

  useEffect(() => {
    if (!selectedMemberId) { setPersonalLogs([]); return; }
    (async () => {
      const { data } = await supabase
        .from("personal_logs").select("*").eq("member_id", selectedMemberId).order("log_date", { ascending: false });
      setPersonalLogs((data ?? []) as PersonalLog[]);
    })();
  }, [selectedMemberId]);

  useEffect(() => {
    if (!focusSessionId) return;
    const target = sessions.find((s) => s.id === focusSessionId);
    if (target) { setModalMode({ type: "edit", session: target }); onFocusConsumed(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusSessionId, sessions]);

  // "+ 새 운동일지" — 아직 아무 것도 생성하지 않고 draft 모드로 모달만 연다.
  // 개인 운동통계 캘린더에서 특정 날짜를 선택해 작성할 때는 forDate로 그 날짜를 그대로 넘겨준다
  const openDraft = (forDate?: string) => {
    if (!selectedMember) return;
    setModalMode({ type: "draft", copyFromSessionId: null, nextSessionNumber: maxSessionNumber + 1, initialDate: forDate });
  };

  // 운동일지 카드 삭제 — 연결된 exercise_records까지 함께 지우고, 완료 회차였다면
  // 차감된 세션 1회를 복구한 뒤 전역 데이터를 갱신해 목록/캘린더/잔여 횟수에 바로 반영
  const deleteSession = async (session: Session) => {
    const { error: deleteRecordsError } = await supabase
      .from("exercise_records")
      .delete()
      .eq("session_id", session.id);
    if (deleteRecordsError) {
      console.error("[TrainerJournalSection] exercise_records delete failed:", deleteRecordsError);
    }

    const { error: deleteSessionError } = await supabase.from("sessions").delete().eq("id", session.id);
    if (deleteSessionError) {
      console.error("[TrainerJournalSection] session delete failed:", deleteSessionError);
      alert(`삭제에 실패했습니다.\n${deleteSessionError.message}`);
      return;
    }

    // 완료든 결석이든 소진된(quota 차감된) 회차를 지우는 거라면 used_sessions도 함께
    // 복구해야 한다 — 결석 삭제를 빠뜨리면 RosterCard에서 결석 처리 시 올라간 used_sessions가
    // 영영 복구되지 않아 "PT N회차"·잔여 세션이 실제 데이터와 계속 어긋나는 원인이 된다
    if (isSessionConsumingQuota(session) && selectedMember && selectedMember.used_sessions > 0) {
      const { error: usedSessionsError } = await supabase
        .from("members")
        .update({ used_sessions: selectedMember.used_sessions - 1 })
        .eq("id", selectedMember.id);
      if (usedSessionsError) {
        console.error("[TrainerJournalSection] members.used_sessions revert failed:", usedSessionsError);
      }
    }

    onUpdate();
  };

  return (
    <div className="px-6 pb-28 flex flex-col gap-4">
      <JournalMemberSelector members={memberOptions} selectedMemberId={selectedMemberId} onSelectMember={onSelectMember} />

      {selectedMember && (
        <MemberStatsSummary
          key={selectedMember.id}
          member={selectedMember}
          sessions={memberSessions}
          recordsBySession={recordsBySession}
          personalLogs={personalLogs}
          sessionNumberMap={sessionNumberMap}
          onCreateNew={openDraft}
          onEditSession={(s) => setModalMode({ type: "edit", session: s })}
        />
      )}

      {selectedMember && <TrainerMissionCard key={`mission-${selectedMember.id}`} memberId={selectedMember.id} />}

      {!selectedMember ? (
        <p className="text-ink-3 font-cond text-sm text-center py-10">회원을 선택하면 운동일지를 볼 수 있어요</p>
      ) : loadingRecords ? (
        <div className="py-12"><InlineSpinner label="운동일지 불러오는 중" /></div>
      ) : (
        <TrainerWorkoutJournalHub
          key={selectedMember.id}
          sessions={memberSessions}
          recordsBySession={recordsBySession}
          sessionNumberMap={sessionNumberMap}
          onCreateNew={openDraft}
          onEditSession={(s) => setModalMode({ type: "edit", session: s })}
          onDeleteSession={deleteSession}
        />
      )}

      {modalMode && selectedMember && (
        <LiveRecordModal
          mode={modalMode}
          memberId={selectedMember.id}
          memberName={selectedMember.name}
          memberUsedSessions={selectedMember.used_sessions}
          memberSessions={memberSessions}
          memberRecordsBySession={recordsBySession}
          onClose={() => setModalMode(null)}
          onSaved={onUpdate}
        />
      )}
    </div>
  );
}

/* 선택한 회원의 개인 운동통계 요약 — 일지 리스트 흐름을 해치지 않도록 기본
   접힌 상태로 두고, 접혀 있을 때도 핵심 수치(완료 횟수)는 한 줄로 바로
   보이게 한다. 자율 운동(personalLogs)은 숙제/모니터링 배제 방향에 맞춰
   집계에서 제외하고 PT 기록(exercise_records)만 사용한다. */
function MemberStatsSummary({
  member, sessions, recordsBySession, personalLogs, sessionNumberMap, onCreateNew, onEditSession,
}: {
  member: Member;
  sessions: Session[];
  recordsBySession: Record<string, ExerciseRecord[]>;
  personalLogs: PersonalLog[];
  sessionNumberMap: Record<string, number>;
  onCreateNew: (forDate?: string) => void;
  onEditSession: (session: Session) => void;
}) {
  const [open, setOpen] = useState(false);
  // 캘린더와 같은 연/월 상태를 공유 — 달을 넘기면 요약 스트립의 "이번 달" 수치도 함께 바뀐다
  const [current, setCurrent] = useState(() => new Date());
  const [statsScope, setStatsScope] = useState<"month" | "cumulative">("month");
  // 캘린더에서 탭한 날짜 — 기본값은 오늘, 하단 "선택 날짜 운동 기록" 카드와 실시간 연동
  const [selectedDate, setSelectedDate] = useState(() => getTodayISO());

  const completedSessions = sessions.filter((s) => s.status === "completed");
  const cancelledSessions = sessions.filter((s) => s.status === "cancelled");

  const todayISO = getTodayISO();
  const fourWeeksAgo = addDaysISO(todayISO, -27);
  const recent4w = completedSessions.filter((s) => s.date >= fourWeeksAgo).length;

  // 누적 — 전체 기간 기준 출석률/페이스
  const consumedCount = completedSessions.length + cancelledSessions.length;
  const attendanceRate = consumedCount > 0 ? Math.round((completedSessions.length / consumedCount) * 100) : null;
  const weeklyPace = (recent4w / 4).toFixed(1);

  // 이번 달 — 캘린더에 현재 표시된 연/월 기준(달을 넘기면 같이 바뀐다)
  const year = current.getFullYear();
  const month = current.getMonth();
  const pad = (n: number) => String(n).padStart(2, "0");
  const monthKey = `${year}-${pad(month + 1)}`;
  const monthCompletedCount = completedSessions.filter((s) => s.date.startsWith(monthKey)).length;
  const monthCancelledCount = cancelledSessions.filter((s) => s.date.startsWith(monthKey)).length;
  const monthConsumed = monthCompletedCount + monthCancelledCount;
  const monthAttendanceRate = monthConsumed > 0 ? Math.round((monthCompletedCount / monthConsumed) * 100) : 0;
  const isCurrentMonth = year === new Date().getFullYear() && month === new Date().getMonth();
  const daysElapsedInMonth = isCurrentMonth ? new Date().getDate() : new Date(year, month + 1, 0).getDate();
  const monthWeeklyPace = (monthCompletedCount / (daysElapsedInMonth / 7)).toFixed(1);

  // 선택한 날짜의 운동 기록 — 같은 날짜에 잡힌 세션(없으면 null)과 그 세션의 종목 기록,
  // 그리고 같은 날짜의 자율 개인운동 기록(PT 세션 유무와 무관하게 별도로 존재 가능)
  const selectedSession = sessions.find((s) => s.date === selectedDate) ?? null;
  const selectedRecords = selectedSession ? recordsBySession[selectedSession.id] ?? [] : [];
  const selectedSessionNumber = selectedSession ? sessionNumberMap[selectedSession.id] : undefined;
  const selectedPersonalLogs = useMemo(
    () => personalLogs.filter((p) => p.log_date === selectedDate),
    [personalLogs, selectedDate]
  );
  // 캘린더 도트 구분용 — PT 수업 없이 개인운동만 기록된 날짜 집합(PT 완료일과는 별도 마커로 표시)
  const personalLogDates = useMemo(() => new Set(personalLogs.map((p) => p.log_date)), [personalLogs]);

  return (
    <section className="flex flex-col gap-2">
      <button
        onClick={() => setOpen((v) => !v)}
        className="tap-haptic w-full min-w-0 max-w-full overflow-x-clip flex items-center justify-between gap-3 rounded-2xl px-4 py-3"
        style={{ background: "#141414", border: "1px solid rgba(255,255,255,0.06)" }}
      >
        <div className="flex items-center gap-3 min-w-0 flex-wrap text-[11px] font-cond text-ink-3 leading-none">
          <span className="font-cond font-bold text-ink-0 text-sm shrink-0">개인 운동통계</span>
          <span>
            PT <b className="text-ink-1 tabular-nums">{member.used_sessions}/{member.total_sessions}</b>회 · 이번달{" "}
            <b className="text-ink-1 tabular-nums">{monthCompletedCount}</b>회 참석
          </span>
        </div>
        {open ? <ChevronUp size={16} className="text-ink-3 shrink-0" /> : <ChevronDown size={16} className="text-ink-3 shrink-0" />}
      </button>

      {open && (
        <div
          className="rounded-2xl min-w-0 max-w-full overflow-x-clip flex flex-col gap-3 px-4 py-3.5 anim-fade-slide"
          style={{ background: "#141414", border: "1px solid rgba(255,255,255,0.06)" }}
        >
          <div className="flex items-center gap-1 self-start">
            {([
              ["month", "이번 달"],
              ["cumulative", "누적"],
            ] as [typeof statsScope, string][]).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatsScope(key)}
                className={modalSegmentClass(statsScope === key, "tap-haptic px-2.5 py-1 rounded-md font-cond font-bold text-[10px] leading-none transition-colors")}
              >
                {label}
              </button>
            ))}
          </div>

          {/* 출석률·페이스·완료·결석 4칸 독립형 미니 카드 */}
          <div className="grid grid-cols-4 gap-2 min-w-0">
            <MiniStatCard
              label="출석률"
              value={statsScope === "month" ? `${monthAttendanceRate}%` : attendanceRate === null ? "—" : `${attendanceRate}%`}
              accent
            />
            <MiniStatCard label="주 페이스" value={`${statsScope === "month" ? monthWeeklyPace : weeklyPace}회`} />
            <MiniStatCard label="완료" value={`${statsScope === "month" ? monthCompletedCount : completedSessions.length}회`} />
            <MiniStatCard label="결석" value={`${statsScope === "month" ? monthCancelledCount : cancelledSessions.length}회`} />
          </div>

          <MiniJournalCalendar
            sessions={sessions}
            personalLogDates={personalLogDates}
            current={current}
            onNavigate={setCurrent}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
          />

          <SelectedDateJournalCard
            dateISO={selectedDate}
            session={selectedSession}
            records={selectedRecords}
            personalLogs={selectedPersonalLogs}
            sessionNumber={selectedSessionNumber}
            onCreateNew={() => onCreateNew(selectedDate)}
            onEditSession={() => selectedSession && onEditSession(selectedSession)}
          />
        </div>
      )}
    </section>
  );
}

/* PT 수업 잔여 회차 카드 등과 동일하게 무테 다크 면으로 통일한 4칸 미니 통계 카드 */
function MiniStatCard({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="bg-white/[0.04] rounded-xl p-3 flex flex-col gap-1 min-w-0">
      <span className="text-[10px] font-cond text-neutral-400 leading-none truncate">{label}</span>
      <span
        className="text-sm font-cond font-bold tabular-nums leading-none truncate"
        style={{ color: accent ? "#2FD172" : "#ffffff" }}
      >
        {value}
      </span>
    </div>
  );
}

/* 같은 exercise_name으로 여러 세트가 서로 다른 중량/횟수로 기록된 경우
   "60kg 12회 · 80kg 10회"처럼 나열하고, 한 종목에 기록이 하나뿐이면
   "40kg 12회 · 4세트"처럼 세트 수까지 붙여 보여준다. PT 종목 기록(ExerciseRecord)과
   자율 개인운동 기록(PersonalLog)이 공통으로 가진 필드만 써서 두 타입 모두에 재사용 */
function groupRecordsForDisplay(
  records: { exercise_name: string; weight: number | null; reps: number | null; sets: number | null }[]
): { name: string; line: string }[] {
  const order: string[] = [];
  const byName = new Map<string, typeof records>();
  records.forEach((r) => {
    if (!byName.has(r.exercise_name)) { byName.set(r.exercise_name, []); order.push(r.exercise_name); }
    byName.get(r.exercise_name)!.push(r);
  });
  return order.map((name) => {
    const recs = byName.get(name)!;
    const weightReps = (r: (typeof records)[number]) => {
      const parts: string[] = [];
      if (r.weight != null) parts.push(`${r.weight}kg`);
      if (r.reps != null) parts.push(`${r.reps}회`);
      return parts.join(" ");
    };
    if (recs.length === 1) {
      const r = recs[0];
      const base = weightReps(r);
      const line = r.sets != null ? (base ? `${base} · ${r.sets}세트` : `${r.sets}세트`) : base;
      return { name, line };
    }
    return { name, line: recs.map(weightReps).filter(Boolean).join(" · ") };
  });
}

function formatMonthDayWeekday(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(y, m - 1, d);
  const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(m)}월 ${pad(d)}일 (${weekdays[dt.getDay()]})`;
}

/* 캘린더에서 선택한 날짜의 운동 기록 — PT 세션 종목·세트와 자율 개인운동 기록을
   각각 "PT N회차"/"개인운동" 배지로 구분해 함께 보여준다. 둘 다 없으면 "이날은
   운동 기록이 없어요" 안내와 새 운동일지 작성 버튼(PT 전용, 개인운동은 회원 본인만
   기록 가능하므로 트레이너 화면에서 대신 작성하지 않는다)을 보여준다 */
function SelectedDateJournalCard({
  dateISO, session, records, personalLogs, sessionNumber, onCreateNew, onEditSession,
}: {
  dateISO: string;
  session: Session | null;
  records: ExerciseRecord[];
  personalLogs: PersonalLog[];
  sessionNumber: number | undefined;
  onCreateNew: () => void;
  onEditSession: () => void;
}) {
  const grouped = useMemo(() => groupRecordsForDisplay(records), [records]);
  const personalGrouped = useMemo(() => groupRecordsForDisplay(personalLogs), [personalLogs]);
  const hasAnyRecord = session !== null || personalLogs.length > 0;

  return (
    <div className="rounded-xl p-3 flex flex-col gap-3" style={{ background: "rgba(255,255,255,0.04)" }}>
      <span className="text-xs font-cond font-bold text-ink-0 leading-none">{formatMonthDayWeekday(dateISO)} 운동 기록</span>

      {!hasAnyRecord && (
        <p className="text-xs font-cond text-ink-4">이날은 운동 기록이 없어요</p>
      )}

      {session && (
        <div className="flex flex-col gap-1.5">
          <span className="w-fit shrink-0 text-[10px] font-cond font-bold px-1.5 py-0.5 rounded leading-none" style={{ background: "rgba(255,255,255,0.06)", color: "var(--ink-3)" }}>
            {sessionNumber ? `PT ${sessionNumber}회차` : "PT 수업"}
          </span>
          {grouped.length > 0 ? (
            <div className="flex flex-col gap-1">
              {grouped.map((g) => (
                <p key={g.name} className="text-xs font-cond text-neutral-300 leading-relaxed">
                  <b className="text-ink-1">{g.name}</b> {g.line}
                </p>
              ))}
            </div>
          ) : (
            <p className="text-xs font-cond text-ink-4">아직 입력된 종목이 없어요</p>
          )}
        </div>
      )}

      {personalGrouped.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="w-fit shrink-0 text-[10px] font-cond font-bold px-1.5 py-0.5 rounded leading-none" style={{ background: "rgba(91,168,255,0.12)", color: "#5BA8FF" }}>
            개인운동
          </span>
          <div className="flex flex-col gap-1">
            {personalGrouped.map((g) => (
              <p key={g.name} className="text-xs font-cond text-neutral-300 leading-relaxed">
                <b className="text-ink-1">{g.name}</b> {g.line}
              </p>
            ))}
          </div>
        </div>
      )}

      <div className="flex justify-end pt-0.5">
        {session ? (
          <button
            type="button"
            onClick={onEditSession}
            className="tap-haptic flex items-center gap-1 text-[11px] font-cond font-bold"
            style={{ color: "#2FD172" }}
          >
            수정하기
            <ChevronRight size={12} />
          </button>
        ) : (
          <button
            type="button"
            onClick={onCreateNew}
            className="tap-haptic flex items-center gap-1 px-3 py-1.5 rounded-full font-cond font-bold text-[11px] leading-none text-white"
            style={{ background: "linear-gradient(135deg, #2FD172, #169C53)" }}
          >
            <Plus size={12} strokeWidth={3} />
            운동 일지 작성하기
          </button>
        )}
      </div>
    </div>
  );
}

/* 4개 KPI 카드·긴 범례 없이 — 완료(출석) 날짜엔 선명한 점, 결석·취소 날짜엔
   다른 색 점, 오늘 날짜엔 미세한 링으로만 구분하는 미니멀 월간 캘린더.
   요일 라벨은 흐리게 낮춰 날짜 숫자가 먼저 읽히게 한다 */
function MiniJournalCalendar({
  sessions, personalLogDates, current, onNavigate, selectedDate, onSelectDate,
}: {
  sessions: Session[];
  personalLogDates: Set<string>;
  current: Date;
  onNavigate: (d: Date) => void;
  selectedDate: string;
  onSelectDate: (iso: string) => void;
}) {
  const year = current.getFullYear();
  const month = current.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const pad = (n: number) => String(n).padStart(2, "0");
  const toISO = (day: number) => `${year}-${pad(month + 1)}-${pad(day)}`;
  const cells: (number | null)[] = [
    ...Array(firstDay).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  const completedDates = useMemo(
    () => new Set(sessions.filter((s) => s.status === "completed").map((s) => s.date)),
    [sessions]
  );
  const cancelledDates = useMemo(
    () => new Set(sessions.filter((s) => s.status === "cancelled").map((s) => s.date)),
    [sessions]
  );

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="font-cond text-xs font-bold tabular-nums text-ink-1">{year}년 {month + 1}월</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onNavigate(new Date(year, month - 1, 1))}
            aria-label="이전 달"
            className="tap-haptic p-1 text-ink-3 hover:text-ink-0"
          >
            <ChevronLeft size={13} />
          </button>
          <button
            type="button"
            onClick={() => onNavigate(new Date(year, month + 1, 1))}
            aria-label="다음 달"
            className="tap-haptic p-1 text-ink-3 hover:text-ink-0"
          >
            <ChevronRight size={13} />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-1.5">
        {["일", "월", "화", "수", "목", "금", "토"].map((d, i) => (
          <div
            key={d}
            className="text-center text-[10px] font-cond leading-none py-1"
            style={{ color: i === 0 ? "rgba(255,120,120,0.7)" : i === 6 ? "rgba(120,170,255,0.7)" : "var(--ink-4)" }}
          >
            {d}
          </div>
        ))}
        {cells.map((day, i) => {
          if (!day) return <div key={`e-${i}`} className="h-9" />;
          const iso = toISO(day);
          const done = completedDates.has(iso);
          const cancelledDay = !done && cancelledDates.has(iso);
          const hasPersonalLog = personalLogDates.has(iso);
          // 점 색 우선순위: PT 완료(에메랄드) > 결석·취소(레드) > 개인운동만 있는 날(차분한 보조 톤)
          const dotColor = done ? "#2FD172" : cancelledDay ? "var(--danger)" : hasPersonalLog ? "rgba(91,168,255,0.8)" : "transparent";
          // PT 완료와 개인운동이 같은 날 겹치면 날짜 원에 옅은 링을 더해 "추가 기록 있음"을 표시
          const hasExtraActivity = done && hasPersonalLog;
          const isSelected = iso === selectedDate;
          return (
            <button
              key={iso}
              type="button"
              onClick={() => onSelectDate(iso)}
              className="tap-haptic h-9 flex flex-col items-center justify-center gap-0.5"
            >
              <span
                className={isSelected ? "flex items-center justify-center rounded-full font-cond font-semibold mx-auto transition-all" : "flex items-center justify-center rounded-full font-cond leading-none text-ink-1"}
                style={
                  isSelected
                    ? { width: 28, height: 28, background: "#169C53", color: "#fff", fontSize: 12 }
                    : {
                        width: 28,
                        height: 28,
                        fontSize: 11,
                        boxShadow: hasExtraActivity ? "0 0 0 1px rgba(91,168,255,0.5)" : undefined,
                      }
                }
              >
                {day}
              </span>
              <span
                className="rounded-full mx-auto"
                style={{
                  width: 4,
                  height: 4,
                  marginTop: 2,
                  background: dotColor,
                }}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}

