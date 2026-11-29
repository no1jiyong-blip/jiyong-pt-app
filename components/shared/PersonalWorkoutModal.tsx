"use client";

import { useState } from "react";
import { Plus, X, Dumbbell, Minus, Loader2, Check, ChevronDown, ChevronRight } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { ALL_EXERCISES, calcOneRM } from "@/lib/types";
import { getTodayISO } from "@/lib/utils";
import { useTactilePress, type FeedbackTier } from "@/lib/tactileFeedback";

/* ════════════════════════════════════════════════════════════════
   개인 운동 입력 모달 — WORKOUT 탭의 간편 기록 보조 경로, HOME 탭 캘린더의
   과거 날짜 "이 날의 개인 운동 기록하기" 양쪽에서 공용으로 사용.
   세트 입력(핵심 결정)에 시선이 집중되도록 강도·컨디션·메모는 기본 접힘,
   숫자 1~10 그리드 대신 간결한 선택 칩으로 대체했다.
   ════════════════════════════════════════════════════════════════ */
const QUICK_EXERCISES = ["랫풀다운", "체스트프레스", "스쿼트", "데드리프트", "레그프레스", "숄더프레스"];

interface SetRow { weight: number; reps: number; }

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

/* 무게·횟수 입력 필드 — -/+ 스텝 버튼과 함께 숫자를 직접 탭해 키보드로 입력할 수 있음.
   테두리 없는 단일 서피스로 이전의 이중 박스(외곽 카드+내부 박스) 중첩을 없앴다 */
function SetField({
  label, unit, value, onChange, min, step,
}: {
  label: string; unit: string; value: number;
  onChange: (next: number) => void; min: number; step: number;
}) {
  return (
    <div className="flex-1 rounded-xl p-3" style={{ background: "#1E1E1E" }}>
      <span className="text-[9px] font-cond font-bold text-ink-3 block mb-1">{label}</span>
      <div className="flex items-center justify-between gap-1">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, value - step))}
          className="tap-haptic w-7 h-7 rounded-lg bg-pt-4 flex items-center justify-center text-ink-2 shrink-0"
        >
          <Minus size={14} />
        </button>
        <div className="flex items-baseline gap-0.5">
          <input
            type="text"
            inputMode="numeric"
            value={value}
            onChange={(e) => {
              const num = parseInt(e.target.value.replace(/[^0-9]/g, ""), 10);
              onChange(isNaN(num) ? min : Math.max(min, num));
            }}
            className="font-mono-num font-extrabold text-ink-0 bg-transparent text-center outline-none rounded-md"
            style={{ fontSize: 17, width: 44, padding: "2px 0" }}
          />
          <span className="text-xs font-normal text-ink-3">{unit}</span>
        </div>
        <button
          type="button"
          onClick={() => onChange(value + step)}
          className="tap-haptic w-7 h-7 rounded-lg bg-pt-4 flex items-center justify-center text-ink-2 shrink-0"
        >
          <Plus size={14} />
        </button>
      </div>
    </div>
  );
}

export function PersonalWorkoutModal({ memberId, pbMap, initialDate, onSaved, onCancel, onPB }: {
  memberId: string; pbMap: Map<string, number>; initialDate?: string;
  onSaved: () => void; onCancel: () => void; onPB: (n: string) => void;
}) {
  const [date,            setDate]            = useState(initialDate || getTodayISO());
  const [exerciseName,    setExerciseName]    = useState("");
  const [sets,            setSets]            = useState<SetRow[]>([{ weight: 20, reps: 12 }]);
  const [intensity,       setIntensity]       = useState(6);
  const [condition,       setCondition]       = useState(5);
  const [workoutMemo,     setWorkoutMemo]     = useState("");
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const [saving,          setSaving]          = useState(false);

  const updateSetValue = (si: number, k: "weight" | "reps", next: number) =>
    setSets((p) => p.map((s, idx) => (idx === si ? { ...s, [k]: next } : s)));
  /* 새 세트는 직전 세트의 무게·횟수를 그대로 이어받아 추가됨 (별도 "이전 세트 복사" 불필요) */
  const addSet    = () => setSets((p) => [...p, { ...p[p.length - 1] }]);
  const removeSet = (si: number) => setSets((p) => p.filter((_, idx) => idx !== si));

  const currentPb = exerciseName.trim() ? pbMap.get(exerciseName.trim()) ?? 0 : 0;

  const save = async () => {
    if (!exerciseName.trim() || sets.length === 0) return;
    setSaving(true);

    const isPb = currentPb > 0 && sets.some((s) => calcOneRM(s.weight, s.reps) > currentPb);

    const { error } = await supabase.from("personal_logs").insert({
      member_id: memberId, log_date: date,
      exercise_name: exerciseName.trim(),
      reps: Math.round(sets.reduce((a, s) => a + s.reps, 0) / sets.length) || null,
      sets: sets.length,
      workout_memo: workoutMemo.trim() || null,
      memo: workoutMemo.trim()
        ? `${workoutMemo.trim()} · RPE ${intensity} · 컨디션 ${condition}`
        : `RPE ${intensity} · 컨디션 ${condition}`,
      condition_score: condition,
    });

    setSaving(false);
    if (!error) { if (isPb) onPB(exerciseName.trim()); onSaved(); }
  };

  const intensityChoice = INTENSITY_CHOICES.find((c) => c.value === intensity);
  const conditionChoice = CONDITION_CHOICES.find((c) => c.value === condition);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-4"
      style={{ background: "rgba(0,0,0,0.8)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)" }}
      onClick={e => e.target === e.currentTarget && onCancel()}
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
          <button onClick={onCancel} className="tap-haptic w-8 h-8 rounded-full bg-pt-4 flex items-center justify-center text-ink-3">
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

        {/* 운동 종목 */}
        <div className="flex flex-col gap-2">
          <label className="text-[10px] font-cond font-bold text-ink-3 uppercase tracking-wider">운동 종목</label>
          <div className="flex flex-wrap gap-2">
            {QUICK_EXERCISES.map(item => (
              <button key={item} onClick={() => setExerciseName(item)}
                className="tap-haptic px-3 py-1.5 rounded-xl text-xs font-cond font-bold transition-colors"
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

        {/* 세트 입력 — 모달의 핵심 결정, 항상 전체 노출 */}
        <div className="flex flex-col gap-3">
          {sets.map((set, si) => {
            const isPb = currentPb > 0 && calcOneRM(set.weight, set.reps) > currentPb;
            return (
              <div
                key={si}
                className="flex flex-col gap-2"
                style={si > 0 ? { paddingTop: 12, borderTop: "1px solid rgba(255,255,255,0.06)" } : undefined}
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
                  {sets.length > 1 && (
                    <button onClick={() => removeSet(si)} className="tap-haptic text-ink-3 hover:text-danger">
                      <X size={13} />
                    </button>
                  )}
                </div>
                <div className="flex gap-3">
                  <SetField label="무게" unit="kg" value={set.weight} onChange={(n) => updateSetValue(si, "weight", n)} min={0} step={5} />
                  <SetField label="횟수" unit="회" value={set.reps} onChange={(n) => updateSetValue(si, "reps", n)} min={1} step={1} />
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

        {/* 저장 / 취소 */}
        <div className="flex gap-3 pt-1">
          <ModalActionButton
            onClick={onCancel}
            tier="cta"
            className="flex-1 rounded-2xl font-cond font-bold text-white/60 bg-white/[0.04] border border-white/10"
            style={{ height: 52, fontSize: 15 }}
          >
            취소
          </ModalActionButton>
          <ModalActionButton
            onClick={save}
            disabled={saving || !exerciseName.trim()}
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
