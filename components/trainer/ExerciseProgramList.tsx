"use client";

import { useState } from "react";
import { parseWorkoutKeywordSpec } from "@/lib/parseWorkoutSpec";

export interface ExerciseSetRow {
  id: string;
  name: string;
  weightKg: number | "";
  reps: number | "";
  sets: number | "";
  // 수행 점수(0~100) — 트레이너 운동일지 피드에만 표시, 회원에게는 노출 안 함
  score: number | "";
  // 종목별 짧은 피드백 — 트레이너 전용
  feedback: string;
  // 종목별 작은 특이사항 — 트레이너 전용 (예: "TFL 단축, 좌측 약화")
  note: string;
}

const SCORE_PRESETS = [70, 80, 90, 100] as const;

function clampScore(raw: string): number | "" {
  if (raw === "") return "";
  const num = Number(raw);
  if (Number.isNaN(num)) return "";
  return Math.max(0, Math.min(100, num));
}

/* 운동 프로그램 — 수업의 핵심, 종목마다 번호가 붙은 독립된 카드로 분리해
   가장 먼저 눈에 들어오도록 구성. id 기반으로 행을 식별해 추가/삭제/수정 */
export function ExerciseProgramList({
  exercises,
  exerciseOptions,
  onAdd,
  onChangeRow,
  onRemoveRow,
}: {
  exercises: ExerciseSetRow[];
  exerciseOptions: readonly string[];
  onAdd: () => void;
  onChangeRow: (id: string, next: ExerciseSetRow) => void;
  onRemoveRow: (id: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-cond font-bold tracking-wider uppercase leading-none text-ink-2">
          운동 프로그램 ({exercises.length})
        </span>
        <button
          type="button"
          onClick={onAdd}
          className="flex items-center gap-1 text-xs font-cond font-bold text-volt bg-volt-glow px-3 py-1.5 rounded-full leading-none"
        >
          + 종목 추가
        </button>
      </div>

      <div className="flex flex-col gap-2">
        {exercises.map((row, idx) => (
          <ProgramRow
            key={row.id}
            row={row}
            index={idx}
            exerciseOptions={exerciseOptions}
            onChange={(next) => onChangeRow(row.id, next)}
            onRemove={() => onRemoveRow(row.id)}
          />
        ))}
      </div>
    </div>
  );
}

function ProgramRow({
  row,
  index,
  exerciseOptions,
  onChange,
  onRemove,
}: {
  row: ExerciseSetRow;
  index: number;
  exerciseOptions: readonly string[];
  onChange: (next: ExerciseSetRow) => void;
  onRemove: () => void;
}) {
  const listId = `ex-opt-${row.id}`;
  const [quickSpecText, setQuickSpecText] = useState("");

  /* 빠른 입력 — "80kg 8회 4세트" 같은 자연스러운 표기를 바로 중량/횟수/세트로 반영 */
  const handleQuickSpecChange = (value: string) => {
    setQuickSpecText(value);
    const parsed = parseWorkoutKeywordSpec(value);
    onChange({
      ...row,
      weightKg: parsed.weightKg !== undefined ? parsed.weightKg : row.weightKg,
      reps: parsed.reps !== undefined ? parsed.reps : row.reps,
      sets: parsed.sets !== undefined ? parsed.sets : row.sets,
    });
  };

  return (
    <div className="rounded-2xl p-3 flex flex-col gap-2.5" style={{ background: "var(--pt-2)" }}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="font-cond text-xs tabular-nums text-ink-3 shrink-0">{index + 1}</span>
          <input
            type="text"
            list={listId}
            value={row.name}
            onChange={(e) => onChange({ ...row, name: e.target.value })}
            placeholder="종목명 입력"
            className="min-w-0 flex-1 bg-transparent text-sm font-cond font-bold text-ink-0 placeholder:text-ink-4 outline-none"
          />
          <datalist id={listId}>
            {exerciseOptions.map((e) => (
              <option key={e} value={e} />
            ))}
          </datalist>
        </div>
        <button
          type="button"
          onClick={onRemove}
          className="px-2 py-0.5 text-xs font-cond text-ink-3 hover:text-danger shrink-0"
        >
          삭제
        </button>
      </div>

      {/* 빠른 입력 — 예: "80kg 8회 4세트" 또는 "100kg 5x5" */}
      <input
        type="text"
        value={quickSpecText}
        onChange={(e) => handleQuickSpecChange(e.target.value)}
        placeholder="빠른 입력 (예: 80kg 8회 4세트 또는 12회 3세트)"
        className="pt-input text-xs"
        style={{ padding: "8px 12px" }}
      />

      <div className="grid grid-cols-3 gap-2">
        {(
          [
            ["weightKg", "중량 (kg)", "decimal"],
            ["reps", "횟수 (회)", "numeric"],
            ["sets", "세트", "numeric"],
          ] as const
        ).map(([key, label, mode]) => (
          <label key={key} className="flex flex-col gap-1">
            <span className="text-[10px] font-cond text-ink-3 leading-none">{label}</span>
            <input
              type="number"
              inputMode={mode}
              value={row[key]}
              onChange={(e) =>
                onChange({
                  ...row,
                  [key]: e.target.value === "" ? "" : Number(e.target.value),
                })
              }
              className="pt-input text-center tabular-nums"
              style={{ minHeight: 40, padding: "8px 6px", fontSize: 13 }}
            />
          </label>
        ))}
      </div>

      {/* 수행 점수(0~100) + 빠른 점수 칩 — 트레이너 전용 */}
      <div className="flex items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-xs font-cond text-ink-3">
          <span>수행 점수</span>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={100}
            value={row.score}
            onChange={(e) => onChange({ ...row, score: clampScore(e.target.value) })}
            placeholder="0~100"
            className="pt-input text-right tabular-nums font-cond font-bold text-volt"
            style={{ width: 64, padding: "4px 8px", fontSize: 13 }}
          />
          <span className="text-[11px] font-cond text-ink-4">점</span>
        </label>
        <div className="flex items-center gap-1">
          {SCORE_PRESETS.map((preset) => {
            const active = row.score === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => onChange({ ...row, score: preset })}
                className="rounded-md px-2 py-1 text-[11px] font-cond font-bold tabular-nums transition-colors"
                style={
                  active
                    ? { background: "rgba(211,255,82,0.15)", color: "var(--volt)" }
                    : { background: "var(--pt-1)", color: "var(--ink-3)" }
                }
              >
                {preset}
              </button>
            );
          })}
        </div>
      </div>

      {/* 종목별 피드백 + 특이사항 — 트레이너 전용 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        <input
          type="text"
          value={row.feedback}
          onChange={(e) => onChange({ ...row, feedback: e.target.value })}
          placeholder="종목 피드백 (작게 메모)"
          className="pt-input text-xs"
          style={{ padding: "8px 12px" }}
        />
        <input
          type="text"
          value={row.note}
          onChange={(e) => onChange({ ...row, note: e.target.value })}
          placeholder="종목 특이사항 (예: TFL 단축, 좌측 약화)"
          className="pt-input text-xs"
          style={{ padding: "8px 12px" }}
        />
      </div>
    </div>
  );
}
