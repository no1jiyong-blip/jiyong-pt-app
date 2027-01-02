"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, ChevronDown, ChevronUp, ChevronLeft, ChevronRight } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { Member, Session, ExerciseRecord, MemberStatusImage } from "@/lib/types";
import { buildSessionNumberMap } from "@/lib/sessionStatus";
import { getTodayISO, addDaysISO } from "@/lib/utils";
import { computeOneRMProgress } from "@/lib/growth";
import { topExerciseNames } from "@/lib/recordSearch";
import { getMemberStatusImageUrl } from "@/lib/statusImageStorage";
import { modalSegmentClass } from "@/lib/uiPresets";
import { JournalMemberSelector, type JournalMemberOption } from "@/components/trainer/JournalMemberSelector";
import { TrainerWorkoutJournalHub } from "@/components/trainer/TrainerWorkoutJournalHub";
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
    if (!focusSessionId) return;
    const target = sessions.find((s) => s.id === focusSessionId);
    if (target) { setModalMode({ type: "edit", session: target }); onFocusConsumed(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusSessionId, sessions]);

  // "+ 새 운동일지" — 아직 아무 것도 생성하지 않고 draft 모드로 모달만 연다
  const openDraft = () => {
    if (!selectedMember) return;
    setModalMode({ type: "draft", copyFromSessionId: null, nextSessionNumber: maxSessionNumber + 1 });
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

    if (session.status === "completed" && selectedMember && selectedMember.used_sessions > 0) {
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
    <div className="px-6 flex flex-col gap-4">
      <JournalMemberSelector members={memberOptions} selectedMemberId={selectedMemberId} onSelectMember={onSelectMember} />

      {selectedMember && (
        <div className="flex items-start gap-3">
          <StatusImageThumbnail key={`img-${selectedMember.id}`} memberId={selectedMember.id} />
          <div className="flex-1 min-w-0">
            <MemberStatsSummary
              key={selectedMember.id}
              member={selectedMember}
              sessions={memberSessions}
              recordsBySession={recordsBySession}
            />
          </div>
        </div>
      )}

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
  member, sessions, recordsBySession,
}: {
  member: Member;
  sessions: Session[];
  recordsBySession: Record<string, ExerciseRecord[]>;
}) {
  const [open, setOpen] = useState(false);
  // 캘린더와 같은 연/월 상태를 공유 — 달을 넘기면 요약 스트립의 "이번 달" 수치도 함께 바뀐다
  const [current, setCurrent] = useState(() => new Date());
  const [statsScope, setStatsScope] = useState<"month" | "cumulative">("month");

  const completedSessions = sessions.filter((s) => s.status === "completed");
  const cancelledSessions = sessions.filter((s) => s.status === "cancelled");

  const todayISO = getTodayISO();
  const fourWeeksAgo = addDaysISO(todayISO, -27);
  const eightWeeksAgo = addDaysISO(todayISO, -55);
  const recent4w = completedSessions.filter((s) => s.date >= fourWeeksAgo).length;
  const prev4w = completedSessions.filter((s) => s.date >= eightWeeksAgo && s.date < fourWeeksAgo).length;
  const trend = recent4w - prev4w;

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

  const topNames = topExerciseNames(sessions, recordsBySession, [], 1);
  const primary = topNames[0] ? { name: topNames[0], ...computeOneRMProgress(topNames[0], sessions, recordsBySession) } : null;

  // 캘린더 하단 "주목할 만한 변화" — 4개 KPI 카드·긴 범례 대신 1~2줄로만 압축
  const weightLine = !primary || !primary.latest
    ? null
    : !primary.first || primary.first.weight === primary.latest.weight
    ? `${primary.name} ${primary.latest.weight}kg 유지 중`
    : `${primary.name} ${primary.first.weight}kg → ${primary.latest.weight}kg`;
  const paceLine = trend > 0
    ? `최근 4주 페이스 +${trend}회 증가`
    : trend < 0
    ? `최근 4주 페이스 ${trend}회 감소`
    : "최근 4주 페이스 변화 없음";

  return (
    <section className="flex flex-col gap-2">
      <button
        onClick={() => setOpen((v) => !v)}
        className="tap-haptic w-full flex items-center justify-between gap-3 rounded-2xl px-4 py-3"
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
          className="rounded-2xl flex flex-col gap-3 px-4 py-3.5 anim-fade-slide"
          style={{ background: "#141414", border: "1px solid rgba(255,255,255,0.06)" }}
        >
          {/* 출석률·페이스·완료·결석·취소 1줄 요약 — 4칸 큰 카드 대신 컴팩트한 스트립 */}
          <div className="flex flex-col gap-2">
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
            <div className="flex items-center gap-2.5 overflow-x-auto text-[11px] font-cond text-ink-3 leading-none">
              <span className="shrink-0">
                출석률{" "}
                <b className="text-ink-1 tabular-nums">
                  {statsScope === "month" ? `${monthAttendanceRate}%` : attendanceRate === null ? "—" : `${attendanceRate}%`}
                </b>
              </span>
              <span className="w-px h-3 shrink-0" style={{ background: "rgba(255,255,255,0.08)" }} />
              <span className="shrink-0">
                페이스 <b className="text-ink-1 tabular-nums">주 {statsScope === "month" ? monthWeeklyPace : weeklyPace}회</b>
              </span>
              <span className="w-px h-3 shrink-0" style={{ background: "rgba(255,255,255,0.08)" }} />
              <span className="shrink-0">
                완료 <b className="text-ink-1 tabular-nums">{statsScope === "month" ? monthCompletedCount : completedSessions.length}</b>회
              </span>
              <span className="w-px h-3 shrink-0" style={{ background: "rgba(255,255,255,0.08)" }} />
              <span className="shrink-0">
                결석·취소 <b className="text-ink-1 tabular-nums">{statsScope === "month" ? monthCancelledCount : cancelledSessions.length}</b>회
              </span>
            </div>
          </div>

          <MiniJournalCalendar sessions={sessions} current={current} onNavigate={setCurrent} />

          <div className="flex flex-col gap-0.5 pt-2.5 border-t border-white/[0.06]">
            {weightLine && <p className="text-xs font-cond text-neutral-300">{weightLine}</p>}
            <p className="text-xs font-cond text-neutral-300">{paceLine}</p>
          </div>
        </div>
      )}
    </section>
  );
}

/* 4개 KPI 카드·긴 범례 없이 — 완료(출석) 날짜엔 선명한 점, 결석·취소 날짜엔
   다른 색 점, 오늘 날짜엔 미세한 링으로만 구분하는 미니멀 월간 캘린더.
   요일 라벨은 흐리게 낮춰 날짜 숫자가 먼저 읽히게 한다 */
function MiniJournalCalendar({
  sessions, current, onNavigate,
}: {
  sessions: Session[];
  current: Date;
  onNavigate: (d: Date) => void;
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
  const today = getTodayISO();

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
      <div className="grid grid-cols-7 gap-1">
        {["일", "월", "화", "수", "목", "금", "토"].map((d) => (
          <div key={d} className="text-center text-[9px] font-cond text-ink-4 opacity-50 leading-none py-0.5">{d}</div>
        ))}
        {cells.map((day, i) => {
          if (!day) return <div key={`e-${i}`} className="h-6" />;
          const iso = toISO(day);
          const done = completedDates.has(iso);
          const cancelledDay = !done && cancelledDates.has(iso);
          const isToday = iso === today;
          return (
            <div key={iso} className="h-6 flex flex-col items-center justify-center gap-0.5">
              <span
                className="flex items-center justify-center rounded-full font-cond text-[10px] tabular-nums leading-none text-ink-1"
                style={{ width: 16, height: 16, border: isToday ? "1px solid rgba(211,255,82,0.55)" : "1px solid transparent" }}
              >
                {day}
              </span>
              <span
                className="rounded-full"
                style={{
                  width: 4,
                  height: 4,
                  background: done ? "var(--volt)" : cancelledDay ? "var(--danger)" : "transparent",
                }}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* 선택한 회원의 대표 상태 이미지를 운동일지 탭 상단에 작게 보여주는 썸네일 —
   정보·CS에서 지정한 "대표" 이미지를 우선 쓰고, 지정된 게 없으면 최근 사진으로
   자연스럽게 대체한다. 등록된 이미지가 아예 없으면 아무것도 렌더링하지 않고
   조용히 숨긴다 — 이 탭에는 업로드 폼을 두지 않는다(정보·CS 전담) */
function StatusImageThumbnail({ memberId }: { memberId: string }) {
  const [image, setImage] = useState<MemberStatusImage | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setImage(null);
    setUrl(null);
    (async () => {
      const { data } = await supabase
        .from("member_status_images")
        .select("*")
        .eq("member_id", memberId)
        .order("is_primary", { ascending: false })
        .order("captured_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (cancelled) return;
      const img = (data as MemberStatusImage | null) ?? null;
      setImage(img);
      if (img) {
        const signed = await getMemberStatusImageUrl(img.storage_path);
        if (!cancelled) setUrl(signed);
      }
    })();
    return () => { cancelled = true; };
  }, [memberId]);

  if (!image) return null;

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="tap-haptic shrink-0 rounded-xl overflow-hidden"
        style={{ width: 56, height: 56, background: "var(--pt-3)", border: "1px solid rgba(255,255,255,0.08)" }}
      >
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Loader2 size={14} className="animate-spin text-ink-4" />
          </div>
        )}
      </button>

      {open && url && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-sm p-4"
          onClick={() => setOpen(false)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="" className="max-w-full rounded-2xl object-contain" style={{ maxHeight: "80vh" }} />
        </div>
      )}
    </>
  );
}
