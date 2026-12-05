"use client";

import { useEffect, useState } from "react";
import { parseRandomSetSequence, summarizeParsedSets, formatWorkoutSpec, formatSetSequenceSummary } from "@/lib/parseSetSequence";

export interface ExerciseSetRow {
  id: string;
  name: string;
  weightKg: number | "";
  reps: number | "";
  sets: number | "";
  // 수행 점수(40~100) — 트레이너 운동일지 피드 + GROWTH 탭 집계에 쓰임, 회원에게 점수 자체는 노출 안 함
  score: number | "";
  // 세트별 흐름 요약("40kg×12회 · 50kg×8회") — exercise_records.description에 그대로 저장되어
  // 통계용 요약값(weight/reps/sets)과 별개로 운동일지 카드에서도 원래 입력한 세트 흐름을 보여준다
  setSequenceSummary: string;
}

const SCORE_PRESETS = [60, 70, 80, 90, 100] as const;

function clampScore(raw: string): number | "" {
  if (raw === "") return "";
  const num = Number(raw);
  if (Number.isNaN(num)) return "";
  return Math.max(40, Math.min(100, num));
}

/* 운동 프로그램 — 수업의 핵심, 종목마다 번호가 붙은 독립된 카드로 분리해
   가장 먼저 눈에 들어오도록 구성. id 기반으로 행을 식별해 추가/삭제/수정.
   피드백·특이사항은 세션 전체 공통 입력(SessionSharedNotesSection)으로 통합됐으므로
   여기서는 종목명·중량/횟수/세트·점수만 다룬다 */
export function ExerciseProgramList({
  exercises,
  exerciseOptions,
  showScore = true,
  onAdd,
  onChangeRow,
  onRemoveRow,
}: {
  exercises: ExerciseSetRow[];
  exerciseOptions: readonly string[];
  // 다음 주 프로그램 플래너처럼 "목표 세트"만 미리 잡아둘 때는 수행 점수가 아직 의미가 없으므로 숨김
  showScore?: boolean;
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
          className="flex items-center gap-1 text-xs font-cond font-bold text-volt px-2 py-1 leading-none"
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
            showScore={showScore}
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
  showScore,
  onChange,
  onRemove,
}: {
  row: ExerciseSetRow;
  index: number;
  exerciseOptions: readonly string[];
  showScore: boolean;
  onChange: (next: ExerciseSetRow) => void;
  onRemove: () => void;
}) {
  const listId = `ex-opt-${row.id}`;
  // 저장된 세트별 흐름 요약이 있으면 그걸 그대로, 없으면 "80kg 8회 4세트" 형태로 초기 표시
  const [quickSpecText, setQuickSpecText] = useState(() => row.setSequenceSummary || formatWorkoutSpec(row));

  // row.id가 바뀌거나(종목 교체, 직전 회차 불러오기 등) 외부에서 row 값이 새로 주입되면 입력 텍스트도 재동기화
  useEffect(() => {
    setQuickSpecText(row.setSequenceSummary || formatWorkoutSpec(row));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row.id]);

  /* 무작위/순차 세트 기록도 그대로 — "40kg 12회 50kg 8회", "50kg 12개, 60kg 10개",
     "80kg 8회 4세트" 등을 세트 배열로 파싱한 뒤 최고중량·평균횟수·세트수로 요약해 반영하고,
     세트별 흐름 요약("40kg×12회 · 50kg×8회")도 함께 저장해 카드에서 다시 보여줄 수 있게 한다 */
  const handleQuickSpecChange = (value: string) => {
    setQuickSpecText(value);
    const parsedSets = parseRandomSetSequence(value);
    const summary = summarizeParsedSets(parsedSets);
    const sequenceSummary = formatSetSequenceSummary(parsedSets);
    onChange({
      ...row,
      weightKg: summary.weightKg !== "" ? summary.weightKg : row.weightKg,
      reps: summary.reps !== "" ? summary.reps : row.reps,
      sets: summary.sets !== "" ? summary.sets : row.sets,
      setSequenceSummary: sequenceSummary || row.setSequenceSummary,
    });
  };

  // 포커스를 벗어나면 "40kg 12회 50kg 8회"처럼 자유 입력한 텍스트를
  // "40kg×12회 · 50kg×8회" 형태의 깔끔한 요약으로 정규화해서 보여준다
  const handleQuickSpecBlur = () => {
    const parsedSets = parseRandomSetSequence(quickSpecText);
    if (parsedSets.length > 0) {
      const summary = formatSetSequenceSummary(parsedSets);
      if (summary) setQuickSpecText(summary);
    }
  };

  return (
    <div className="rounded-xl p-3 flex flex-col gap-2" style={{ background: "var(--pt-4)" }}>
      <div className="flex items-center gap-2">
        <span className="font-cond text-xs tabular-nums text-ink-3 shrink-0">{index + 1}</span>
        {/* 종목명 입력 — 비어 보이지 않도록 다른 입력란과 동일한 .pt-input-flat 박스로 */}
        <input
          type="text"
          list={listId}
          value={row.name}
          onChange={(e) => onChange({ ...row, name: e.target.value })}
          placeholder="예: 랫풀다운, 데드리프트"
          className="pt-input-flat min-w-0 flex-1 text-sm font-cond font-bold text-ink-0"
          style={{ height: 36, minHeight: 0, padding: "0 10px", lineHeight: "36px" }}
        />
        <datalist id={listId}>
          {exerciseOptions.map((e) => (
            <option key={e} value={e} />
          ))}
        </datalist>
        <button
          type="button"
          onClick={onRemove}
          className="px-1.5 py-0.5 text-xs font-cond text-ink-3 hover:text-danger shrink-0"
        >
          삭제
        </button>
      </div>

      {/* 중량·횟수·세트 입력 — 무작위/순차 세트도 그대로: "40kg 12회 50kg 8회" */}
      <input
        type="text"
        value={quickSpecText}
        onChange={(e) => handleQuickSpecChange(e.target.value)}
        onBlur={handleQuickSpecBlur}
        placeholder="예: 40kg 12회 50kg 8회"
        className="pt-input-flat text-xs tabular-nums"
        style={{ height: 36, minHeight: 0, padding: "0 12px", lineHeight: "36px" }}
      />

      {/* 수행 점수(40~100) + 빠른 점수 칩 — 높이·중앙선을 맞춰 한 줄로 정렬. 계획 단계(목표 세트)에서는 숨김 */}
      {showScore && (
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-cond text-ink-3 shrink-0">
            <span>점수</span>
            <input
              type="number"
              inputMode="numeric"
              min={40}
              max={100}
              value={row.score}
              onChange={(e) => onChange({ ...row, score: clampScore(e.target.value) })}
              placeholder="점수"
              className="pt-input-flat text-center tabular-nums font-cond font-bold text-volt"
              style={{ width: 56, height: 32, minHeight: 0, padding: "0 4px", fontSize: 12, lineHeight: "32px" }}
            />
            <span className="text-[11px] font-cond text-ink-4">점</span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {SCORE_PRESETS.map((preset) => {
              const active = row.score === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChange({ ...row, score: preset })}
                  className="flex items-center justify-center rounded-md text-[11px] font-cond font-bold tabular-nums transition-colors"
                  style={{
                    height: 32,
                    width: 30,
                    ...(active
                      ? { background: "rgba(211,255,82,0.15)", color: "var(--volt)" }
                      : { background: "transparent", color: "var(--ink-4)" }),
                  }}
                >
                  {preset}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
