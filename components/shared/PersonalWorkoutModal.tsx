"use client";

import { useState } from "react";
import { Plus, X, Copy, Dumbbell, Minus, Loader2, Check } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { ALL_EXERCISES, calcOneRM } from "@/lib/types";
import { getTodayISO } from "@/lib/utils";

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

/* ════════════════════════════════════════════════════════════════
   개인 운동 입력 모달 — WORKOUT 탭의 간편 기록 보조 경로, HOME 탭 캘린더의
   과거 날짜 "이 날의 개인 운동 기록하기" 양쪽에서 공용으로 사용
   ════════════════════════════════════════════════════════════════ */
const QUICK_EXERCISES = ["랫풀다운", "체스트프레스", "스쿼트", "데드리프트", "레그프레스", "숄더프레스"];

interface SetRow { weight: number; reps: number; }

export function PersonalWorkoutModal({ memberId, pbMap, initialDate, onSaved, onCancel, onPB }: {
  memberId: string; pbMap: Map<string, number>; initialDate?: string;
  onSaved: () => void; onCancel: () => void; onPB: (n: string) => void;
}) {
  const [date,         setDate]         = useState(initialDate || getTodayISO());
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
