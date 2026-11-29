"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, X, Dumbbell, Minus, Loader2, Check, ChevronDown, ChevronRight } from "lucide-react";
import { supabase } from "@/lib/supabase";
import {
  ALL_EXERCISES, calcOneRM,
  type PersonalLog, type Session, type ExerciseRecord,
} from "@/lib/types";
import { getTodayISO } from "@/lib/utils";
import { useTactilePress, type FeedbackTier } from "@/lib/tactileFeedback";
import {
  type SetEntry, type LoggedExerciseDraft,
  genEntryId, formatWeightLabel, normalizeExerciseName,
  findLatestExerciseRecord, buildExerciseHistory, rankExercisesByFrequency,
} from "@/lib/exerciseHistory";
import {
  type DetailModalDraft,
  saveDetailDraft, loadDetailDraftForDate, clearDetailDraft,
} from "@/lib/detailWorkoutDraft";

/* ════════════════════════════════════════════════════════════════
   개인 운동 입력 모달 — WORKOUT 탭의 간편 기록 보조 경로, HOME 탭 캘린더의
   과거 날짜 "이 날의 개인 운동 기록하기" 양쪽에서 공용으로 사용.
   세트 입력(핵심 결정)에 시선이 집중되도록 강도·컨디션·메모는 기본 접힘,
   숫자 1~10 그리드 대신 간결한 선택 칩으로 대체했다. 종목은 회원의 전체
   기록(PT + 개인 운동)을 바탕으로 개인화 추천·자동완성·직전 기록 프리필을
   제공하고, 한 세션에서 여러 종목을 연속으로 쌓아 한 번에 저장할 수 있다.
   ════════════════════════════════════════════════════════════════ */
const DEFAULT_QUICK_EXERCISES = ["랫풀다운", "체스트프레스", "스쿼트", "데드리프트", "레그프레스"];

const INTENSITY_CHOICES = [
  { value: 3, label: "쉬움", desc: "가벼운 운동, 대화가 자유롭고 힘들지 않음" },
  { value: 6, label: "적당함", desc: "숨이 조금 차지만 아직 여유 있음" },
  { value: 8, label: "힘듦", desc: "2~3개 더 할 수 있는 수준, 호흡이 상당히 거침" },
  { value: 10, label: "한계", desc: "더 이상 할 수 없는 최대치, 완전 소진 상태" },
] as const;

const CONDITION_CHOICES = [
  { value: 9, label: "가뿐함", desc: "컨디션 최상, 고강도도 가능한 상태" },
  { value: 5, label: "보통", desc: "평범한 컨디션, 일반적인 운동 가능" },
  { value: 2, label: "피곤함", desc: "피로감 뚜렷, 운동 강도 낮게 설정" },
] as const;

/* 전체 폭 CTA/완료 버튼 전용 — tier(기본 "cta")에 따라 피드백이 갈리며, 눌림 시
   인셋 그림자·명도 하강으로 입체감을 준다 */
function ModalActionButton({
  onClick, disabled, className = "", style, children, tier = "cta",
}: {
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode | ((pressed: boolean) => React.ReactNode);
  tier?: FeedbackTier;
}) {
  const { pressed, handlers, tactileStyle } = useTactilePress({ tier, onPress: onClick, disabled });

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

/* 강도·컨디션 단일 선택 칩 — tier "chip"(pressScale 0.955), 소리·진동 없이 스프링만 */
function TierChip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  const { handlers, tactileStyle } = useTactilePress({ tier: "chip", onPress: onClick });

  return (
    <button
      type="button"
      {...handlers}
      className={`flex-1 rounded-xl py-2.5 font-cond font-bold text-sm border ${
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

/* 버튼을 누르고 있으면 350ms 뒤부터 90ms 간격으로 onTick을 반복 호출 —
   -/+ 길게 누르기로 무게·횟수를 빠르게 조절할 때 사용 */
function useLongPress(onTick: () => void) {
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clear = () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    if (intervalRef.current) clearInterval(intervalRef.current);
    timeoutRef.current = null;
    intervalRef.current = null;
  };

  const start = () => {
    clear();
    timeoutRef.current = setTimeout(() => {
      intervalRef.current = setInterval(onTick, 90);
    }, 350);
  };

  return { onPointerDown: start, onPointerUp: clear, onPointerLeave: clear, onPointerCancel: clear };
}

/* 무게·횟수 입력 필드 — -/+ 탭(단발) 및 길게 누르기(연속)와 숫자 직접 입력을
   모두 지원. 테두리 없는 단일 서피스로 이중 박스 중첩을 없앴다 */
function SetField({
  label, unit, value, onStep, onDirectInput,
}: {
  label: string; unit: string; value: number;
  onStep: (delta: number) => void; onDirectInput: (raw: string) => void;
}) {
  const decPress = useLongPress(() => onStep(-1));
  const incPress = useLongPress(() => onStep(1));

  return (
    <div className="flex-1 rounded-xl p-3" style={{ background: "#1E1E1E" }}>
      <span className="text-[9px] font-cond font-bold text-ink-3 block mb-1">{label}</span>
      <div className="flex items-center justify-between gap-1">
        <button
          type="button"
          onClick={() => onStep(-1)}
          {...decPress}
          className="tap-haptic w-7 h-7 rounded-lg bg-pt-4 flex items-center justify-center text-ink-2 shrink-0"
        >
          <Minus size={14} />
        </button>
        <div className="flex items-baseline gap-0.5">
          <input
            type="text"
            inputMode="decimal"
            value={value <= 0 && unit === "kg" ? "" : value}
            placeholder={value <= 0 && unit === "kg" ? "맨몸" : undefined}
            onChange={(e) => onDirectInput(e.target.value)}
            className="font-mono-num font-extrabold text-ink-0 bg-transparent text-center outline-none rounded-md"
            style={{ fontSize: 17, width: 44, padding: "2px 0" }}
          />
          {!(value <= 0 && unit === "kg") && <span className="text-xs font-normal text-ink-3">{unit}</span>}
        </div>
        <button
          type="button"
          onClick={() => onStep(1)}
          {...incPress}
          className="tap-haptic w-7 h-7 rounded-lg bg-pt-4 flex items-center justify-center text-ink-2 shrink-0"
        >
          <Plus size={14} />
        </button>
      </div>
    </div>
  );
}

export function PersonalWorkoutModal({
  memberId, pbMap, initialDate, personalLogs, sessions, recordsBySession, onSaved, onCancel, onPB,
}: {
  memberId: string;
  pbMap: Map<string, number>;
  initialDate?: string;
  personalLogs: PersonalLog[];
  sessions: Session[];
  recordsBySession: Record<string, ExerciseRecord[]>;
  onSaved: () => void;
  onCancel: () => void;
  onPB: (n: string) => void;
}) {
  const [date,            setDate]            = useState(initialDate || getTodayISO());

  /* 오늘 날짜 기록일 때만 작성 중 초안을 복원 — 과거 날짜 백필(HOME 탭)은 대상이 아님 */
  const [restoredDraft]                       = useState<DetailModalDraft | null>(() => {
    const todayISO = getTodayISO();
    if ((initialDate || todayISO) !== todayISO) return null;
    return loadDetailDraftForDate(todayISO);
  });

  const [exerciseName,    setExerciseName]    = useState(() => restoredDraft?.activeExerciseName ?? "");
  const [sets,            setSets]            = useState<SetEntry[]>(() =>
    restoredDraft && restoredDraft.activeSets.length > 0
      ? restoredDraft.activeSets
      : [{ id: genEntryId("set"), weight: 20, reps: 12 }]
  );
  const [openSetId,       setOpenSetId]       = useState(sets[sets.length - 1].id);
  const [weightStep,      setWeightStep]      = useState<2.5 | 5>(5);
  const [intensity,       setIntensity]       = useState(6);
  const [condition,       setCondition]       = useState(5);
  const [workoutMemo,     setWorkoutMemo]     = useState("");
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const [draftExercises,  setDraftExercises]  = useState<LoggedExerciseDraft[]>(() =>
    restoredDraft ? restoredDraft.queuedExercises.map((q) => ({ id: q.id, name: q.name, sets: q.sets })) : []
  );
  const [saving,          setSaving]          = useState(false);

  /* 오늘 날짜로 작성 중일 때만 입력값을 자동 저장 — 모달을 닫거나 다른 화면/탭으로 나갔다가
     다시 들어와도 이어서 입력할 수 있게 한다. 최종 저장이 성공했을 때만 clearDetailDraft로 비움 */
  useEffect(() => {
    const todayISO = getTodayISO();
    if (date !== todayISO) return;
    const hasContent = exerciseName.trim().length > 0 || draftExercises.length > 0;
    if (!hasContent) {
      clearDetailDraft();
      return;
    }
    saveDetailDraft({
      date: todayISO,
      activeExerciseName: exerciseName,
      activeSets: sets,
      queuedExercises: draftExercises.map((d) => ({ id: d.id, name: d.name, sets: d.sets })),
      updatedAt: Date.now(),
    });
  }, [date, exerciseName, sets, draftExercises]);

  /* 회원의 PT 세션 + 개인 운동 전체 기록 — 개인화 추천·자동완성·직전 기록 프리필에 공용 사용 */
  const exerciseHistory = useMemo(
    () => buildExerciseHistory(sessions, recordsBySession, personalLogs),
    [sessions, recordsBySession, personalLogs]
  );

  /* 추천 종목 칩 — 자주 한 종목이 쌓일수록 상단에 우선 노출, 부족한 자리는 기본 인기 종목으로 채움 */
  const quickExercises = useMemo(() => {
    const ranked = rankExercisesByFrequency(exerciseHistory);
    return [...new Set([...ranked, ...DEFAULT_QUICK_EXERCISES])].slice(0, 8);
  }, [exerciseHistory]);

  /* 직접 입력 중 회원의 기존 기록명과 유사한 종목을 제안 — 오타·띄어쓰기 흔들림 방지 */
  const autocompleteMatches = useMemo(() => {
    const q = normalizeExerciseName(exerciseName).toLowerCase();
    if (!q) return [];
    const names = [...new Set(exerciseHistory.map((h) => normalizeExerciseName(h.name)))];
    return names.filter((n) => n.toLowerCase() !== q && n.toLowerCase().includes(q)).slice(0, 5);
  }, [exerciseName, exerciseHistory]);

  /* 현재 종목의 가장 최근 기록(PT 또는 개인 운동) — 힌트 표시 및 프리필에 사용 */
  const lastRecordHint = useMemo(
    () => findLatestExerciseRecord(exerciseName, exerciseHistory),
    [exerciseName, exerciseHistory]
  );

  const stepSet = (setId: string, key: "weight" | "reps", delta: number) =>
    setSets((prev) => prev.map((s) => {
      if (s.id !== setId) return s;
      const min = key === "weight" ? 0 : 1;
      const stepAmt = key === "weight" ? weightStep : 1;
      return { ...s, [key]: Math.max(min, s[key] + stepAmt * delta) };
    }));

  const setSetDirect = (setId: string, key: "weight" | "reps", raw: string) =>
    setSets((prev) => prev.map((s) => {
      if (s.id !== setId) return s;
      const min = key === "weight" ? 0 : 1;
      const num = parseFloat(raw.replace(/[^0-9.]/g, ""));
      return { ...s, [key]: isNaN(num) ? min : Math.max(min, num) };
    }));

  /* 종목 칩/자동완성 선택 — 직전 동일 종목 기록으로 첫 세트를 자동 프리필 */
  const selectExercise = (name: string) => {
    setExerciseName(name);
    const hint = findLatestExerciseRecord(name, exerciseHistory);
    const newSet: SetEntry = { id: genEntryId("set"), weight: hint?.weight ?? 20, reps: hint?.reps ?? 12 };
    setSets([newSet]);
    setOpenSetId(newSet.id);
  };

  /* + 세트 추가 — 직전 세트의 무게·횟수를 그대로 이어받아 새 세트를 열고, 나머지는 한 줄로 압축됨 */
  const addSet = () => {
    setSets((prev) => {
      const next = { id: genEntryId("set"), weight: prev[prev.length - 1].weight, reps: prev[prev.length - 1].reps };
      setOpenSetId(next.id);
      return [...prev, next];
    });
  };
  const removeSet = (setId: string) =>
    setSets((prev) => {
      const next = prev.filter((s) => s.id !== setId);
      if (setId === openSetId && next.length > 0) setOpenSetId(next[next.length - 1].id);
      return next;
    });

  const currentPb = exerciseName.trim() ? pbMap.get(normalizeExerciseName(exerciseName)) ?? 0 : 0;

  const draftWeight = (d: LoggedExerciseDraft) => Math.max(...d.sets.map((s) => s.weight));

  /* + 다른 종목 추가 — 현재 작성 중인 종목을 완료 카드로 누적하고 입력칸을 새로 비움 */
  const commitCurrentAsDraft = () => {
    if (!exerciseName.trim()) return;
    setDraftExercises((prev) => [
      ...prev,
      { id: genEntryId("draft"), name: normalizeExerciseName(exerciseName), sets, intensity, condition, memo: workoutMemo },
    ]);
    const freshSet: SetEntry = { id: genEntryId("set"), weight: 20, reps: 12 };
    setExerciseName("");
    setSets([freshSet]);
    setOpenSetId(freshSet.id);
    setWorkoutMemo("");
  };

  /* 누적된 종목 카드를 탭하면 다시 불러와 수정 가능 */
  const resumeDraft = (draftId: string) => {
    const target = draftExercises.find((d) => d.id === draftId);
    if (!target) return;
    setDraftExercises((prev) => prev.filter((d) => d.id !== draftId));
    setExerciseName(target.name);
    setSets(target.sets);
    setOpenSetId(target.sets[target.sets.length - 1].id);
    if (target.intensity) setIntensity(target.intensity);
    if (target.condition) setCondition(target.condition);
    setWorkoutMemo(target.memo ?? "");
  };
  const removeDraft = (draftId: string) =>
    setDraftExercises((prev) => prev.filter((d) => d.id !== draftId));

  const hasUnsavedWork = exerciseName.trim().length > 0 || draftExercises.length > 0;

  const save = async () => {
    const pending: LoggedExerciseDraft[] = exerciseName.trim()
      ? [...draftExercises, { id: genEntryId("draft"), name: normalizeExerciseName(exerciseName), sets, intensity, condition, memo: workoutMemo }]
      : draftExercises;
    if (pending.length === 0) return;

    setSaving(true);

    const rows = pending.map((d) => {
      const weights = d.sets.map((s) => s.weight);
      const reps = d.sets.map((s) => s.reps);
      const memoText = d.memo?.trim()
        ? `${d.memo.trim()} · RPE ${d.intensity ?? intensity} · 컨디션 ${d.condition ?? condition}`
        : `RPE ${d.intensity ?? intensity} · 컨디션 ${d.condition ?? condition}`;
      return {
        member_id: memberId, log_date: date,
        exercise_name: d.name,
        weight: Math.max(...weights),
        reps: Math.round(reps.reduce((a, b) => a + b, 0) / reps.length) || null,
        sets: d.sets.length,
        workout_memo: d.memo?.trim() || null,
        memo: memoText,
        condition_score: d.condition ?? condition,
      };
    });

    const { error } = await supabase.from("personal_logs").insert(rows);

    setSaving(false);
    if (!error) {
      clearDetailDraft();
      pending.forEach((d) => {
        const pb = pbMap.get(d.name) ?? 0;
        if (pb > 0 && d.sets.some((s) => calcOneRM(s.weight, s.reps) > pb)) onPB(d.name);
      });
      onSaved();
    }
  };

  const handleCloseButton = () => {
    if (hasUnsavedWork && !window.confirm("작성 중인 기록이 있어요. 저장하지 않고 닫을까요?")) return;
    onCancel();
  };

  const intensityChoice = INTENSITY_CHOICES.find((c) => c.value === intensity);
  const conditionChoice = CONDITION_CHOICES.find((c) => c.value === condition);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-4"
      style={{ background: "rgba(0,0,0,0.8)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)" }}
      onClick={e => {
        if (e.target !== e.currentTarget) return;
        if (hasUnsavedWork) return; // 작성 중인 내용이 있으면 배경 터치로는 닫히지 않음
        onCancel();
      }}
    >
      <div
        className="w-full max-w-md rounded-3xl p-6 flex flex-col gap-4 anim-fade-slide"
        style={{ background: "var(--pt-2)", border: "1px solid var(--pt-5)", maxHeight: "90vh", overflowY: "auto" }}
      >
        {/* 헤더 */}
        <div className="flex items-center justify-between pb-3" style={{ borderBottom: "1px solid var(--pt-5)" }}>
          <div className="flex items-center gap-2">
            <Dumbbell size={18} className="text-volt" />
            <h3 className="font-cond font-bold text-ink-0 text-base leading-none">개인 운동 기록</h3>
          </div>
          <button onClick={handleCloseButton} className="tap-haptic w-8 h-8 rounded-full bg-pt-4 flex items-center justify-center text-ink-3">
            <X size={14} />
          </button>
        </div>

        {/* 날짜 — 종목·세트 입력이 더 잘 보이도록 슬림하게 */}
        <div className="flex flex-col gap-1.5">
          <label className="text-[10px] font-cond font-bold text-ink-3 uppercase tracking-wider">운동 날짜</label>
          <input
            type="date"
            value={date}
            onChange={e => setDate(e.target.value)}
            className="pt-input"
            style={{ padding: "8px 14px", fontSize: 14 }}
          />
        </div>

        {/* 누적된 종목 — 탭하면 다시 불러와 수정 가능 */}
        {draftExercises.length > 0 && (
          <div className="flex flex-col gap-1.5">
            {draftExercises.map((d) => (
              <div
                key={d.id}
                onClick={() => resumeDraft(d.id)}
                className="tap-haptic flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl cursor-pointer"
                style={{ background: "rgba(211,255,82,0.06)", border: "1px solid rgba(211,255,82,0.2)" }}
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <Check size={13} className="text-volt shrink-0" strokeWidth={3} />
                  <span className="text-sm font-cond font-bold text-ink-0 truncate">{d.name}</span>
                  <span className="text-[11px] font-cond text-ink-3 shrink-0">
                    · {d.sets.length}세트 (최고 {formatWeightLabel(draftWeight(d))})
                  </span>
                </span>
                <button
                  onClick={(e) => { e.stopPropagation(); removeDraft(d.id); }}
                  className="tap-haptic text-ink-4 hover:text-danger shrink-0"
                >
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* 운동 종목 */}
        <div className="flex flex-col gap-2">
          <label className="text-[10px] font-cond font-bold text-ink-3 uppercase tracking-wider">운동 종목</label>
          <div className="flex flex-wrap gap-2">
            {quickExercises.map(item => (
              <button key={item} onClick={() => selectExercise(item)}
                className="tap-haptic px-3 py-1.5 rounded-xl text-xs font-cond font-bold transition-colors"
                style={normalizeExerciseName(exerciseName) === item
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

          {autocompleteMatches.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {autocompleteMatches.map(n => (
                <button key={n} onClick={() => selectExercise(n)}
                  className="tap-haptic px-2.5 py-1 rounded-lg text-[11px] font-cond font-semibold"
                  style={{ background: "rgba(211,255,82,0.08)", border: "1px solid rgba(211,255,82,0.25)", color: "var(--volt)" }}>
                  {n}
                </button>
              ))}
            </div>
          )}

          {lastRecordHint && (
            <p className="text-[11px] font-cond text-ink-3 leading-relaxed">
              지난 기록:{" "}
              <span className="font-mono-num font-bold text-ink-1 tabular-nums">
                {formatWeightLabel(lastRecordHint.weight)} × {lastRecordHint.reps}회
              </span>
              {" "}({lastRecordHint.dateLabel})
            </p>
          )}
        </div>

        {/* 세트 입력 — 모달의 핵심 결정. 입력 중인 세트만 크게 열리고, 나머지는 한 줄로 압축됨 */}
        <div className="flex flex-col gap-2">
          {sets.map((set, si) => {
            const isPb = currentPb > 0 && calcOneRM(set.weight, set.reps) > currentPb;
            const isOpen = set.id === openSetId;

            if (!isOpen) {
              return (
                <div
                  key={set.id}
                  onClick={() => setOpenSetId(set.id)}
                  className="tap-haptic flex items-center justify-between py-2 px-1 cursor-pointer"
                >
                  <span className="text-[13px] font-cond font-semibold text-ink-2 tabular-nums">
                    {si + 1}세트 · {formatWeightLabel(set.weight)} × {set.reps}회
                  </span>
                  <button
                    onClick={(e) => { e.stopPropagation(); removeSet(set.id); }}
                    className="tap-haptic text-ink-4 hover:text-danger"
                  >
                    <X size={13} />
                  </button>
                </div>
              );
            }

            return (
              <div
                key={set.id}
                className="flex flex-col gap-2"
                style={si > 0 ? { paddingTop: 10, borderTop: "1px solid rgba(255,255,255,0.06)" } : undefined}
              >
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
                  <div className="flex items-center gap-2.5">
                    <div className="flex gap-1">
                      {([2.5, 5] as const).map((s) => (
                        <button key={s} onClick={() => setWeightStep(s)}
                          className="tap-haptic px-1.5 py-0.5 rounded-md text-[9px] font-cond font-bold leading-none"
                          style={weightStep === s
                            ? { background: "rgba(211,255,82,0.12)", color: "var(--volt)" }
                            : { background: "var(--pt-4)", color: "var(--ink-4)" }}>
                          {s}kg
                        </button>
                      ))}
                    </div>
                    {sets.length > 1 && (
                      <button onClick={() => removeSet(set.id)} className="tap-haptic text-ink-3 hover:text-danger">
                        <X size={13} />
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex gap-3">
                  <SetField
                    label="무게" unit="kg" value={set.weight}
                    onStep={(delta) => stepSet(set.id, "weight", delta)}
                    onDirectInput={(raw) => setSetDirect(set.id, "weight", raw)}
                  />
                  <SetField
                    label="횟수" unit="회" value={set.reps}
                    onStep={(delta) => stepSet(set.id, "reps", delta)}
                    onDirectInput={(raw) => setSetDirect(set.id, "reps", raw)}
                  />
                </div>
              </div>
            );
          })}

          <button onClick={addSet}
            className="tap-haptic py-2.5 rounded-xl flex items-center justify-center gap-1.5 font-cond font-bold text-xs"
            style={{ background: "var(--pt-4)", border: "1px solid var(--pt-5)", color: "var(--ink-0)" }}>
            <Plus size={12} strokeWidth={3} />세트 추가
          </button>
        </div>

        {/* 강도·컨디션·메모 — 기본 접힘, 세트 입력에서 시선이 분산되지 않게 함 */}
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setDetailsExpanded(v => !v)}
            className="tap-haptic w-full flex items-center justify-between text-[11px] font-cond font-semibold text-ink-3"
          >
            <span>강도 · 컨디션 · 메모 (선택)</span>
            <ChevronDown
              size={13}
              className="transition-transform duration-150"
              style={{ transform: detailsExpanded ? "rotate(180deg)" : "rotate(0deg)" }}
            />
          </button>

          {detailsExpanded && (
            <div className="flex flex-col gap-4 anim-fade-slide">
              <div className="flex flex-col gap-1.5">
                <p className="text-xs font-cond font-semibold text-ink-2">운동 강도</p>
                <div className="flex gap-1.5">
                  {INTENSITY_CHOICES.map(c => (
                    <TierChip key={c.value} label={c.label} active={intensity === c.value} onClick={() => setIntensity(c.value)} />
                  ))}
                </div>
                {intensityChoice && (
                  <p className="text-[11px] text-ink-3 leading-relaxed">{intensityChoice.desc}</p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <p className="text-xs font-cond font-semibold text-ink-2">컨디션</p>
                <div className="flex gap-1.5">
                  {CONDITION_CHOICES.map(c => (
                    <TierChip key={c.value} label={c.label} active={condition === c.value} onClick={() => setCondition(c.value)} />
                  ))}
                </div>
                {conditionChoice && (
                  <p className="text-[11px] text-ink-3 leading-relaxed">{conditionChoice.desc}</p>
                )}
              </div>

              <textarea value={workoutMemo} onChange={e => setWorkoutMemo(e.target.value)}
                placeholder="오늘의 특이사항, 자극 부위를 가볍게 적어보세요..."
                className="pt-input rounded-xl resize-none" rows={2}
                style={{ lineHeight: 1.6, paddingTop: 14, paddingBottom: 14 }} />
            </div>
          )}
        </div>

        {/* 다른 종목 추가 / 기록 완료 */}
        <div className="flex gap-3 pt-1">
          <ModalActionButton
            onClick={commitCurrentAsDraft}
            disabled={!exerciseName.trim()}
            tier="cta"
            className="flex-1 rounded-2xl flex items-center justify-center gap-1.5 font-cond font-bold bg-[#D3FF52]/08 border border-[#D3FF52]/20 text-[var(--volt)]"
            style={{ height: 52, fontSize: 13 }}
          >
            <Plus size={14} strokeWidth={3} />
            다른 종목 추가
          </ModalActionButton>
          <ModalActionButton
            onClick={save}
            disabled={saving || (!exerciseName.trim() && draftExercises.length === 0)}
            tier="complete"
            className="rounded-2xl flex items-center justify-center gap-2 font-cond font-bold bg-gradient-to-b from-[#D3FF52]/20 to-[#D3FF52]/07 border border-[#D3FF52]/35 text-[var(--volt)] shadow-[inset_0_1px_0_rgba(255,255,255,0.15)]"
            style={{ flex: 2, height: 52, fontSize: 15 }}
          >
            {saving ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                저장 중...
              </>
            ) : (
              <>
                <Check size={16} strokeWidth={3} />
                기록 완료
                <ChevronRight size={14} strokeWidth={2.5} className="opacity-70" />
              </>
            )}
          </ModalActionButton>
        </div>
      </div>
    </div>
  );
}
