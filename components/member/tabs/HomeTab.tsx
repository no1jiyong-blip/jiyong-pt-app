"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, ChevronRight, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { Member, Session, ExerciseRecord, PersonalLog, Homework } from "@/lib/types";
import { calcOneRM } from "@/lib/types";
import { getTodayISO, getWeekStartISO, addDaysISO, parseHomeworkCategory } from "@/lib/utils";
import { getNextUpcomingMemberSession, type MemberSessionRecord } from "@/lib/memberSession";
import { buildSessionNumberMap } from "@/lib/sessionStatus";
import { modalCancelClass } from "@/lib/uiPresets";
import { TabHeader } from "@/components/member/TabHeader";
import { SmartCalendar } from "@/components/member/SmartCalendar";
import { PersonalWorkoutModal } from "@/components/shared/PersonalWorkoutModal";

interface Props {
  member: Member;
  sessions: Session[];
  recordsBySession: Record<string, ExerciseRecord[]>;
  personalLogs: PersonalLog[];
  homework: Homework[];
  onUpdate: () => void;
}

/* "오늘/내일/M월 D일(요일) · 오전·오후 HH:MM" — 다음 수업 카드 전용 상대 일자 표기 */
function formatRelativeDayTime(dateISO: string, time: string | null, todayISO: string): string {
  const tomorrowISO = addDaysISO(todayISO, 1);
  const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
  const dayLabel =
    dateISO === todayISO
      ? "오늘"
      : dateISO === tomorrowISO
      ? "내일"
      : (() => {
          const [y, m, d] = dateISO.split("-").map(Number);
          const dt = new Date(y, (m ?? 1) - 1, d);
          return `${m}월 ${d}일(${weekdays[dt.getDay()]})`;
        })();
  if (!time) return dayLabel;
  const [h, m] = time.split(":").map(Number);
  const period = h < 12 ? "오전" : "오후";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${dayLabel} ${period} ${h12}:${String(m).padStart(2, "0")}`;
}

/* 같은 종목이 여러 세트로 기록된 경우 "60kg 12회 · 80kg 10회"처럼,
   한 건뿐이면 "40kg 12회 · 4세트"처럼 묶어서 보여준다(트레이너 화면과 동일한 규칙) */
function groupRecordsForDisplay(records: ExerciseRecord[]): { name: string; line: string }[] {
  const order: string[] = [];
  const byName = new Map<string, ExerciseRecord[]>();
  records.forEach((r) => {
    if (!byName.has(r.exercise_name)) { byName.set(r.exercise_name, []); order.push(r.exercise_name); }
    byName.get(r.exercise_name)!.push(r);
  });
  return order.map((name) => {
    const recs = byName.get(name)!;
    const weightReps = (r: ExerciseRecord) => {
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

/* "스케줄 확인" 클릭 시 여는 다음 수업 운동 프로그램 상세 모달 — 트레이너가
   미리 입력해 둔 해당 회차 종목(exercise_records)을 보여주고, 아직 아무 것도
   입력되지 않았으면 안내 문구만 보여준다 */
function NextSessionProgramModal({
  session, records, sessionLabel, sessionNumber, onClose,
}: {
  session: MemberSessionRecord;
  records: ExerciseRecord[];
  sessionLabel: string;
  sessionNumber: number | undefined;
  onClose: () => void;
}) {
  const grouped = useMemo(() => groupRecordsForDisplay(records), [records]);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)" }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-md rounded-3xl p-6 flex flex-col gap-5 anim-fade-slide" style={{ background: "#1C1C1F", border: "1px solid rgba(255,255,255,0.08)" }}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h3 className="font-display text-xl text-ink-0 tracking-wide leading-none">다음 수업 운동 프로그램</h3>
            <p className="text-sm font-cond tabular-nums text-neutral-300 leading-none">
              {sessionLabel}
              {sessionNumber ? ` · PT ${sessionNumber}회차` : ""}
            </p>
          </div>
          <button type="button" onClick={onClose} className="tap-haptic shrink-0 text-ink-3 hover:text-ink-0">
            <X size={20} />
          </button>
        </div>

        <p className="text-base font-cond font-bold text-ink-0 leading-snug">
          {session.title || "운동 프로그램"}
        </p>

        {grouped.length > 0 ? (
          <div className="flex flex-col gap-2">
            {grouped.map((g) => (
              <div key={g.name} className="rounded-xl px-3.5 py-3 flex items-center justify-between gap-3" style={{ background: "rgba(255,255,255,0.04)" }}>
                <span className="text-sm font-cond font-bold text-ink-0">{g.name}</span>
                <span className="text-xs font-cond tabular-nums text-neutral-300 shrink-0">{g.line}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm font-cond text-neutral-400 py-2">예정된 운동 프로그램이 아직 등록되지 않았어요</p>
        )}

        <button type="button" onClick={onClose} className={modalCancelClass("w-full")}>
          닫기
        </button>
      </div>
    </div>
  );
}

export function HomeTab({ member, sessions, recordsBySession, personalLogs, homework, onUpdate }: Props) {
  const today = getTodayISO();
  // 렌더마다 새로 읽어서 "당일 수업 시작 시각이 지났는지"가 항상 최신 시각 기준으로 반영되게 함
  const now = new Date();
  const [pastLogDate, setPastLogDate] = useState<string | null>(null);
  const [showProgramModal, setShowProgramModal] = useState(false);
  const [missionItems, setMissionItems] = useState(homework);
  // 트레이너가 숙제를 추가/수정한 뒤 app/member/page.tsx의 30초 폴링이 homework prop을
  // 새로 내려줘도, 이 탭이 마운트된 채로 계속 떠 있으면(= 회원이 홈 탭을 벗어나지 않으면)
  // 위 useState 초기값은 마운트 시점 스냅샷에 그대로 고정돼 있어서 영영 반영되지 않았다.
  // MissionTab과 동일하게 prop이 바뀔 때마다 로컬 상태를 다시 맞춰준다.
  useEffect(() => setMissionItems(homework), [homework]);

  /* PB 맵 — 과거 날짜 개인 운동 기록 모달의 PB 판정용 */
  const pbMap = useMemo(() => {
    const map = new Map<string, number>();
    sessions.filter((s) => s.status === "completed").forEach((s) => {
      (recordsBySession[s.id] ?? []).forEach((r) => {
        const orm = calcOneRM(r.weight ?? 0, r.reps ?? 0);
        if (orm > 0 && orm > (map.get(r.exercise_name) ?? 0)) map.set(r.exercise_name, orm);
      });
    });
    return map;
  }, [sessions, recordsBySession]);

  const remaining = Math.max(0, member.total_sessions - member.used_sessions);
  const used = member.used_sessions;
  const total = member.total_sessions;
  const progressPct = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0;

  const isLow = remaining <= 5;
  const isCritical = remaining <= 3;

  /* 오늘 또는 가장 가까운 다음 세션 — 완료(completed) 수업과 섞이지 않도록 lib/memberSession의
     getNextUpcomingMemberSession으로 판정 */
  const nextSession = getNextUpcomingMemberSession(sessions, now);
  const nextSessionLabel = nextSession ? formatRelativeDayTime(nextSession.date, nextSession.time ?? null, today) : null;
  /* 저장된 session_number 컬럼은 신뢰하지 않고(트레이너 화면과 동일 기준), 날짜순으로
     항상 다시 매겨 "진행 회차 + 1"이 자연스럽게 이어지게 한다 */
  const sessionNumberMap = useMemo(() => buildSessionNumberMap(sessions), [sessions]);
  const nextSessionNumber = nextSession ? sessionNumberMap[nextSession.id] : undefined;

  /* 이번 주 숙제 — 회원 숙제 탭과 동일한 homework 테이블을 그대로 읽고, 터치로
     완료/진행 토글까지 이 카드에서 바로 처리(낙관적 업데이트 + 실패 시 롤백) */
  const weekStart = getWeekStartISO();
  const currentMissionItems = useMemo(
    () => missionItems.filter((h) => h.week_start === weekStart),
    [missionItems, weekStart]
  );
  const missionCompletedCount = currentMissionItems.filter((h) => h.is_completed).length;

  const toggleMission = async (hw: Homework) => {
    const newVal = !hw.is_completed;
    setMissionItems((prev) => prev.map((h) => (h.id === hw.id ? { ...h, is_completed: newVal } : h)));
    const { error } = await supabase.from("homework").update({ is_completed: newVal }).eq("id", hw.id);
    if (error) {
      setMissionItems((prev) => prev.map((h) => (h.id === hw.id ? { ...h, is_completed: !newVal } : h)));
    } else {
      onUpdate();
    }
  };

  return (
    <div className="anim-tab-slide flex flex-col gap-7 px-5 pt-2 pb-36">
      {/* ─── 1. 대시보드 / 오늘의 현황 ─── */}
      <TabHeader title="오늘의 현황" />

      {/* ─── 2. PT 수업 잔여 회차 카드 ─── */}
      <section
        className="flex flex-col gap-3 rounded-2xl border border-white/[0.08]"
        style={{ background: "#1C1C1F", padding: 20 }}
      >
        <p className="text-xs font-cond text-neutral-400 leading-none">PT 수업 잔여 회차</p>
        <div className="flex items-baseline justify-between gap-3">
          <p className="font-extrabold text-ink-0 leading-none" style={{ fontSize: 28 }}>
            {remaining}회 <span className="text-base font-cond font-semibold text-ink-2">남음</span>
          </p>
          <p className="text-sm font-cond font-bold tabular-nums leading-none shrink-0" style={{ color: "#2FD172" }}>
            {progressPct}%
          </p>
        </div>
        <p className="text-xs font-cond text-neutral-400 leading-none">
          전체 {total}회 중 {used}회 진행
        </p>
        <div className="progress-track" style={{ height: 8, background: "var(--pt-5)" }}>
          <div
            className="progress-fill"
            style={{
              width: `${progressPct}%`,
              background: "linear-gradient(90deg, #2FD172, #169C53)",
            }}
          />
        </div>
      </section>

      {/* 위험 경고 */}
      {isLow && (
        <div
          className="rounded-2xl p-4 flex items-start gap-3 border anim-fade-slide"
          style={{
            background: isCritical ? "rgba(255,59,59,0.08)" : "rgba(255,140,0,0.08)",
            borderColor: isCritical ? "rgba(255,59,59,0.3)" : "rgba(255,140,0,0.3)",
            backdropFilter: "blur(12px)",
            WebkitBackdropFilter: "blur(12px)",
          }}
        >
          <AlertTriangle
            size={16}
            className="shrink-0 mt-0.5"
            style={{ color: isCritical ? "var(--danger)" : "var(--warn)" }}
          />
          <p
            className="text-xs leading-relaxed font-cond"
            style={{ color: isCritical ? "#ff8080" : "#e5a968" }}
          >
            {isCritical
              ? "세션이 곧 소진됩니다. 트레이너와 재등록을 상의하세요."
              : "잔여 세션이 얼마 남지 않았습니다. 미리 재등록을 준비하세요."}
          </p>
        </div>
      )}

      {/* ─── 3. 이번 주 숙제 (요약 체크리스트) ─── */}
      <section className="flex flex-col gap-3 rounded-2xl border border-white/[0.08]" style={{ background: "#1C1C1F", padding: 20 }}>
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-cond font-bold text-ink-0 leading-none">이번 주 숙제</p>
          <span className="text-xs font-cond font-bold text-ink-2 tabular-nums leading-none">
            {missionCompletedCount}/{currentMissionItems.length} 완료
          </span>
        </div>

        {currentMissionItems.length === 0 ? (
          <p className="text-neutral-400 font-cond text-xs py-1">이번 주 등록된 숙제가 없어요</p>
        ) : (
          <div className="flex flex-col gap-2">
            {currentMissionItems.map((hw) => {
              const { text } = parseHomeworkCategory(hw.content);
              return (
                <button
                  key={hw.id}
                  type="button"
                  onClick={() => toggleMission(hw)}
                  className="tap-haptic w-full text-left flex items-center gap-2.5"
                >
                  <span
                    className="w-5 h-5 rounded-md flex items-center justify-center shrink-0 transition-colors"
                    style={
                      hw.is_completed
                        ? { background: "#2FD172" }
                        : { border: "1.5px solid var(--pt-6)", background: "transparent" }
                    }
                  >
                    {hw.is_completed && <Check size={13} strokeWidth={3} color="#000" />}
                  </span>
                  <span
                    className={`text-sm font-cond leading-snug ${
                      hw.is_completed ? "text-ink-3 line-through" : "text-ink-0 font-semibold"
                    }`}
                  >
                    {text}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* ─── 4. 다음 수업 일정 (요약 카드) ─── */}
      <section className="flex flex-col gap-2 rounded-2xl border border-white/[0.08]" style={{ background: "#1C1C1F", padding: 20 }}>
        <p className="text-xs font-cond text-neutral-400 leading-none">다음 수업 일정</p>
        {nextSession ? (
          <>
            <div className="flex items-center justify-between gap-3">
              <p className="text-base font-cond font-bold text-ink-0 tabular-nums leading-none">
                {nextSessionLabel}
              </p>
              <button
                type="button"
                onClick={() => setShowProgramModal(true)}
                className="tap-haptic flex items-center gap-1 text-xs font-cond font-bold text-ink-2 shrink-0"
              >
                스케줄 확인
                <ChevronRight size={13} />
              </button>
            </div>
            <p className="text-xs font-cond text-neutral-400 leading-none">
              신지용 트레이너{nextSessionNumber ? ` · PT ${nextSessionNumber}회차` : ""}
            </p>
          </>
        ) : (
          <p className="text-sm font-cond text-neutral-400 py-1">아직 다음 수업 일정이 등록되지 않았어요</p>
        )}
      </section>

      {showProgramModal && nextSession && (
        <NextSessionProgramModal
          session={nextSession}
          records={recordsBySession[nextSession.id] ?? []}
          sessionLabel={nextSessionLabel ?? ""}
          sessionNumber={nextSessionNumber}
          onClose={() => setShowProgramModal(false)}
        />
      )}

      {/* ─── 5. 캘린더 ─── */}
      <section id="attendance-calendar" className="flex flex-col gap-4 scroll-mt-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 17 }}>
            출석 캘린더
          </h2>
          <div className="flex items-center gap-3 text-[10px] font-cond text-ink-3">
            <span className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: "#2FD172", boxShadow: "0 0 6px rgba(47,209,114,0.6)" }} />
              수업
            </span>
            <span className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: "#8A9A8A" }} />
              개인
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full" style={{ boxShadow: "inset 0 0 0 1px rgba(47,209,114,0.45)", background: "rgba(47,209,114,0.1)" }} />
              예정
            </span>
          </div>
        </div>
        <SmartCalendar
          sessions={sessions}
          recordsBySession={recordsBySession}
          personalLogs={personalLogs}
          onRequestPersonalLog={(date) => setPastLogDate(date)}
        />
      </section>

      {pastLogDate && (
        <PersonalWorkoutModal
          memberId={member.id}
          pbMap={pbMap}
          personalLogs={personalLogs}
          sessions={sessions}
          recordsBySession={recordsBySession}
          initialDate={pastLogDate}
          onSaved={() => { setPastLogDate(null); onUpdate(); }}
          onCancel={() => setPastLogDate(null)}
          onPB={() => {}}
        />
      )}
    </div>
  );
}
