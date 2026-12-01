"use client";

import { useState, useMemo, useEffect } from "react";
import {
  Trophy, Loader2, Plus, Dumbbell,
  ChevronDown, ChevronRight, ChevronLeft, Check, Zap, Clock,
  Search, AlertTriangle,
} from "lucide-react";
import { topExerciseNames, findExerciseOccurrences } from "@/lib/recordSearch";
import { supabase } from "@/lib/supabase";
import {
  type PersonalLog, type Session,
  type ExerciseRecord, type Member, type Homework, calcOneRM,
} from "@/lib/types";
import { getTodayISO } from "@/lib/utils";
import { useTactilePress, type FeedbackTier } from "@/lib/tactileFeedback";
import { computeTodayWorkoutState, isPendingWorkoutMemo, DURATION_LATER_LABEL } from "@/lib/todayWorkoutState";
import { FEELING_CHOICES, PAIN_AREAS, parseMemo, type FeelingValue } from "@/lib/workoutMemo";
import { Confetti } from "@/components/shared/Confetti";
import { PersonalWorkoutModal } from "@/components/shared/PersonalWorkoutModal";
import { TabHeader } from "@/components/member/TabHeader";

const DAYS = ["일", "월", "화", "수", "목", "금", "토"];

interface Props {
  member: Member;
  sessions: Session[];
  recordsBySession: Record<string, ExerciseRecord[]>;
  personalLogs: PersonalLog[];
  homework: Homework[];
  onUpdate: () => void;
}

type HistoryFilter = "all" | "pt" | "personal";
type PeriodFilter  = "all" | "week" | "month";

export function WorkoutTab({ member, sessions, recordsBySession, personalLogs, homework, onUpdate }: Props) {
  const [confettiKey,  setConfettiKey]  = useState(0);
  const [pbExercise,   setPbExercise]   = useState<string | null>(null);
  const [showForm,     setShowForm]     = useState(false);
  const [histFilter,   setHistFilter]   = useState<HistoryFilter>("all");
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>("all");
  const [exerciseQuery, setExerciseQuery] = useState("");
  const [issueOnly, setIssueOnly] = useState(false);

  /* PB 맵 */
  const pbMap = useMemo(() => {
    const map = new Map<string, number>();
    sessions.filter(s => s.status === "completed").forEach(s => {
      (recordsBySession[s.id] ?? []).forEach(r => {
        const orm = calcOneRM(r.weight ?? 0, r.reps ?? 0);
        if (orm > 0 && orm > (map.get(r.exercise_name) ?? 0))
          map.set(r.exercise_name, orm);
      });
    });
    return map;
  }, [sessions, recordsBySession]);

  /* 이번 주 개인 운동 일수(중복 날짜 제거) — 섹션 뱃지 & 완료 화면 성취 문구에 공통으로 사용 */
  const weekCount = useMemo(() => {
    const today = getTodayISO();
    const d = new Date(today);
    const dow = d.getDay();
    d.setDate(d.getDate() - (dow === 0 ? 6 : dow - 1));
    const start = d.toISOString().slice(0, 10);
    return new Set(personalLogs.filter((l) => l.log_date >= start && l.log_date <= today).map((l) => l.log_date)).size;
  }, [personalLogs]);

  /* 이번 달 개인 운동 일수(중복 날짜 제거) */
  const monthCount = useMemo(() => {
    const today = getTodayISO();
    const start = `${today.slice(0, 7)}-01`;
    return new Set(personalLogs.filter((l) => l.log_date >= start && l.log_date <= today).map((l) => l.log_date)).size;
  }, [personalLogs]);

  /* 오늘 날짜에 이미 완료된 PT 수업이 있는지 — 간편 기록 카드 Step1 문구 분기에 사용 */
  const hasTodayPtSession = useMemo(() => {
    const today = getTodayISO();
    return sessions.some((s) => s.date === today && s.status === "completed");
  }, [sessions]);

  /* 이번 주에 등록된 활성 주간 숙제 목록 — 간편 기록 카드의 "주간 숙제" 칩에 연동 */
  const weeklyMissionItems = useMemo(() => {
    if (homework.length === 0) return [];
    const latestWeek = homework[0].week_start;
    return homework.filter((h) => h.week_start === latestWeek).map((h) => h.content);
  }, [homework]);

  /* 기간 필터 시작일 */
  const periodStart = useMemo(() => {
    const now = new Date();
    if (periodFilter === "week") {
      const dow = now.getDay();
      const d = new Date(now);
      d.setDate(now.getDate() - (dow === 0 ? 6 : dow - 1));
      return d.toISOString().slice(0, 10);
    }
    if (periodFilter === "month")
      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
    return null;
  }, [periodFilter]);

  /* ─── 통합 히스토리 ─── */
  interface HItem {
    id: string; type: "pt" | "personal"; date: string;
    title: string; subtitle: string; tag: string;
    totalSets: number;
    exercises: { name: string; sets: number; reps: number; weight?: number | null }[];
    feedback?: string | null;
    rpe?: number | null; condScore?: number | null;
    workoutMemo?: string | null;
    /* 불편/이슈만 보기 필터용 — PT는 공유된 코멘트(feedback) 유무, 개인 운동은 불편 부위 기록 유무 */
    hasIssue: boolean;
  }

  const history: HItem[] = useMemo(() => {
    const items: HItem[] = [];

    sessions.filter(s => {
      if (s.status !== "completed") return false;
      if (periodStart && s.date < periodStart) return false;
      return true;
    }).forEach(s => {
      const recs = recordsBySession[s.id] ?? [];
      items.push({
        id: `pt-${s.id}`, type: "pt", date: s.date,
        title: s.title || "PT 수업",
        subtitle: [s.session_number ? `${s.session_number}회차` : null, s.time || null]
          .filter(Boolean)
          .join("  ·  "),
        tag: "PT 수업",
        totalSets: recs.reduce((a, r) => a + (r.sets ?? 0), 0),
        exercises: recs.map(r => ({ name: r.exercise_name, sets: r.sets ?? 0, reps: r.reps ?? 0, weight: r.weight })),
        feedback: s.feedback,
        hasIssue: !!s.feedback,
      });
    });

    /* 개인 운동: 날짜별 그룹. 간편 기록(출석/카테고리·시간 요약) row는 sets 컬럼을 쓰지 않으므로
       상세 기록(sets > 0)과 분리해 집계해야 "0 세트"처럼 실제와 어긋나는 표기가 나오지 않는다 */
    const grp = new Map<string, PersonalLog[]>();
    personalLogs.filter(l => !periodStart || l.log_date >= periodStart)
      .forEach(l => {
        if (!grp.has(l.log_date)) grp.set(l.log_date, []);
        grp.get(l.log_date)!.push(l);
      });

    grp.forEach((logs, date) => {
      const detailedRows = logs.filter(l => (l.sets ?? 0) > 0);
      const quickRow = logs.find(l => !l.sets) ?? null;
      const isAttendanceOnly = !!quickRow && quickRow.exercise_name === "출석" && !quickRow.memo;
      const totalSets = detailedRows.reduce((a, l) => a + (l.sets ?? 0), 0);

      let title: string;
      let subtitle: string;
      let tag: string;

      if (detailedRows.length > 0) {
        title = quickRow && !isAttendanceOnly
          ? (quickRow.workout_memo || quickRow.exercise_name)
          : (detailedRows[0].workout_memo || detailedRows[0].exercise_name);
        subtitle = detailedRows.length > 1 ? `${detailedRows.length}종목 · ${totalSets}세트` : `${totalSets}세트`;
        tag = "개인 운동";
      } else if (isAttendanceOnly) {
        title = "출석 체크";
        subtitle = "";
        tag = "출석";
      } else if (quickRow) {
        title = quickRow.workout_memo || quickRow.exercise_name;
        subtitle = "";
        tag = "간편 기록";
      } else {
        title = "운동 기록";
        subtitle = `${logs.length}종목`;
        tag = "개인 운동";
      }

      const rpeMatch = logs.map(l => l.memo?.match(/RPE (\d+)/)).find(Boolean);
      const hasPain = logs.some(l => parseMemo(l.memo).painAreas.length > 0);

      items.push({
        id: `personal-${date}`, type: "personal", date,
        title, subtitle, tag, totalSets,
        exercises: detailedRows.map(l => ({ name: l.exercise_name, sets: l.sets ?? 0, reps: l.reps ?? 0, weight: l.weight })),
        rpe: rpeMatch ? parseInt(rpeMatch[1]) : null,
        condScore: logs.find(l => l.condition_score != null)?.condition_score ?? null,
        workoutMemo: (quickRow ?? logs[0])?.workout_memo ?? null,
        hasIssue: hasPain,
      });
    });

    return items
      .filter(item => histFilter === "all" || item.type === histFilter)
      .filter(item => !issueOnly || item.hasIssue)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [sessions, recordsBySession, personalLogs, histFilter, periodStart, issueOnly]);

  const [historyExpanded, setHistoryExpanded] = useState(false);
  useEffect(() => setHistoryExpanded(false), [histFilter, periodFilter, issueOnly]);
  const visibleHistory = historyExpanded ? history : history.slice(0, 3);

  /* 종목별 이력 빠른 찾기 — 최근 수행 종목 칩 + 검색어로 날짜·중량·횟수·세트만 추려보기 */
  const quickExercises = useMemo(
    () => topExerciseNames(sessions, recordsBySession, personalLogs),
    [sessions, recordsBySession, personalLogs]
  );
  const exerciseMatches = useMemo(
    () => (exerciseQuery.trim() ? findExerciseOccurrences(exerciseQuery, sessions, recordsBySession, personalLogs) : []),
    [exerciseQuery, sessions, recordsBySession, personalLogs]
  );

  return (
    <div className="anim-tab-slide flex flex-col gap-6 px-5 pt-2 pb-36">
      <Confetti trigger={confettiKey} count={70} />
      {pbExercise && (
        <div className="fixed top-6 left-1/2 z-[60] -translate-x-1/2 px-6 py-4 rounded-2xl flex items-center gap-3"
          style={{ background: "var(--grad-volt)", color: "#000", boxShadow: "0 0 32px var(--volt-glow-2)" }}>
          <Trophy size={20} strokeWidth={2.5} />
          <div className="flex flex-col gap-0.5">
            <p className="font-display text-base tracking-wider leading-none">PB 달성!</p>
            <p className="font-cond font-bold text-xs leading-none">{pbExercise} 신기록</p>
          </div>
        </div>
      )}

      <TabHeader title="WORKOUT LOG" subtitle="오늘의 운동과 개인 운동 일지를 관리하세요" />

      {/* ─── 개인 운동 일지 ─── */}
      <section className="flex flex-col gap-3">
        {/* 섹션 헤더 */}
        <div className="flex items-center justify-between gap-3">
          <span className="font-cond font-bold text-ink-0" style={{ fontSize: 15 }}>
            개인 운동 일지
          </span>
          <span className="px-2.5 py-1 rounded-full text-[10px] font-cond font-bold leading-none tabular-nums"
            style={{ background: "var(--pt-3)", color: "var(--ink-2)", border: "1px solid var(--pt-5)" }}>
            이번 주 {weekCount}회 운동
          </span>
        </div>

        {/* 토스 스타일 단계별 간편 기록 카드 */}
        <QuickLogCard
          member={member}
          personalLogs={personalLogs}
          onUpdate={onUpdate}
          onOpenDetail={() => setShowForm(true)}
          weekCount={weekCount}
          monthCount={monthCount}
          hasTodayPtSession={hasTodayPtSession}
          weeklyMissionItems={weeklyMissionItems}
        />

        {showForm && (
          <PersonalWorkoutModal
            memberId={member.id} pbMap={pbMap}
            personalLogs={personalLogs} sessions={sessions} recordsBySession={recordsBySession}
            onSaved={() => { setShowForm(false); onUpdate(); }}
            onCancel={() => setShowForm(false)}
            onPB={name => {
              setPbExercise(name); setConfettiKey(k => k + 1);
              setTimeout(() => setPbExercise(null), 3500);
            }}
          />
        )}
      </section>

      {/* ─── 운동 히스토리 ─── */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <span className="font-cond font-bold text-ink-0" style={{ fontSize: 15 }}>
            운동 히스토리
          </span>
          <span className="px-2.5 py-1 rounded-full text-[10px] font-cond font-bold leading-none tabular-nums"
            style={{ background: "var(--pt-3)", color: "var(--ink-2)", border: "1px solid var(--pt-5)" }}>
            {history.length}건 완료
          </span>
        </div>

        {/* 종목별 이력 검색 */}
        <div className="relative">
          <Search size={13} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-4" />
          <input
            type="text"
            value={exerciseQuery}
            onChange={(e) => setExerciseQuery(e.target.value)}
            placeholder="종목명으로 검색 (예: 스쿼트)"
            className="pt-input w-full"
            style={{ paddingLeft: 34, fontSize: 13 }}
          />
        </div>
        {quickExercises.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5" style={{ scrollbarWidth: "none" }}>
            {quickExercises.map((name) => (
              <button key={name} onClick={() => setExerciseQuery((q) => (q === name ? "" : name))}
                className="tap-haptic rounded-full px-2.5 py-1 font-cond font-bold text-[11px] leading-none shrink-0 transition-colors"
                style={exerciseQuery === name
                  ? { background: "rgba(211,255,82,0.1)", color: "var(--volt)", border: "1px solid var(--volt-glow-2)" }
                  : { background: "transparent", color: "var(--ink-3)", border: "1px solid var(--pt-5)" }}>
                {name}
              </button>
            ))}
            <button onClick={() => setIssueOnly((v) => !v)}
              className="tap-haptic flex items-center gap-1 rounded-full px-2.5 py-1 font-cond font-bold text-[11px] leading-none shrink-0 transition-colors"
              style={issueOnly
                ? { background: "rgba(255,59,59,0.12)", color: "var(--danger)", border: "1px solid rgba(255,59,59,0.3)" }
                : { background: "transparent", color: "var(--ink-3)", border: "1px solid var(--pt-5)" }}>
              <AlertTriangle size={11} /> 불편만
            </button>
          </div>
        )}

        {exerciseQuery.trim() ? (
          <div className="rounded-2xl overflow-hidden" style={{ background: "rgba(20,20,20,0.6)", border: "1px solid var(--pt-5)" }}>
            {exerciseMatches.length === 0 ? (
              <div className="text-center py-9"><p className="text-ink-3 font-cond text-sm">&ldquo;{exerciseQuery}&rdquo; 기록이 없습니다</p></div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {exerciseMatches.map((m, i) => (
                  <div key={i} className="flex items-center gap-3 px-4 py-2.5">
                    <span className="font-cond text-ink-3 text-[11px] tabular-nums shrink-0">
                      {m.date.slice(5, 7)}.{m.date.slice(8, 10)}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-md font-cond font-bold text-[9px] leading-none shrink-0"
                      style={m.source === "pt" ? { background: "rgba(211,255,82,0.12)", color: "var(--volt)" } : { background: "rgba(255,255,255,0.06)", color: "var(--ink-2)" }}>
                      {m.source === "pt" ? "PT" : "개인"}
                    </span>
                    <p className="flex-1 min-w-0 text-sm font-cond font-semibold text-ink-0 truncate">{m.exerciseName}</p>
                    <span className="font-mono-num text-ink-2 tabular-nums shrink-0" style={{ fontSize: 12 }}>
                      {m.weight ? `${m.weight}kg × ` : ""}{m.reps ?? 0}회 × {m.sets ?? 0}세트
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
        <>
        {/* 필터 — 외곽선 프레임 없는 슬림 세그먼트 칩 + 텍스트 탭 */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {([
              ["all",      "전체"],
              ["pt",       "PT 수업"],
              ["personal", "개인 운동"],
            ] as [HistoryFilter, string][]).map(([key, label]) => {
              const active = histFilter === key;
              return (
                <button key={key} onClick={() => setHistFilter(key)}
                  className="tap-haptic rounded-full px-2.5 py-1 font-cond font-bold text-[11px] leading-none transition-colors"
                  style={active
                    ? { background: "var(--pt-5)", color: key === "pt" ? "var(--volt)" : "var(--ink-0)" }
                    : { color: "var(--ink-3)" }}>
                  {label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {([["all","전체"],["week","이번 주"],["month","이번 달"]] as [PeriodFilter,string][]).map(([key, label]) => {
              const active = periodFilter === key;
              return (
                <button key={key} onClick={() => setPeriodFilter(key)}
                  className="font-cond leading-none transition-colors"
                  style={{
                    fontSize: 11,
                    fontWeight: active ? 700 : 500,
                    color: active ? "var(--volt)" : "var(--ink-3)",
                  }}>
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 단일 통합 서페이스 + 얇은 구분선 행 — 기본 최근 3건만, 더 있으면 펼쳐보기 */}
        <div className="rounded-2xl overflow-hidden" style={{ background: "rgba(20,20,20,0.6)", border: "1px solid var(--pt-5)" }}>
          {history.length === 0 ? (
            <div className="text-center py-9"><p className="text-ink-3 font-cond text-sm">{issueOnly ? "불편·이슈 기록이 없습니다" : "운동 기록이 없습니다"}</p></div>
          ) : (
            <>
              <div className="divide-y divide-white/[0.06]">
                {visibleHistory.map(item => <HistoryRow key={item.id} item={item} />)}
              </div>
              {history.length > 3 && (
                <button
                  onClick={() => setHistoryExpanded(v => !v)}
                  className="tap-haptic w-full flex items-center justify-center gap-1 py-2.5 font-cond font-bold text-[11px] text-ink-3"
                  style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}
                >
                  {historyExpanded ? "간략히 보기" : `전체 내역 보기 (${history.length})`}
                  <ChevronDown
                    size={13}
                    className="transition-transform"
                    style={{ transform: historyExpanded ? "rotate(180deg)" : undefined }}
                  />
                </button>
              )}
            </>
          )}
        </div>
        </>
        )}
      </section>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════
   간편 기록 카드 — 토스 스타일 단계별(Step-by-step) 대화형 입력
   Step1 출석 → 출석 완료 확인 카드 → Step2 운동 종류·부위(중복 선택) →
   Step3 운동 시간 → 완료
   ════════════════════════════════════════════════════════════════ */
type QuickStep = "attend" | "attended" | "category" | "duration" | "done";

const MISSION_CATEGORY = { key: "mission", label: "주간 숙제" } as const;

const CATEGORY_GROUP_STRENGTH = [
  { key: "lower", label: "하체" },
  { key: "back", label: "등" },
  { key: "chest", label: "가슴" },
  { key: "shoulder_arm", label: "어깨·팔" },
  { key: "full_body", label: "전신" },
] as const;

const CATEGORY_GROUP_FUNCTIONAL = [
  { key: "core_mobility", label: "코어·교정" },
  { key: "cardio", label: "유산소" },
  { key: "stretch_foam", label: "스트레칭·폼롤러" },
] as const;

const ALL_QUICK_CATEGORIES = [
  MISSION_CATEGORY,
  ...CATEGORY_GROUP_STRENGTH,
  ...CATEGORY_GROUP_FUNCTIONAL,
] as const;
type QuickCategoryKey = (typeof ALL_QUICK_CATEGORIES)[number]["key"];

const LOWER_PARTS = ["엉덩이", "앞허벅지", "뒷허벅지", "종아리"];
const CARDIO_ITEMS = ["런닝머신", "천국의 계단", "사이클", "야외 러닝"];

const DURATION_CHOICES = [
  { value: "under_30", label: "30분 이내" },
  { value: "40m", label: "40분" },
  { value: "50m", label: "50분" },
  { value: "60m", label: "60분" },
  { value: "over_90", label: "90분+" },
] as const;

function buildQuickSummary(
  categories: QuickCategoryKey[],
  lowerParts: string[],
  cardioItems: string[],
  missionItems: string[]
) {
  return categories
    .map((key) => {
      const cat = ALL_QUICK_CATEGORIES.find((c) => c.key === key)!;
      if (key === "mission") return missionItems.length > 0 ? `${cat.label}(${missionItems.join("·")})` : cat.label;
      if (key === "lower" && lowerParts.length > 0) return `${cat.label}(${lowerParts.join("·")})`;
      if (key === "cardio" && cardioItems.length > 0) return `${cat.label}(${cardioItems.join("·")})`;
      return cat.label;
    })
    .join(" + ");
}

/* 단계 전환(Step 이동 / ← 이전) 시 가로 슬라이드 + 탄성 안착.
   direction=1(다음)은 오른쪽→왼쪽, direction=-1(이전)은 왼쪽→오른쪽에서 미끄러져 들어온다. */
function StepMotionContainer({
  stepKey, direction = 1, children,
}: {
  stepKey: string | number;
  direction?: 1 | -1;
  children: React.ReactNode;
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(false);
    const raf = requestAnimationFrame(() => {
      requestAnimationFrame(() => setMounted(true));
    });
    return () => cancelAnimationFrame(raf);
  }, [stepKey]);

  const initialX = direction === 1 ? 18 : -18;

  return (
    <div
      key={stepKey}
      style={{
        opacity: mounted ? 1 : 0,
        transform: mounted
          ? "translate3d(0, 0, 0) scale(1)"
          : `translate3d(${initialX}px, 0, 0) scale(0.985)`,
        transition: mounted
          ? "transform 280ms cubic-bezier(0.22, 1.2, 0.36, 1), opacity 180ms ease-out"
          : "none",
        willChange: "transform, opacity",
      }}
    >
      {children}
    </div>
  );
}

/* 전체 폭 CTA/완료 버튼 전용 래퍼 — tier(기본 "cta")에 따라 피드백이 갈리며, 눌림 시
   인셋 그림자·명도 하강으로 단단한 입체감을 준다. useTactilePress를 내부에서 사용 */
function PressableButton({
  onClick, disabled, className = "", style, children, tier = "cta", pressScale,
}: {
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode | ((pressed: boolean) => React.ReactNode);
  tier?: FeedbackTier;
  pressScale?: number;
}) {
  const { pressed, handlers, tactileStyle } = useTactilePress({ tier, pressScale, onPress: onClick, disabled });

  return (
    <button
      type="button"
      disabled={disabled}
      {...(disabled ? {} : handlers)}
      className={className}
      style={{
        ...style,
        ...tactileStyle,
        boxShadow: pressed ? "inset 0 2px 8px rgba(0,0,0,0.45)" : style?.boxShadow,
        filter: pressed ? "brightness(0.92)" : undefined,
      }}
    >
      {typeof children === "function" ? children(pressed) : children}
    </button>
  );
}

/* 토글 선택 칩(대분류·세부 부위·시간 등) 전용 — 기본 tier "chip"(스프링 모션만, 소리·진동
   없음)이며, 시간 확정처럼 선택 즉시 저장을 끝내는 칩은 tier="complete"로 덮어써 완료
   차임·진동을 받도록 한다. CTA보다 가벼운 위계를 위해 인셋 그림자·명도 하강은 주지 않음 */
function QuickChip({
  label, active, onClick, mono = false, size = "md", tier = "chip",
}: {
  label: string; active: boolean; onClick: () => void; mono?: boolean; size?: "md" | "sm"; tier?: FeedbackTier;
}) {
  const { handlers, tactileStyle } = useTactilePress({ tier, onPress: onClick });

  return (
    <button
      type="button"
      {...handlers}
      className={`rounded-xl font-cond font-bold border ${
        size === "sm" ? "py-1.5 px-3 text-[13px]" : "px-3.5 py-2.5 text-sm"
      } ${mono ? "tabular-nums" : ""} ${
        active
          ? "bg-[#D3FF52]/12 border-[#D3FF52]/35 text-[var(--volt)]"
          : "bg-[#1E1E1E] border-white/10 text-ink-3"
      }`}
      style={tactileStyle}
    >
      {label}
    </button>
  );
}

function QuickLogCard({
  member, personalLogs, onUpdate, onOpenDetail, weekCount, monthCount, hasTodayPtSession, weeklyMissionItems,
}: {
  member: Member;
  personalLogs: PersonalLog[];
  onUpdate: () => void;
  onOpenDetail: () => void;
  weekCount: number;
  monthCount: number;
  hasTodayPtSession: boolean;
  weeklyMissionItems: string[];
}) {
  const today = getTodayISO();

  /* 오늘 날짜의 "완료/진행 중" 여부는 todayLog(간편 기록이 추적하는 단일 row)가
     아니라 오늘 자 personal_logs 전체에서 파생시킨다 — 상세 기록 모달로 별도
     종목을 추가해도(= todayLog와 다른 row) 완료 상태가 정확히 반영되고, 탭을
     벗어났다가 재진입해도(= prop 기반이라 매 렌더마다 최신값) 유지된다 */
  const todayState = useMemo(() => computeTodayWorkoutState(personalLogs, today), [personalLogs, today]);

  /* 간편 기록이 이어서 다룰 수 있는 "재개 가능한" row — 출석만 한 상태(출석
     placeholder) 또는 시간 미입력(아직 운동 중) 상태만 해당. 이미 완료된
     row는 어느 경로로 만들어졌는지 알 수 없으므로 간편 기록이 덮어쓰지 않음 */
  const todayLog = useMemo(() => {
    const rows = personalLogs.filter((l) => l.log_date === today);
    return (
      rows.find((r) => r.exercise_name === "출석" && !r.memo) ??
      rows.find((r) => isPendingWorkoutMemo(r.memo)) ??
      null
    );
  }, [personalLogs, today]);

  /* 직전 완료 기록(오늘이 아닌 가장 최근의 완전히 끝난 기록) — Step2 원탭 재사용 버튼용 */
  const lastCompletedLog = useMemo(() => {
    return (
      [...personalLogs]
        .filter((l) => l.log_date !== today && l.exercise_name !== "출석" && !isPendingWorkoutMemo(l.memo))
        .sort((a, b) => b.log_date.localeCompare(a.log_date))[0] ?? null
    );
  }, [personalLogs, today]);

  const [step, setStep] = useState<QuickStep>(() => {
    if (!todayLog) return "attend";
    if (isPendingWorkoutMemo(todayLog.memo)) return "duration";
    if (todayLog.exercise_name === "출석" && !todayLog.memo) return "attended";
    return "attend";
  });
  const [direction, setDirection] = useState<1 | -1>(1);
  const [logId, setLogId] = useState<string | null>(todayLog?.id ?? null);
  const [categories, setCategories] = useState<QuickCategoryKey[]>([]);
  const [lowerParts, setLowerParts] = useState<string[]>([]);
  const [cardioItems, setCardioItems] = useState<string[]>([]);
  const [missionItems, setMissionItems] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [summary, setSummary] = useState<string | null>(
    todayLog
      ? `${todayLog.workout_memo || todayLog.exercise_name}${todayLog.memo ? ` · ${todayLog.memo}` : ""}`
      : null
  );
  /* memo에 저장해둔 "오늘의 느낌"·불편 부위를 복원 (예: "60분 · 겨우 해냄 · 불편: 허리·무릎") */
  const [feelingValue, setFeelingValue] = useState<FeelingValue | null>(() => parseMemo(todayLog?.memo).feeling);
  const [painAreas, setPainAreas] = useState<string[]>(() => parseMemo(todayLog?.memo).painAreas);
  const [painExpanded, setPainExpanded] = useState(() => parseMemo(todayLog?.memo).painAreas.length > 0);

  /* 종류·부위는 저장했지만 시간은 "아직 운동 중"으로 보류한 상태 — 새로고침해도 memo로 식별됨 */
  const durationPending = todayState.inProgress;

  const toggleCategory = (key: QuickCategoryKey) =>
    setCategories((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  const toggleLowerPart = (part: string) =>
    setLowerParts((prev) => (prev.includes(part) ? prev.filter((p) => p !== part) : [...prev, part]));
  const toggleCardioItem = (item: string) =>
    setCardioItems((prev) => (prev.includes(item) ? prev.filter((p) => p !== item) : [...prev, item]));
  const toggleMissionItem = (item: string) =>
    setMissionItems((prev) => (prev.includes(item) ? prev.filter((p) => p !== item) : [...prev, item]));
  const selectFeeling = (value: FeelingValue) =>
    setFeelingValue((prev) => (prev === value ? null : value));
  const togglePainArea = (area: string) =>
    setPainAreas((prev) => (prev.includes(area) ? prev.filter((a) => a !== area) : [...prev, area]));

  /* Step 1 — 출석만으로 즉시 저장 (히스토리·출석 캘린더 반영). 이미 출석한 상태(이전 버튼으로
     돌아온 경우)라면 중복 insert 없이 바로 출석 완료 확인 카드로만 이동 */
  const handleAttend = async () => {
    setDirection(1);
    if (logId) {
      setStep("attended");
      return;
    }
    setSaving(true);
    const { data, error } = await supabase
      .from("personal_logs")
      .insert({ member_id: member.id, log_date: today, exercise_name: "출석", workout_memo: "출석" })
      .select()
      .single();
    setSaving(false);
    if (!error && data) {
      setLogId(data.id);
      setStep("attended");
      onUpdate();
    }
  };

  /* 출석 완료 확인 카드 → Step2(종류·부위) 질문지로 진입 */
  const handleProceedToCategory = () => {
    setDirection(1);
    setStep("category");
  };

  /* Step 3 — 시간(또는 "아직 운동 중") 선택 즉시 Step1 로그를 종류·부위·시간(+오늘의 느낌·불편
     부위)으로 업데이트. categories가 비어 있으면(완료 화면에서 "시간 입력하기"로 재진입한 경우)
     이미 저장된 workout_memo/exercise_name을 그대로 재사용해 종류·부위 선택을 반복하지 않게 한다. */
  const finalizeLog = async (durationLabel: string) => {
    if (!logId) return;
    setDirection(1);
    setSaving(true);
    const finalSummary =
      categories.length > 0
        ? buildQuickSummary(categories, lowerParts, cardioItems, missionItems)
        : todayLog?.workout_memo || todayLog?.exercise_name || "운동";
    const feelingLabel = feelingValue ? FEELING_CHOICES.find((f) => f.value === feelingValue)!.label : null;
    const painSuffix = painAreas.length > 0 ? `불편: ${painAreas.join("·")}` : null;
    const finalMemo = [durationLabel, feelingLabel, painSuffix].filter(Boolean).join(" · ");
    await supabase
      .from("personal_logs")
      .update({ exercise_name: finalSummary, workout_memo: finalSummary, memo: finalMemo })
      .eq("id", logId);
    setSaving(false);
    setSummary(`${finalSummary} · ${finalMemo}`);
    setStep("done");
    onUpdate();
  };
  const handleDuration = (duration: string) => finalizeLog(duration);
  const handleSkipDuration = () => finalizeLog(DURATION_LATER_LABEL);

  /* Step 2 원탭 재사용 — 직전 완료 기록의 종류·부위·시간·느낌·불편 부위를 그대로 복사해 즉시 저장·완료 */
  const handleRepeatLast = async () => {
    if (!logId || !lastCompletedLog) return;
    setDirection(1);
    setSaving(true);
    const repeatSummary = lastCompletedLog.workout_memo || lastCompletedLog.exercise_name;
    const repeatMemo = lastCompletedLog.memo || "";
    await supabase
      .from("personal_logs")
      .update({ exercise_name: repeatSummary, workout_memo: repeatSummary, memo: repeatMemo })
      .eq("id", logId);
    setSaving(false);
    setSummary(`${repeatSummary}${repeatMemo ? ` · ${repeatMemo}` : ""}`);
    setStep("done");
    onUpdate();
  };

  /* 바로 직전 단계로 한 단계씩 복귀 (Step3→Step2, Step2→출석 완료 확인 카드) — 로컬 상태만 변경,
     저장된 데이터는 유지 */
  const handleBack = () => {
    setDirection(-1);
    if (step === "duration") setStep("category");
    else if (step === "category") setStep("attended");
  };

  /* 완료 카드에서 "기록 추가하기" — 간편 기록이 아직 끝내지 못한 row(출석만 했거나 시간
     미입력)를 들고 있으면 그대로 이어서 마무리하고, 이미 완료된 상태라면(오늘 다른 기록이
     먼저 완료된 경우 포함) logId를 비워 새 간편 기록 row부터 시작한다 */
  const handleAddMore = () => {
    setDirection(1);
    if (todayLog && logId === todayLog.id) {
      setStep(isPendingWorkoutMemo(todayLog.memo) ? "duration" : "category");
      return;
    }
    setLogId(null);
    setCategories([]);
    setLowerParts([]);
    setCardioItems([]);
    setMissionItems([]);
    setFeelingValue(null);
    setPainAreas([]);
    setPainExpanded(false);
    setStep("attend");
  };

  /* step === "done"(방금 저장해 아직 personalLogs prop이 갱신되기 전인 순간의 로컬 상태)과
     todayState.workoutCompleted(prop 기반, 재진입·새로고침에도 유지되는 값) 중 하나라도 true면
     완료 카드를 보여준다 — 저장 직후 반영 지연으로 잠깐 빈 화면이 뜨는 것을 막는다 */
  if (step === "done" || todayState.workoutCompleted) {
    const displaySummary = summary ?? todayState.summaryText ?? null;
    return (
      <StepMotionContainer stepKey="done" direction={direction}>
        <div className="pt-card flex flex-col gap-3" style={{ padding: 20 }}>
          <div className="flex items-center gap-2">
            <span
              className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
              style={{ background: "rgba(211,255,82,0.12)" }}
            >
              <Check size={14} className="text-volt" strokeWidth={3} />
            </span>
            <span className="text-sm font-cond font-bold text-ink-0">오늘 운동 기록 완료</span>
          </div>
          {displaySummary && (
            <p className="text-sm font-cond font-semibold text-ink-1 leading-relaxed">{displaySummary}</p>
          )}

          {weekCount > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <Trophy size={12} className="text-volt shrink-0" />
              <span className="text-[11px] font-cond font-bold text-volt leading-none">
                이번 주 {weekCount}번째 운동 완료!
              </span>
              <span className="text-[10px] font-cond text-ink-4 tabular-nums leading-none">
                · 이번 달 {monthCount}회 달성 중
              </span>
            </div>
          )}

          <div className="flex gap-2 pt-1">
            <PressableButton
              onClick={handleAddMore}
              tier="cta"
              className="flex-1 rounded-xl flex items-center justify-center gap-1.5 font-cond font-bold text-xs bg-[#D3FF52]/08 border border-[#D3FF52]/20 text-[var(--volt)]"
              style={{ height: 44 }}
            >
              <Plus size={13} strokeWidth={3} />
              기록 추가하기
            </PressableButton>
            <PressableButton
              onClick={onOpenDetail}
              tier="cta"
              className="flex-1 rounded-xl flex items-center justify-center gap-1.5 font-cond font-bold text-xs bg-[#D3FF52]/08 border border-[#D3FF52]/20 text-[var(--volt)]"
              style={{ height: 44 }}
            >
              <Dumbbell size={13} />
              상세 종목 기록
            </PressableButton>
          </div>
        </div>
      </StepMotionContainer>
    );
  }

  return (
    <div
      className="pt-card flex flex-col gap-3 relative overflow-hidden"
      style={{ paddingTop: 18, paddingBottom: 18, paddingLeft: 20, paddingRight: 20, borderTop: "1px solid rgba(255,255,255,0.1)" }}
    >
      {/* 우측 상단 아주 은은한 포인트 광원 — Step1~3 공통 표면 디테일 */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{ background: "radial-gradient(circle at top right, rgba(211,255,82,0.04) 0%, transparent 55%)" }}
      />

      {/* 상단 바 — 이전 단계(Step1·출석 완료 확인 카드에서는 미표시) */}
      {(step === "category" || step === "duration") && (
        <div className="flex items-center justify-start relative">
          <PressableButton
            onClick={handleBack}
            tier="cta"
            className="flex items-center gap-0.5 text-[11px] font-cond font-bold text-ink-4 relative w-fit -ml-1"
          >
            <ChevronLeft size={14} />
            이전
          </PressableButton>
        </div>
      )}

      <StepMotionContainer stepKey={step} direction={direction}>
        {step === "attend" && (
          <div className="flex flex-col gap-3 relative">
            <span className="text-[11px] font-cond font-semibold text-ink-3 tabular-nums leading-none relative">
              {new Date(today).getMonth() + 1}월 {new Date(today).getDate()}일 ({DAYS[new Date(today).getDay()]})
            </span>
            <p className="font-bold text-ink-0 leading-snug relative" style={{ fontSize: 17 }}>
              {hasTodayPtSession
                ? "오늘 수업 외에 개인 운동을 추가로 하셨나요?"
                : "오늘 운동하러 오셨나요?"}
            </p>
            <PressableButton
              onClick={handleAttend}
              disabled={saving}
              className="w-full h-12 rounded-xl flex items-center justify-center px-5 font-cond font-bold text-sm bg-gradient-to-b from-[#D3FF52]/20 to-[#D3FF52]/07 border border-[#D3FF52]/35 text-[var(--volt)] shadow-[inset_0_1px_0_rgba(255,255,255,0.15)] relative"
            >
              {(pressed) => (
                <>
                  <span className="flex items-center gap-2.5">
                    <span
                      className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-transform duration-150"
                      style={{ background: "rgba(211,255,82,0.2)", transform: pressed ? "scale(0.95)" : "scale(1)" }}
                    >
                      {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} strokeWidth={3} />}
                    </span>
                    네, 출석할게요
                  </span>
                  <ChevronRight
                    size={16}
                    strokeWidth={2.5}
                    className="opacity-70 absolute right-4 top-1/2 transition-transform duration-150"
                    style={{ transform: pressed ? "translateY(-50%) translateX(4px)" : "translateY(-50%)" }}
                  />
                </>
              )}
            </PressableButton>
          </div>
        )}

        {step === "attended" && (
          <div className="flex flex-col gap-3 relative">
            <div className="flex items-center gap-2">
              <span
                className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
                style={{ background: "rgba(211,255,82,0.12)" }}
              >
                <Check size={14} className="text-volt" strokeWidth={3} />
              </span>
              <span className="text-sm font-cond font-bold text-ink-0">오늘 출석 완료</span>
            </div>
            <p className="text-[12px] font-cond text-ink-3 leading-relaxed">
              출석이 기록되었어요. 오늘 운동도 이어서 남기면 패턴 관리에 도움이 돼요.
            </p>
            <PressableButton
              onClick={handleProceedToCategory}
              className="w-full h-12 rounded-xl flex items-center justify-center px-5 font-cond font-bold text-sm bg-gradient-to-b from-[#D3FF52]/20 to-[#D3FF52]/07 border border-[#D3FF52]/35 text-[var(--volt)] shadow-[inset_0_1px_0_rgba(255,255,255,0.15)] relative"
            >
              {(pressed) => (
                <>
                  오늘 운동 기록 남기기
                  <ChevronRight
                    size={16}
                    strokeWidth={2.5}
                    className="opacity-70 absolute right-4 top-1/2 transition-transform duration-150"
                    style={{ transform: pressed ? "translateY(-50%) translateX(4px)" : "translateY(-50%)" }}
                  />
                </>
              )}
            </PressableButton>
          </div>
        )}

        {step === "category" && (
          <div className="flex flex-col gap-3 relative">
            <span
              className="inline-flex items-center gap-1 self-start px-2 py-1 rounded-full text-[10px] font-cond font-bold tracking-wide leading-none"
              style={{ background: "rgba(211,255,82,0.1)", color: "var(--volt)", border: "1px solid rgba(211,255,82,0.25)" }}
            >
              <Check size={10} strokeWidth={3} />
              출석 완료
            </span>

            {lastCompletedLog && (
              <>
                <PressableButton
                  onClick={handleRepeatLast}
                  disabled={saving}
                  tier="complete"
                  className="w-full rounded-xl flex items-center gap-2.5 px-4 py-3 bg-gradient-to-b from-[#D3FF52]/20 to-[#D3FF52]/07 border border-[#D3FF52]/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.15)] relative text-left"
                >
                  <Zap size={16} className="shrink-0" style={{ color: "var(--volt)" }} strokeWidth={2.5} />
                  <span className="flex flex-col gap-0.5 min-w-0">
                    <span className="font-cond font-bold text-sm" style={{ color: "var(--volt)" }}>
                      지난번처럼 바로 기록
                    </span>
                    <span className="text-[11px] font-cond text-ink-3 truncate">
                      {lastCompletedLog.workout_memo || lastCompletedLog.exercise_name}
                      {lastCompletedLog.memo ? ` · ${lastCompletedLog.memo}` : ""}
                    </span>
                  </span>
                </PressableButton>
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-px" style={{ background: "rgba(255,255,255,0.08)" }} />
                  <span className="text-[10px] font-cond text-ink-4">또는 직접 선택</span>
                  <div className="flex-1 h-px" style={{ background: "rgba(255,255,255,0.08)" }} />
                </div>
              </>
            )}

            <p className="font-bold text-ink-0 leading-snug" style={{ fontSize: 17 }}>
              어떤 운동을 하시나요?
            </p>

            {weeklyMissionItems.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <div className="flex flex-wrap gap-2">
                  <QuickChip
                    label={MISSION_CATEGORY.label}
                    active={categories.includes("mission")}
                    onClick={() => toggleCategory("mission")}
                  />
                </div>
                {categories.includes("mission") && (
                  <div
                    className="flex flex-col gap-1.5 anim-fade-slide rounded-xl p-3"
                    style={{ background: "rgba(255,255,255,0.03)" }}
                  >
                    <span className="text-[11px] font-cond font-semibold text-ink-3">주간 숙제 (선택)</span>
                    <div className="flex flex-wrap gap-1.5">
                      {weeklyMissionItems.map((item) => (
                        <QuickChip
                          key={item}
                          label={item}
                          active={missionItems.includes(item)}
                          onClick={() => toggleMissionItem(item)}
                          size="sm"
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-cond font-semibold text-ink-3">근력</span>
              <div className="flex flex-wrap gap-2">
                {CATEGORY_GROUP_STRENGTH.map((cat) => (
                  <QuickChip
                    key={cat.key}
                    label={cat.label}
                    active={categories.includes(cat.key)}
                    onClick={() => toggleCategory(cat.key)}
                  />
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-cond font-semibold text-ink-3">기능·유산소·회복</span>
              <div className="flex flex-wrap gap-2">
                {CATEGORY_GROUP_FUNCTIONAL.map((cat) => (
                  <QuickChip
                    key={cat.key}
                    label={cat.label}
                    active={categories.includes(cat.key)}
                    onClick={() => toggleCategory(cat.key)}
                  />
                ))}
              </div>
            </div>

            {categories.includes("lower") && (
              <div
                className="flex flex-col gap-1.5 anim-fade-slide rounded-xl p-3"
                style={{ background: "rgba(255,255,255,0.03)" }}
              >
                <span className="text-[11px] font-cond font-semibold text-ink-3">하체 세부 부위 (선택)</span>
                <div className="flex flex-wrap gap-1.5">
                  {LOWER_PARTS.map((part) => (
                    <QuickChip
                      key={part}
                      label={part}
                      active={lowerParts.includes(part)}
                      onClick={() => toggleLowerPart(part)}
                      size="sm"
                    />
                  ))}
                </div>
              </div>
            )}

            {categories.includes("cardio") && (
              <div
                className="flex flex-col gap-1.5 anim-fade-slide rounded-xl p-3"
                style={{ background: "rgba(255,255,255,0.03)" }}
              >
                <span className="text-[11px] font-cond font-semibold text-ink-3">유산소 종목 (선택)</span>
                <div className="flex flex-wrap gap-1.5">
                  {CARDIO_ITEMS.map((item) => (
                    <QuickChip
                      key={item}
                      label={item}
                      active={cardioItems.includes(item)}
                      onClick={() => toggleCardioItem(item)}
                      size="sm"
                    />
                  ))}
                </div>
              </div>
            )}

            <PressableButton
              onClick={() => {
                setDirection(1);
                setStep("duration");
              }}
              disabled={categories.length === 0}
              className={`w-full h-12 rounded-xl flex items-center justify-center px-5 font-cond font-bold text-sm mt-1 relative ${
                categories.length > 0
                  ? "bg-gradient-to-b from-[#D3FF52]/20 to-[#D3FF52]/07 border border-[#D3FF52]/35 text-[var(--volt)] shadow-[inset_0_1px_0_rgba(255,255,255,0.15)]"
                  : "bg-white/[0.04] border border-white/10 text-white/35"
              }`}
            >
              {(pressed) => (
                <>
                  다음
                  <ChevronRight
                    size={16}
                    strokeWidth={2.5}
                    className="opacity-70 absolute right-4 top-1/2 transition-transform duration-150"
                    style={{ transform: pressed ? "translateY(-50%) translateX(4px)" : "translateY(-50%)" }}
                  />
                </>
              )}
            </PressableButton>
          </div>
        )}

        {step === "duration" && (
          <div className="flex flex-col gap-4 relative">
            <p className="font-bold text-ink-0 leading-snug relative" style={{ fontSize: 17 }}>
              운동 시간은 얼마나 되나요?
            </p>
            <div className="grid grid-cols-3 gap-2 relative">
              {DURATION_CHOICES.map((d) => (
                <QuickChip
                  key={d.value}
                  label={d.label}
                  active={false}
                  mono
                  tier="complete"
                  onClick={() => handleDuration(d.label)}
                />
              ))}
            </div>

            <div className="flex flex-col gap-1.5 relative">
              <span className="text-[11px] font-cond font-semibold text-ink-3">오늘의 느낌 (선택)</span>
              <div className="flex gap-1.5">
                {FEELING_CHOICES.map((f) => (
                  <QuickChip
                    key={f.value}
                    label={f.label}
                    active={feelingValue === f.value}
                    onClick={() => selectFeeling(f.value)}
                    size="sm"
                  />
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1.5 relative">
              <PressableButton
                onClick={() => setPainExpanded((v) => !v)}
                tier="cta"
                className="w-full flex items-center justify-between text-[11px] font-cond font-semibold text-ink-3 relative"
              >
                <span>
                  {painExpanded || painAreas.length > 0
                    ? "불편하거나 뻐근한 부위"
                    : "+ 불편하거나 뻐근한 부위 남기기"}
                </span>
                <ChevronDown
                  size={13}
                  className="transition-transform duration-150"
                  style={{ transform: painExpanded ? "rotate(180deg)" : "rotate(0deg)" }}
                />
              </PressableButton>
              {painExpanded && (
                <div className="flex flex-wrap gap-1.5 anim-fade-slide">
                  {PAIN_AREAS.map((area) => (
                    <QuickChip
                      key={area}
                      label={area}
                      active={painAreas.includes(area)}
                      onClick={() => togglePainArea(area)}
                      size="sm"
                    />
                  ))}
                </div>
              )}
              {painAreas.length > 0 && (
                <p className="text-[11px] font-cond text-ink-3 leading-relaxed anim-fade-slide">
                  다음 PT 수업 전 트레이너에게 전달돼요
                </p>
              )}
            </div>

            <PressableButton
              onClick={handleSkipDuration}
              disabled={saving}
              tier="complete"
              className="w-full rounded-xl flex items-center justify-center gap-1.5 font-cond font-semibold text-xs text-ink-3 relative"
              style={{ height: 40, background: "var(--pt-3)", border: "1px solid var(--pt-5)" }}
            >
              <Clock size={13} className="opacity-70" />
              아직 운동 중 · 나중에 시간 입력
            </PressableButton>
          </div>
        )}
      </StepMotionContainer>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════
   히스토리 카드
   ════════════════════════════════════════════════════════════════ */
interface HItem {
  id: string; type: "pt" | "personal"; date: string;
  title: string; subtitle: string; tag: string; totalSets: number;
  exercises: { name: string; sets: number; reps: number; weight?: number | null }[];
  feedback?: string | null; rpe?: number | null; condScore?: number | null;
}

/* 뱃지 색상 — item.tag(개인 운동/PT 수업/출석/간편 기록) 기준, PT만 volt 강조 */
function tagStyle(isPT: boolean, tag: string) {
  if (isPT) return { background: "rgba(211,255,82,0.12)", color: "var(--volt)" };
  if (tag === "출석") return { background: "rgba(255,255,255,0.04)", color: "var(--ink-3)" };
  return { background: "rgba(255,255,255,0.06)", color: "var(--ink-2)" };
}

function HistoryRow({ item }: { item: HItem }) {
  const [open, setOpen] = useState(false);
  const isPT = item.type === "pt";
  const d = new Date(item.date);
  const hasSets = item.exercises.length > 0;
  const expandable = hasSets || !!item.feedback || !!item.rpe || !!item.condScore;

  return (
    <div>
      <button
        onClick={() => expandable && setOpen(v => !v)}
        className={`w-full flex items-center justify-between gap-3 px-4 py-3 text-left transition-colors ${expandable ? "tap-haptic active:bg-white/[0.03]" : ""}`}
      >
        <div className="flex items-center gap-3 min-w-0">
          {/* 날짜 */}
          <div className="text-center shrink-0" style={{ width: 36 }}>
            <p className="font-cond font-bold tabular-nums text-ink-0 leading-none" style={{ fontSize: 13 }}>
              {item.date.slice(5, 7)}.{item.date.slice(8, 10)}
            </p>
            <p className="text-[9px] font-cond text-ink-3 leading-none mt-0.5">{DAYS[d.getDay()]}요일</p>
          </div>

          <div style={{ width: 1, height: 24, background: "rgba(255,255,255,0.07)" }} className="shrink-0" />

          {/* 내용 — 태그와 핵심 요약이 중복 없이 한 줄에 */}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="inline-flex items-center px-1.5 py-0.5 rounded-md font-cond font-bold text-[9px] leading-none w-fit"
                style={tagStyle(isPT, item.tag)}>
                {item.tag}
              </span>
              {item.subtitle && (
                <span className="truncate font-cond text-ink-3" style={{ fontSize: 11 }}>
                  {item.subtitle}
                </span>
              )}
            </div>
            <p className="mt-0.5 font-bold text-ink-0 text-[13.5px] leading-tight truncate">{item.title}</p>
          </div>
        </div>

        {/* 세트 배지 + 토글 (세트 데이터가 있을 때만) */}
        <div className="flex items-center gap-2 shrink-0">
          {hasSets && (
            <span className="rounded-lg px-2 py-1 font-mono-num font-bold tabular-nums leading-none"
              style={{ fontSize: 11, background: "rgba(211,255,82,0.1)", color: "var(--volt)" }}>
              {item.totalSets}세트
            </span>
          )}
          {expandable && (
            <ChevronDown size={14} className="text-ink-3 shrink-0 transition-transform"
              style={{ transform: open ? "rotate(180deg)" : undefined }} />
          )}
        </div>
      </button>

      {/* 아코디언 */}
      {open && expandable && (
        <div className="pl-[51px] pr-4 pb-3 flex flex-col gap-2">
          {hasSets && (
            <div className="flex flex-col gap-1.5">
              {item.exercises.map((ex, i) => (
                <div key={i} className="flex items-center justify-between">
                  <span className="font-bold text-ink-1 text-xs truncate">{ex.name}</span>
                  <span className="font-mono-num text-ink-3 tabular-nums shrink-0" style={{ fontSize: 11 }}>
                    {ex.sets}세트 · {ex.reps}회{ex.weight ? ` · ${ex.weight}kg` : ""}
                  </span>
                </div>
              ))}
            </div>
          )}
          {(item.rpe || item.condScore) && (
            <div className="flex gap-4">
              {item.rpe && <span className="text-[10px] font-cond text-ink-3">RPE <b className="text-volt">{item.rpe}</b></span>}
              {item.condScore && <span className="text-[10px] font-cond text-ink-3">컨디션 <b className="text-ink-0">{item.condScore}</b></span>}
            </div>
          )}
          {item.feedback && (
            <div className="rounded-xl p-2.5" style={{ background: "rgba(211,255,82,0.06)", border: "1px solid var(--volt-glow-2)" }}>
              <p className="text-[9px] text-volt font-cond font-bold uppercase tracking-wider mb-1.5 leading-none">트레이너 피드백</p>
              <p className="text-xs text-ink-1 leading-relaxed">{item.feedback}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
