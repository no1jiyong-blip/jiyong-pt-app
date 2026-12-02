"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, History } from "lucide-react";

export interface PrevSessionExercise {
  exercise_name: string;
  weight: number | null;
  reps: number | null;
  sets: number | null;
}

export interface PreviousSessionSummary {
  dateLabel: string;
  exercises: PrevSessionExercise[];
}

/* 접이식 "직전 회차 참고" 바 — 기본 접힘, 터치 시 목록 펼침. "불러오기"는
   펼침 상태와 무관하게 항상 탭 가능한 별도 액션 */
export function CollapsiblePrevSessionBar({
  prevSession,
  onApplyExercises,
}: {
  prevSession?: PreviousSessionSummary | null;
  onApplyExercises: (exercises: PrevSessionExercise[]) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  if (!prevSession || prevSession.exercises.length === 0) return null;

  return (
    <div className="rounded-xl p-3" style={{ background: "rgba(255,255,255,0.03)" }}>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
        >
          <span className="truncate text-[11px] font-cond text-ink-3">
            직전 회차 ·{" "}
            <span className="font-bold text-ink-1 tabular-nums">{prevSession.dateLabel}</span>{" "}
            <span className="tabular-nums">({prevSession.exercises.length}종목)</span>
          </span>
          {expanded ? (
            <ChevronUp size={13} className="text-ink-3 shrink-0" />
          ) : (
            <ChevronDown size={13} className="text-ink-3 shrink-0" />
          )}
        </button>

        <button
          type="button"
          onClick={() => onApplyExercises(prevSession.exercises)}
          className="tap-haptic flex items-center gap-1 text-[10px] font-cond font-bold text-volt bg-volt-glow px-2.5 py-1 rounded-full leading-none shrink-0"
        >
          <History size={11} /> 불러오기
        </button>
      </div>

      {expanded && (
        <div
          className="mt-2.5 flex flex-col gap-1.5 pt-2.5 anim-fade-slide"
          style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}
        >
          {prevSession.exercises.map((item, i) => (
            <div key={i} className="flex items-center justify-between gap-3 text-xs font-cond">
              <span className="truncate text-ink-1">{item.exercise_name}</span>
              <span className="text-ink-3 tabular-nums shrink-0">
                {item.weight ? `${item.weight}kg × ` : ""}
                {item.reps ?? 0}회 × {item.sets ?? 0}세트
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
