"use client";

import { useState, useMemo, useEffect } from "react";
import {
  Plus, X, Copy, Trophy, Loader2, Dumbbell, Minus,
  ChevronDown, ChevronRight, ChevronLeft, Check, Zap, Clock,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import {
  ALL_EXERCISES, type PersonalLog, type Session,
  type ExerciseRecord, type Member, type Homework, calcOneRM,
} from "@/lib/types";
import { getTodayISO } from "@/lib/utils";
import { Confetti } from "@/components/shared/Confetti";
import { TabHeader } from "@/components/member/TabHeader";

/* ─── RPE 설명 ─── */
const RPE_DESC: Record<number, { label: string; desc: string }> = {
  1:  { label: "매우 가벼움", desc: "일상적인 움직임 수준, 운동 강도 거의 없음" },
  2:  { label: "매우 가벼움", desc: "일상적인 움직임 수준, 운동 강도 거의 없음" },
  3:  { label: "가벼움",     desc: "가벼운 운동, 대화가 자유롭고 힘들지 않음" },
  4:  { label: "가벼움",     desc: "약간의 땀남, 대화는 여전히 편안한 수준" },
  5:  { label: "보통",       desc: "알맞은 운동 강도, 대화는 가능하나 약간 숨이 참" },
  6:  { label: "보통",       desc: "숨이 조금 차지만 아직 여유 있음, 5개 이상 더 가능" },
  7:  { label: "힘듦",       desc: "대화가 끊긴 힘든 수준, 몇 개 더 할 수 있음" },
  8:  { label: "힘듦",       desc: "2~3개 더 할 수 있는 수준, 호흡이 상당히 거침" },
  9:  { label: "매우 힘듦",  desc: "1개 정도 더 할 수 있는 한계 근접 수준" },
  10: { label: "최대 한계",  desc: "더 이상 할 수 없는 최대치, 완전 소진 상태" },
};

/* ─── 컨디션 설명 ─── */
const COND_DESC: Record<number, { label: string; desc: string }> = {
  1:  { label: "매우 안좋음", desc: "몸살/극심한 피로, 운동 추천하지 않음" },
  2:  { label: "안좋음",      desc: "수면 부족 또는 컨디션 다운, 가벼운 운동만 권장" },
  3:  { label: "안좋음",      desc: "피로감 뚜렷, 운동 강도 낮게 설정" },
  4:  { label: "약간 안좋음", desc: "멍멍함, 평소보다 강도 낮춤 권장" },
  5:  { label: "보통",        desc: "평범한 컨디션, 일반적인 운동 가능" },
  6:  { label: "보통",        desc: "양호한 상태, 고정 강도 소화 가능" },
  7:  { label: "좋음",        desc: "에너지 넘치고 운동 의욕 높음" },
  8:  { label: "좋음",        desc: "컨디션 양호, 고강도 운동이 가능한 상태" },
  9:  { label: "매우 좋음",   desc: "컨디션 최상, PR(개인 기록) 도전 가능" },
  10: { label: "매우 좋음",   desc: "완벽한 컨디션, 한계 도전에 최적의 날" },
};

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

  /* 이번 주 활성 미션/루틴(완료 전 항목 우선) — 간편 기록 카드의 "내 루틴·숙제" 칩에 연동 */
  const activeMissionLabel = useMemo(() => {
    if (homework.length === 0) return null;
    const latestWeek = homework[0].week_start;
    const thisWeek = homework.filter((h) => h.week_start === latestWeek);
    const pending = thisWeek.find((h) => !h.is_completed);
    return (pending ?? thisWeek[0])?.content ?? null;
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
    title: string; subtitle: string;
    totalSets: number;
    exercises: { name: string; sets: number; reps: number; weight?: number | null }[];
    feedback?: string | null;
    rpe?: number | null; condScore?: number | null;
    workoutMemo?: string | null;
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
        totalSets: recs.reduce((a, r) => a + (r.sets ?? 0), 0),
        exercises: recs.map(r => ({ name: r.exercise_name, sets: r.sets ?? 0, reps: r.reps ?? 0, weight: r.weight })),
        feedback: s.feedback,
      });
    });

    /* 개인 운동: 날짜별 그룹 */
    const grp = new Map<string, PersonalLog[]>();
    personalLogs.filter(l => !periodStart || l.log_date >= periodStart)
      .forEach(l => {
        if (!grp.has(l.log_date)) grp.set(l.log_date, []);
        grp.get(l.log_date)!.push(l);
      });

    grp.forEach((logs, date) => {
      const totalSets = logs.reduce((a, l) => a + (l.sets ?? 0), 0);
      items.push({
        id: `personal-${date}`, type: "personal", date,
        title: logs[0]?.workout_memo || "개인 운동",
        subtitle: `${logs.length}종목`,
        totalSets,
        exercises: logs.map(l => ({ name: l.exercise_name, sets: l.sets ?? 0, reps: l.reps ?? 0 })),
        rpe: (() => {
          const m = logs[0]?.memo?.match(/RPE (\d+)/);
          return m ? parseInt(m[1]) : null;
        })(),
        condScore: logs[0]?.condition_score ?? null,
        workoutMemo: logs[0]?.workout_memo ?? null,
      });
    });

    return items
      .filter(item => histFilter === "all" || item.type === histFilter)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [sessions, recordsBySession, personalLogs, histFilter, periodStart]);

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
          activeMissionLabel={activeMissionLabel}
        />

        {showForm && (
          <PersonalWorkoutModal
            memberId={member.id} pbMap={pbMap}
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

        {/* 타입 필터 */}
        <div className="grid grid-cols-3 gap-1 p-1.5 rounded-2xl" style={{ background: "rgba(0,0,0,0.6)", border: "1px solid var(--pt-5)" }}>
          {([
            ["all",      "전체보기"],
            ["pt",       "PT 수업"],
            ["personal", "개인 운동"],
          ] as [HistoryFilter, string][]).map(([key, label]) => (
            <button key={key} onClick={() => setHistFilter(key)}
              className="tap-haptic py-2.5 rounded-xl font-cond font-bold text-xs tracking-wide leading-none transition-all flex items-center justify-center"
              style={histFilter === key
                ? { background: "var(--pt-5)", color: key === "pt" ? "var(--volt)" : "var(--ink-0)" }
                : { color: "var(--ink-3)" }}>
              {label}
            </button>
          ))}
        </div>

        {/* 기간 필터 */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl" style={{ background: "rgba(0,0,0,0.4)", border: "1px solid var(--pt-5)" }}>
          {([["all","전체"],["week","이번 주"],["month","이번 달"]] as [PeriodFilter,string][]).map(([key, label]) => (
            <button key={key} onClick={() => setPeriodFilter(key)}
              className="tap-haptic py-1.5 rounded-lg font-cond font-semibold leading-none transition-all"
              style={{
                fontSize: 11,
                background: periodFilter === key ? "var(--pt-5)" : "transparent",
                color: periodFilter === key ? "var(--ink-0)" : "var(--ink-3)",
                fontWeight: periodFilter === key ? 700 : 500,
              }}>
              {label}
            </button>
          ))}
        </div>

        {/* 카드 목록 */}
        {history.length === 0
          ? <div className="pt-card text-center py-8"><p className="text-ink-3 font-cond text-sm">운동 기록이 없습니다</p></div>
          : <div className="flex flex-col gap-2">{history.map(item => <HistoryCard key={item.id} item={item} />)}</div>}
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
type TargetDateMode = "today" | "yesterday";

const MISSION_CATEGORY = { key: "mission", label: "오늘의 PT 숙제" } as const;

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

const FEELING_CHOICES = [
  { value: "full", label: "제대로 함" },
  { value: "light", label: "가볍게 풀음" },
  { value: "barely", label: "겨우 해냄" },
] as const;
type FeelingValue = (typeof FEELING_CHOICES)[number]["value"];

const PAIN_AREAS = ["허리", "무릎", "어깨", "목·승모근", "고관절·발목"];

/* 운동을 아직 끝내지 않은 경우를 위한 시간 선택 보류 마커 — personal_logs.memo에 그대로 저장되어
   새로고침 후에도 "시간 미입력" 상태를 식별할 수 있게 한다 (이전 버전의 "나중에 입력" 마커도 함께 인식) */
const DURATION_LATER_LABEL = "아직 운동 중";
const isPendingMemo = (memo?: string | null) =>
  !!memo && (memo.includes(DURATION_LATER_LABEL) || memo.includes("나중에 입력"));

/* memo 문자열에서 "오늘의 느낌"과 "불편 부위"를 복원 (저장 형식: "시간 · 느낌 · 불편: 부위1·부위2") */
function parseMemo(memo?: string | null): { feeling: FeelingValue | null; painAreas: string[] } {
  if (!memo) return { feeling: null, painAreas: [] };
  let feeling: FeelingValue | null = null;
  let painAreas: string[] = [];
  memo.split(" · ").forEach((part) => {
    const match = FEELING_CHOICES.find((f) => f.label === part);
    if (match) {
      feeling = match.value;
    } else if (part.startsWith("불편: ")) {
      painAreas = part.slice(4).split("·").filter(Boolean);
    }
  });
  return { feeling, painAreas };
}

function buildQuickSummary(
  categories: QuickCategoryKey[],
  lowerParts: string[],
  cardioItems: string[],
  missionLabel: string | null
) {
  return categories
    .map((key) => {
      const cat = ALL_QUICK_CATEGORIES.find((c) => c.key === key)!;
      if (key === "mission") return missionLabel ? `${cat.label}(${missionLabel})` : cat.label;
      if (key === "lower" && lowerParts.length > 0) return `${cat.label}(${lowerParts.join("·")})`;
      if (key === "cardio" && cardioItems.length > 0) return `${cat.label}(${cardioItems.join("·")})`;
      return cat.label;
    })
    .join(" + ");
}

/* 3단계 피드백 차등 정책
   - chip:     선택 칩(대분류·세부 부위) — 스프링 모션만, 소리·진동 없음
   - cta:      단계 이동(출석·다음·이전) — 스프링 + 가벼운 10ms 진동, 소리 없음
   - complete: 최종 저장/완료(시간 확정·나중에 입력 확정) — 스프링 + 완료 차임 1회 + 마무리 진동 */
type FeedbackTier = "chip" | "cta" | "complete";

let sharedAudioCtx: AudioContext | null = null;

function canVibrate(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
}

function playCompletionChime() {
  if (typeof window === "undefined") return;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === "suspended") {
    sharedAudioCtx.resume().catch(() => {});
  }

  const now = sharedAudioCtx.currentTime;

  const playTone = (freq: number, startOffset: number, duration: number, peakGain: number) => {
    if (!sharedAudioCtx) return;
    const osc = sharedAudioCtx.createOscillator();
    const gain = sharedAudioCtx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now + startOffset);

    gain.gain.setValueAtTime(0.0001, now + startOffset);
    gain.gain.linearRampToValueAtTime(peakGain, now + startOffset + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);

    osc.connect(gain);
    gain.connect(sharedAudioCtx.destination);

    osc.start(now + startOffset);
    osc.stop(now + startOffset + duration + 0.02);
  };

  // 최종 완료 시에만 울리는 맑은 2음 차임
  playTone(783.99, 0, 0.14, 0.09); // G5
  playTone(1046.5, 0.075, 0.22, 0.11); // C6
}

function triggerTierFeedback(tier: FeedbackTier) {
  if (tier === "chip") {
    // 칩 선택 시에는 소리·진동 없이 스프링 모션만
    return;
  }

  if (tier === "cta") {
    // 단계 이동 CTA는 가벼운 촉각만 (효과음 없음)
    if (canVibrate()) {
      navigator.vibrate?.(10);
    }
    return;
  }

  // 최종 완료/저장 시에만 차임 사운드 + 마무리 진동 리듬
  playCompletionChime();
  if (canVibrate()) {
    navigator.vibrate?.([12, 40, 18]);
  }
}

/* 토스식 쫀득한 스프링 터치 — tier에 따라 눌림 강도와 피드백을 다르게 준다.
   전체 폭 CTA/완료 버튼은 pressScale 0.975(좌우 출렁임 없이 단단하게), 작은 선택
   칩은 0.955(작은 면적에서도 손맛이 느껴지게)가 기본값이며 호출부에서 덮어쓸 수 있다. */
function useTactilePress(options?: {
  tier?: FeedbackTier;
  pressScale?: number;
  onPress?: () => void;
  disabled?: boolean;
}) {
  const {
    tier = "chip",
    pressScale = tier === "chip" ? 0.955 : 0.975,
    onPress,
    disabled = false,
  } = options ?? {};

  const [pressed, setPressed] = useState(false);

  const handlers = {
    onPointerDown: (e: React.PointerEvent) => {
      if (disabled) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      setPressed(true);
    },
    onPointerUp: () => setPressed(false),
    onPointerCancel: () => setPressed(false),
    onPointerLeave: () => setPressed(false),
    onClick: () => {
      if (disabled) return;
      triggerTierFeedback(tier);
      onPress?.();
    },
  };

  const tactileStyle: React.CSSProperties = {
    transform: pressed ? `scale(${pressScale})` : "scale(1)",
    transition: pressed
      ? "transform 75ms cubic-bezier(0.2, 0, 0, 1)"
      : "transform 340ms cubic-bezier(0.34, 1.48, 0.64, 1)",
    touchAction: "manipulation",
    WebkitTapHighlightColor: "transparent",
    userSelect: "none",
    willChange: "transform",
  };

  return { pressed, handlers, tactileStyle };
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
  member, personalLogs, onUpdate, onOpenDetail, weekCount, monthCount, hasTodayPtSession, activeMissionLabel,
}: {
  member: Member;
  personalLogs: PersonalLog[];
  onUpdate: () => void;
  onOpenDetail: () => void;
  weekCount: number;
  monthCount: number;
  hasTodayPtSession: boolean;
  activeMissionLabel: string | null;
}) {
  const todayISO = getTodayISO();
  const yesterdayISO = useMemo(() => {
    const d = new Date(todayISO);
    d.setDate(d.getDate() - 1);
    return d.toISOString().slice(0, 10);
  }, [todayISO]);

  const [dateMode, setDateMode] = useState<TargetDateMode>("today");
  const targetDate = dateMode === "today" ? todayISO : yesterdayISO;

  const targetLog = useMemo(
    () => personalLogs.find((l) => l.log_date === targetDate) ?? null,
    [personalLogs, targetDate]
  );

  /* 직전 완료 기록(오늘/어제가 아닌 가장 최근의 완전히 끝난 기록) — Step2 원탭 재사용 버튼용 */
  const lastCompletedLog = useMemo(() => {
    return (
      [...personalLogs]
        .filter((l) => l.log_date !== targetDate && l.exercise_name !== "출석" && !isPendingMemo(l.memo))
        .sort((a, b) => b.log_date.localeCompare(a.log_date))[0] ?? null
    );
  }, [personalLogs, targetDate]);

  /* 로그 상태에 따라 보여줄 단계 결정 — 출석만 하고 세부 기록이 없으면 "attended"(기록 유도 카드)로,
     시간이 "아직 운동 중"으로 보류된 경우 바로 Step3으로, 그 외 완전히 끝난 기록은 "done"으로 복원 */
  const resolveStep = (log: PersonalLog | null): QuickStep => {
    if (!log) return "attend";
    if (isPendingMemo(log.memo)) return "duration";
    if (log.exercise_name === "출석" && !log.memo) return "attended";
    return "done";
  };

  const [step, setStep] = useState<QuickStep>(() => resolveStep(targetLog));
  const [direction, setDirection] = useState<1 | -1>(1);
  const [logId, setLogId] = useState<string | null>(targetLog?.id ?? null);
  const [categories, setCategories] = useState<QuickCategoryKey[]>([]);
  const [lowerParts, setLowerParts] = useState<string[]>([]);
  const [cardioItems, setCardioItems] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [summary, setSummary] = useState<string | null>(
    targetLog
      ? `${targetLog.workout_memo || targetLog.exercise_name}${targetLog.memo ? ` · ${targetLog.memo}` : ""}`
      : null
  );
  /* memo에 저장해둔 "오늘의 느낌"·불편 부위를 복원 (예: "60분 · 겨우 해냄 · 불편: 허리·무릎") */
  const [feelingValue, setFeelingValue] = useState<FeelingValue | null>(() => parseMemo(targetLog?.memo).feeling);
  const [painAreas, setPainAreas] = useState<string[]>(() => parseMemo(targetLog?.memo).painAreas);
  const [painExpanded, setPainExpanded] = useState(() => parseMemo(targetLog?.memo).painAreas.length > 0);

  /* 종류·부위는 저장했지만 시간은 "아직 운동 중"으로 보류한 상태 — 새로고침해도 memo로 식별됨 */
  const durationPending = isPendingMemo(targetLog?.memo);

  /* 날짜 모드(오늘/어제) 전환 — 대상 날짜가 바뀌므로 플로우 전체를 그 날짜 기록 기준으로 재동기화 */
  const toggleDateMode = () => {
    const nextMode: TargetDateMode = dateMode === "today" ? "yesterday" : "today";
    const nextDate = nextMode === "today" ? todayISO : yesterdayISO;
    const nextLog = personalLogs.find((l) => l.log_date === nextDate) ?? null;
    const parsed = parseMemo(nextLog?.memo);

    setDateMode(nextMode);
    setDirection(1);
    setLogId(nextLog?.id ?? null);
    setCategories([]);
    setLowerParts([]);
    setCardioItems([]);
    setFeelingValue(parsed.feeling);
    setPainAreas(parsed.painAreas);
    setPainExpanded(parsed.painAreas.length > 0);
    setSummary(
      nextLog ? `${nextLog.workout_memo || nextLog.exercise_name}${nextLog.memo ? ` · ${nextLog.memo}` : ""}` : null
    );
    setStep(resolveStep(nextLog));
  };

  const toggleCategory = (key: QuickCategoryKey) =>
    setCategories((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  const toggleLowerPart = (part: string) =>
    setLowerParts((prev) => (prev.includes(part) ? prev.filter((p) => p !== part) : [...prev, part]));
  const toggleCardioItem = (item: string) =>
    setCardioItems((prev) => (prev.includes(item) ? prev.filter((p) => p !== item) : [...prev, item]));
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
      .insert({ member_id: member.id, log_date: targetDate, exercise_name: "출석", workout_memo: "출석" })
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
        ? buildQuickSummary(categories, lowerParts, cardioItems, activeMissionLabel)
        : targetLog?.workout_memo || targetLog?.exercise_name || "운동";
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

  /* 해당 날짜의 간편 기록/출석을 초기화하고 Step1부터 다시 진행 (완료 화면 전용 — 테스트·재입력용) */
  const handleRestart = async () => {
    setDirection(-1);
    if (logId) {
      await supabase.from("personal_logs").delete().eq("id", logId);
    }
    setLogId(null);
    setCategories([]);
    setLowerParts([]);
    setCardioItems([]);
    setSummary(null);
    setFeelingValue(null);
    setPainAreas([]);
    setPainExpanded(false);
    setStep("attend");
    onUpdate();
  };

  const dateToggleLink = (
    <PressableButton
      onClick={toggleDateMode}
      tier="cta"
      className="text-[11px] font-cond font-bold text-ink-4 relative w-fit"
    >
      {dateMode === "today" ? "어제 기록하기" : "오늘로 돌아가기"}
    </PressableButton>
  );

  if (step === "done") {
    return (
      <StepMotionContainer stepKey="done" direction={direction}>
        <div className="pt-card flex flex-col gap-3" style={{ padding: 20 }}>
          <div className="flex items-center justify-end relative">{dateToggleLink}</div>

          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span
                className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
                style={{ background: "rgba(211,255,82,0.12)" }}
              >
                <Check size={14} className="text-volt" strokeWidth={3} />
              </span>
              <span className="text-sm font-cond font-bold text-ink-0">
                {dateMode === "yesterday" ? "어제 운동 기록 완료" : "오늘 운동 기록 완료"}
              </span>
            </div>
            <button
              type="button"
              onClick={handleRestart}
              className="tap-haptic text-[11px] font-cond font-bold text-ink-4 shrink-0"
            >
              다시 기록하기
            </button>
          </div>
          {summary && (
            <p className="text-sm font-cond font-semibold text-ink-1 leading-relaxed">{summary}</p>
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

          {durationPending && (
            <PressableButton
              onClick={() => {
                setDirection(1);
                setStep("duration");
              }}
              className="w-full h-12 rounded-xl flex items-center justify-center px-5 font-cond font-bold text-xs bg-gradient-to-b from-[#D3FF52]/20 to-[#D3FF52]/07 border border-[#D3FF52]/35 text-[var(--volt)] shadow-[inset_0_1px_0_rgba(255,255,255,0.15)] relative"
            >
              {(pressed) => (
                <>
                  운동 다 하셨나요? 시간 입력하기
                  <ChevronRight
                    size={14}
                    strokeWidth={2.5}
                    className="opacity-70 absolute right-4 top-1/2 transition-transform duration-150"
                    style={{ transform: pressed ? "translateY(-50%) translateX(4px)" : "translateY(-50%)" }}
                  />
                </>
              )}
            </PressableButton>
          )}

          <button
            type="button"
            onClick={onOpenDetail}
            className="tap-haptic text-xs font-cond font-bold text-ink-3 text-left w-fit"
          >
            + 종목·무게 상세 기록하기
          </button>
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

      {/* 상단 바 — 좌: 이전 단계(Step1·출석 완료 확인 카드에서는 미표시) / 우: 오늘·어제 날짜 전환 링크(모든 단계 공통) */}
      <div className="flex items-center justify-between gap-2 relative">
        <div>
          {(step === "category" || step === "duration") && (
            <PressableButton
              onClick={handleBack}
              tier="cta"
              className="flex items-center gap-0.5 text-[11px] font-cond font-bold text-ink-4 relative w-fit -ml-1"
            >
              <ChevronLeft size={14} />
              이전
            </PressableButton>
          )}
        </div>
        {dateToggleLink}
      </div>

      <StepMotionContainer stepKey={step} direction={direction}>
        {step === "attend" && (
          <div className="flex flex-col gap-3 relative">
            <span className="text-[11px] font-cond font-semibold text-ink-3 tabular-nums leading-none relative">
              {dateMode === "yesterday" && (
                <span className="font-bold mr-1" style={{ color: "var(--volt)" }}>어제</span>
              )}
              {new Date(targetDate).getMonth() + 1}월 {new Date(targetDate).getDate()}일 ({DAYS[new Date(targetDate).getDay()]})
            </span>
            <p className="font-bold text-ink-0 leading-snug relative" style={{ fontSize: 17 }}>
              {dateMode === "yesterday"
                ? "어제 운동하셨나요?"
                : hasTodayPtSession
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
              <span className="text-sm font-cond font-bold text-ink-0">
                {dateMode === "yesterday" ? "어제 출석 완료" : "오늘 출석 완료"}
              </span>
            </div>
            <p className="text-[12px] font-cond text-ink-3 leading-relaxed">
              출석이 기록되었어요. {dateMode === "yesterday" ? "어제" : "오늘"} 운동도 이어서 남기면 패턴 관리에 도움이 돼요.
            </p>
            <PressableButton
              onClick={handleProceedToCategory}
              className="w-full h-12 rounded-xl flex items-center justify-center px-5 font-cond font-bold text-sm bg-gradient-to-b from-[#D3FF52]/20 to-[#D3FF52]/07 border border-[#D3FF52]/35 text-[var(--volt)] shadow-[inset_0_1px_0_rgba(255,255,255,0.15)] relative"
            >
              {(pressed) => (
                <>
                  {dateMode === "yesterday" ? "어제 운동 기록 남기기" : "오늘 운동 기록 남기기"}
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
              {dateMode === "yesterday" ? "어제 출석 완료" : "출석 완료"}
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

            {activeMissionLabel && (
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
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl anim-fade-slide"
                    style={{ background: "rgba(211,255,82,0.06)", border: "1px solid rgba(211,255,82,0.2)" }}
                  >
                    <span className="text-[11px] font-cond font-semibold text-ink-2 leading-snug">
                      이번 주 미션: {activeMissionLabel}
                    </span>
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
   개인 운동 입력 모달 (상세 기록 — 간편 기록 완료 후 보조 경로)
   ════════════════════════════════════════════════════════════════ */
const QUICK_EXERCISES = ["랫풀다운", "체스트프레스", "스쿼트", "데드리프트", "레그프레스", "숄더프레스"];

interface SetRow { weight: number; reps: number; }

function PersonalWorkoutModal({ memberId, pbMap, onSaved, onCancel, onPB }: {
  memberId: string; pbMap: Map<string, number>;
  onSaved: () => void; onCancel: () => void; onPB: (n: string) => void;
}) {
  const [date,         setDate]         = useState(getTodayISO());
  const [exerciseName, setExerciseName] = useState("");
  const [sets,         setSets]         = useState<SetRow[]>([{ weight: 20, reps: 12 }]);
  const [rpe,          setRpe]          = useState(7);
  const [condition,    setCondition]    = useState(7);
  const [workoutMemo,  setWorkoutMemo]  = useState("");
  const [saving,       setSaving]       = useState(false);

  const updateSet = (si: number, k: "weight" | "reps", delta: number, min: number) =>
    setSets(p => p.map((s, idx) => idx === si ? { ...s, [k]: Math.max(min, s[k] + delta) } : s));
  const addSet    = () => setSets(p => [...p, { weight: 20, reps: 12 }]);
  const copyLast  = () => setSets(p => [...p, { ...p[p.length - 1] }]);
  const removeSet = (si: number) => setSets(p => p.filter((_, idx) => idx !== si));

  const currentPb = exerciseName.trim() ? pbMap.get(exerciseName.trim()) ?? 0 : 0;

  const save = async () => {
    if (!exerciseName.trim() || sets.length === 0) return;
    setSaving(true);

    const isPb = currentPb > 0 && sets.some(s => calcOneRM(s.weight, s.reps) > currentPb);

    const { error } = await supabase.from("personal_logs").insert({
      member_id: memberId, log_date: date,
      exercise_name: exerciseName.trim(),
      reps: Math.round(sets.reduce((a, s) => a + s.reps, 0) / sets.length) || null,
      sets: sets.length,
      workout_memo: workoutMemo.trim() || null,
      memo: workoutMemo.trim()
        ? `${workoutMemo.trim()} · RPE ${rpe} · 컨디션 ${condition}`
        : `RPE ${rpe} · 컨디션 ${condition}`,
      condition_score: condition,
    });

    setSaving(false);
    if (!error) { if (isPb) onPB(exerciseName.trim()); onSaved(); }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-4"
      style={{ background: "rgba(0,0,0,0.8)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)" }}
      onClick={e => e.target === e.currentTarget && onCancel()}
    >
      <div
        className="w-full max-w-md rounded-3xl p-6 flex flex-col gap-5 anim-fade-slide"
        style={{ background: "var(--pt-2)", border: "1px solid var(--pt-5)", maxHeight: "90vh", overflowY: "auto" }}
      >
        {/* 헤더 */}
        <div className="flex items-center justify-between pb-4" style={{ borderBottom: "1px solid var(--pt-5)" }}>
          <div className="flex items-center gap-2">
            <Dumbbell size={18} className="text-volt" />
            <h3 className="font-cond font-bold text-ink-0 text-base leading-none">개인 운동 기록</h3>
          </div>
          <button onClick={onCancel} className="tap-haptic w-8 h-8 rounded-full bg-pt-4 flex items-center justify-center text-ink-3">
            <X size={14} />
          </button>
        </div>

        {/* 날짜 */}
        <div className="flex flex-col gap-2">
          <label className="text-[10px] font-cond font-bold text-ink-3 uppercase tracking-wider">운동 날짜</label>
          <input type="date" value={date} onChange={e => setDate(e.target.value)} className="pt-input" />
        </div>

        {/* 운동 종목 */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <label className="text-[10px] font-cond font-bold text-ink-3 uppercase tracking-wider">운동 종목</label>
            <span className="text-[10px] font-cond text-volt">자주 하는 운동 탭</span>
          </div>
          <div className="flex gap-1.5 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" }}>
            {QUICK_EXERCISES.map(item => (
              <button key={item} onClick={() => setExerciseName(item)}
                className="tap-haptic px-3 py-1.5 rounded-xl text-xs font-cond font-bold shrink-0 transition-colors"
                style={exerciseName === item
                  ? { background: "var(--volt)", color: "#000" }
                  : { background: "var(--pt-3)", border: "1px solid var(--pt-5)", color: "var(--ink-2)" }}>
                {item}
              </button>
            ))}
          </div>
          <input type="text" list="all-ex" value={exerciseName}
            onChange={e => setExerciseName(e.target.value)} placeholder="직접 종목명을 입력하세요"
            className="pt-input" />
          <datalist id="all-ex">{ALL_EXERCISES.map(e => <option key={e} value={e} />)}</datalist>
        </div>

        {/* 세트 입력 */}
        <div className="rounded-2xl p-4 flex flex-col gap-3" style={{ background: "var(--pt-1)", border: "1px solid var(--pt-5)" }}>
          {sets.map((set, si) => {
            const isPb = currentPb > 0 && calcOneRM(set.weight, set.reps) > currentPb;
            return (
              <div key={si} className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span
                    className="font-cond font-bold text-[10px] px-2 py-0.5 rounded-md leading-none"
                    style={{
                      background: isPb ? "var(--grad-volt)" : "rgba(211,255,82,0.1)",
                      color: isPb ? "#000" : "var(--volt)",
                    }}
                  >
                    SET {si + 1}{isPb ? " · PB" : ""}
                  </span>
                  {sets.length > 1 && (
                    <button onClick={() => removeSet(si)} className="tap-haptic text-ink-3 hover:text-danger">
                      <X size={13} />
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl p-3" style={{ background: "var(--pt-3)", border: "1px solid var(--pt-5)" }}>
                    <span className="text-[9px] font-cond font-bold text-ink-3 block mb-1">무게 (WEIGHT)</span>
                    <div className="flex items-center justify-between">
                      <button onClick={() => updateSet(si, "weight", -5, 0)} className="tap-haptic w-7 h-7 rounded-lg bg-pt-4 flex items-center justify-center text-ink-2">
                        <Minus size={14} />
                      </button>
                      <span className="font-mono-num font-extrabold text-ink-0" style={{ fontSize: 17 }}>
                        {set.weight}<span className="text-xs font-normal text-ink-3"> kg</span>
                      </span>
                      <button onClick={() => updateSet(si, "weight", 5, 0)} className="tap-haptic w-7 h-7 rounded-lg bg-pt-4 flex items-center justify-center text-ink-2">
                        <Plus size={14} />
                      </button>
                    </div>
                  </div>
                  <div className="rounded-xl p-3" style={{ background: "var(--pt-3)", border: "1px solid var(--pt-5)" }}>
                    <span className="text-[9px] font-cond font-bold text-ink-3 block mb-1">횟수 (REPS)</span>
                    <div className="flex items-center justify-between">
                      <button onClick={() => updateSet(si, "reps", -1, 1)} className="tap-haptic w-7 h-7 rounded-lg bg-pt-4 flex items-center justify-center text-ink-2">
                        <Minus size={14} />
                      </button>
                      <span className="font-mono-num font-extrabold text-ink-0" style={{ fontSize: 17 }}>
                        {set.reps}<span className="text-xs font-normal text-ink-3"> 회</span>
                      </span>
                      <button onClick={() => updateSet(si, "reps", 1, 1)} className="tap-haptic w-7 h-7 rounded-lg bg-pt-4 flex items-center justify-center text-ink-2">
                        <Plus size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

          <div className="grid grid-cols-2 gap-2">
            <button onClick={addSet}
              className="tap-haptic py-2.5 rounded-xl flex items-center justify-center gap-1.5 font-cond font-bold text-xs"
              style={{ background: "var(--pt-4)", border: "1px solid var(--pt-5)", color: "var(--ink-0)" }}>
              <Plus size={12} strokeWidth={3} />세트 추가
            </button>
            <button onClick={copyLast}
              className="tap-haptic py-2.5 rounded-xl flex items-center justify-center gap-1.5 font-cond font-bold text-xs text-volt"
              style={{ background: "rgba(211,255,82,0.08)", border: "1px solid var(--volt-glow-2)" }}>
              <Copy size={12} strokeWidth={2.5} />이전 세트 복사
            </button>
          </div>
        </div>

        {/* 운동 강도 RPE */}
        <ScoreRow label="운동 강도 (RPE)" value={rpe} onChange={setRpe} dict={RPE_DESC} />

        {/* 컨디션 */}
        <ScoreRow label="컨디션" value={condition} onChange={setCondition} dict={COND_DESC} />

        {/* 메모 */}
        <div className="flex flex-col gap-2">
          <label className="text-[10px] font-cond font-bold text-ink-3 uppercase tracking-wider">운동 메모 (선택)</label>
          <textarea value={workoutMemo} onChange={e => setWorkoutMemo(e.target.value)}
            placeholder="오늘의 컨디션, 특이사항, 자극 부위를 가볍게 적어보세요..."
            className="pt-input rounded-xl resize-none" rows={2}
            style={{ lineHeight: 1.6, paddingTop: 14, paddingBottom: 14 }} />
        </div>

        {/* 저장 / 취소 */}
        <div className="flex gap-3 pt-1">
          <button onClick={onCancel}
            className="tap-haptic flex-1 rounded-2xl font-cond font-bold text-ink-1"
            style={{ height: 56, background: "var(--pt-4)", fontSize: 15 }}>
            취소
          </button>
          <button onClick={save} disabled={saving || !exerciseName.trim()}
            className="tap-haptic rounded-2xl flex items-center justify-center gap-2 font-display tracking-wider"
            style={{ flex: 2, height: 56, fontSize: 16, background: "var(--grad-volt)", color: "#000", boxShadow: "0 4px 20px var(--volt-glow-2)" }}>
            {saving ? <Loader2 size={18} className="animate-spin" /> : <Check size={18} strokeWidth={3} />}
            {saving ? "저장 중..." : "기록 완료"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─── 점수 선택 행 (RPE / 컨디션 공용) ─── */
function ScoreRow({ label, value, onChange, dict }: {
  label: string; value: number; onChange: (v: number) => void;
  dict: Record<number, { label: string; desc: string }>;
}) {
  const info = dict[value];
  return (
    <div className="flex flex-col gap-2">
      {/* 레이블 + 현재 점수 */}
      <div className="flex items-center justify-between">
        <p className="text-xs font-cond font-semibold text-ink-2">{label}</p>
        <span className="font-mono-num font-bold tabular-nums leading-none" style={{ fontSize: 13, color: "var(--volt)" }}>
          {value}<span className="text-ink-3 text-[11px]">/10</span>
        </span>
      </div>

      {/* 1~10 버튼 그리드 */}
      <div className="grid grid-cols-10 gap-1">
        {Array.from({ length: 10 }, (_, i) => i + 1).map(n => (
          <button key={n} onClick={() => onChange(n)}
            className="tap-haptic rounded-md font-mono-num text-xs tabular-nums transition-all"
            style={{
              height: 30,
              background: value === n ? "var(--volt)" : "var(--pt-3)",
              color: value === n ? "#000" : "var(--ink-3)",
            }}>
            {n}
          </button>
        ))}
      </div>

      {/* 설명 한 줄 */}
      <p className="text-[11px] text-ink-3 leading-relaxed">
        <span className="font-bold" style={{ color: "var(--volt)" }}>{info.label}</span>
        {" · "}{info.desc}
      </p>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════
   히스토리 카드
   ════════════════════════════════════════════════════════════════ */
interface HItem {
  id: string; type: "pt" | "personal"; date: string;
  title: string; subtitle: string; totalSets: number;
  exercises: { name: string; sets: number; reps: number; weight?: number | null }[];
  feedback?: string | null; rpe?: number | null; condScore?: number | null;
}

function HistoryCard({ item }: { item: HItem }) {
  const [open, setOpen] = useState(false);
  const isPT = item.type === "pt";
  const d = new Date(item.date);

  return (
    <div className="rounded-3xl overflow-hidden transition-all"
      style={{
        background: open ? "rgba(20,20,20,0.85)" : "rgba(20,20,20,0.6)",
        border: open ? "1px solid rgba(255,255,255,0.1)" : "1px solid var(--pt-5)",
      }}>
      <button onClick={() => setOpen(v => !v)} className="tap-haptic w-full flex items-center justify-between gap-3 p-5 text-left">
        <div className="flex items-center gap-3.5 min-w-0">
          {/* 날짜 */}
          <div className="text-center shrink-0" style={{ width: 48 }}>
            <p className="font-cond font-bold tabular-nums text-ink-0 leading-none" style={{ fontSize: 17 }}>
              {item.date.slice(5, 7)}.{item.date.slice(8, 10)}
            </p>
            <p className="text-[10px] font-cond text-ink-3 leading-none mt-1">{DAYS[d.getDay()]}요일</p>
          </div>

          <div style={{ width: 1, height: 32, background: "var(--pt-5)" }} className="shrink-0" />

          {/* 내용 */}
          <div className="min-w-0 flex flex-col gap-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center px-2 py-0.5 rounded-full font-cond font-bold text-[9px] leading-none tracking-wider w-fit"
                style={isPT
                  ? { background: "rgba(211,255,82,0.1)", color: "var(--volt)", border: "1px solid var(--volt-glow-2)" }
                  : { background: "rgba(255,255,255,0.05)", color: "var(--ink-2)", border: "1px solid var(--pt-5)" }}>
                {isPT ? "PT 수업" : "개인 운동"}
              </span>
              <span className="font-mono-num font-bold text-ink-3 leading-none" style={{ fontSize: 10 }}>
                {item.subtitle}
              </span>
            </div>
            <p className="font-bold text-ink-0 text-sm leading-tight truncate">{item.title}</p>
          </div>
        </div>

        {/* SET 배지 + 토글 */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="flex flex-col items-center justify-center rounded-xl px-3 py-1.5"
            style={{
              minWidth: 50,
              background: isPT ? "rgba(211,255,82,0.06)" : "var(--pt-4)",
              border: isPT ? "1px solid rgba(211,255,82,0.25)" : "1px solid var(--pt-5)",
            }}>
            <span className="font-mono-num font-extrabold leading-none"
              style={{ fontSize: 16, color: isPT ? "var(--volt)" : "var(--ink-0)" }}>
              {item.totalSets}
            </span>
            <span className="text-[9px] font-cond font-bold uppercase tracking-widest leading-none mt-0.5 text-ink-3">
              SET
            </span>
          </div>
          <ChevronDown size={16} className="text-ink-3 shrink-0 transition-transform"
            style={{ transform: open ? "rotate(180deg)" : undefined }} />
        </div>
      </button>

      {/* 아코디언 */}
      {open && (
        <div className="px-5 pb-5 pt-1 flex flex-col gap-2.5" style={{ borderTop: "1px solid rgba(255,255,255,0.05)" }}>
          <div className="flex flex-col gap-2 pt-3">
            {item.exercises.map((ex, i) => (
              <div key={i} className="flex items-center justify-between py-2 px-3 rounded-xl"
                style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.05)" }}>
                <span className="font-bold text-ink-0 text-xs truncate">{ex.name}</span>
                <span className="font-mono-num text-ink-3 tabular-nums shrink-0" style={{ fontSize: 11 }}>
                  {ex.sets}세트 · {ex.reps}회{ex.weight ? ` · ${ex.weight}kg` : ""}
                </span>
              </div>
            ))}
          </div>
          {(item.rpe || item.condScore) && (
            <div className="flex gap-4 px-1">
              {item.rpe && <span className="text-[10px] font-cond text-ink-3">RPE <b className="text-volt">{item.rpe}</b></span>}
              {item.condScore && <span className="text-[10px] font-cond text-ink-3">컨디션 <b className="text-ink-0">{item.condScore}</b></span>}
            </div>
          )}
          {item.feedback && (
            <div className="rounded-xl p-3" style={{ background: "rgba(211,255,82,0.06)", border: "1px solid var(--volt-glow-2)" }}>
              <p className="text-[9px] text-volt font-cond font-bold uppercase tracking-wider mb-1.5 leading-none">트레이너 피드백</p>
              <p className="text-xs text-ink-1 leading-relaxed">{item.feedback}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
