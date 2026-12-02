"use client";

import { Trash2 } from "lucide-react";

export interface ExerciseRowValue {
  exercise_name: string;
  weight: number;
  reps: number;
  sets: number;
}

/* 종목 행 입력 — kg/회/세트 단위를 캡션으로 명확히 표기한 카드형 입력 행.
   LiveRecordModal의 "운동 기록" 섹션에서 종목마다 하나씩 렌더링된다 */
export function ExerciseRowInput({
  row,
  index,
  exerciseOptions,
  onChange,
  onRemove,
}: {
  row: ExerciseRowValue;
  index: number;
  exerciseOptions: readonly string[];
  onChange: (next: ExerciseRowValue) => void;
  onRemove: () => void;
}) {
  const listId = `ex-opt-${index}`;

  return (
    <div className="rounded-2xl p-3 flex flex-col gap-2.5" style={{ background: "var(--pt-2)" }}>
      <div className="flex items-center justify-between gap-2">
        <input
          type="text"
          list={listId}
          value={row.exercise_name}
          onChange={(e) => onChange({ ...row, exercise_name: e.target.value })}
          placeholder="종목명 입력"
          className="min-w-0 flex-1 bg-transparent text-sm font-cond font-bold text-ink-0 placeholder:text-ink-4 outline-none"
        />
        <datalist id={listId}>
          {exerciseOptions.map((e) => (
            <option key={e} value={e} />
          ))}
        </datalist>
        <button
          type="button"
          onClick={onRemove}
          aria-label="종목 삭제"
          className="w-7 h-7 flex items-center justify-center text-ink-3 hover:text-danger shrink-0"
        >
          <Trash2 size={13} />
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {(
          [
            ["weight", "중량 (kg)", "decimal"],
            ["reps", "횟수 (회)", "numeric"],
            ["sets", "세트", "numeric"],
          ] as const
        ).map(([key, label, mode]) => (
          <label key={key} className="flex flex-col gap-1">
            <span className="text-[10px] font-cond text-ink-3 leading-none">{label}</span>
            <input
              type="number"
              inputMode={mode}
              value={row[key] || ""}
              onChange={(e) =>
                onChange({ ...row, [key]: e.target.value === "" ? 0 : Number(e.target.value) })
              }
              className="pt-input text-center tabular-nums"
              style={{ minHeight: 40, padding: "8px 6px", fontSize: 13 }}
            />
          </label>
        ))}
      </div>
    </div>
  );
}
