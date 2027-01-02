"use client";

import { useEffect, useState } from "react";
import { Copy, Minus, Plus, Trash2 } from "lucide-react";
import {
  parseRandomSetSequence,
  summarizeParsedSets,
  formatWorkoutSpec,
  formatSetSequenceSummary,
  type ParsedSetEntry,
} from "@/lib/parseSetSequence";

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
const WEIGHT_STEP = 2.5;

function clampScore(raw: string): number | "" {
  if (raw === "") return "";
  const num = Number(raw);
  if (Number.isNaN(num)) return "";
  return Math.max(40, Math.min(100, num));
}

function clampWeight(v: number): number {
  return Math.max(0, Math.round(v * 10) / 10);
}

/* 운동 프로그램 — 수업의 핵심, 종목마다 번호가 붙은 독립된 카드로 분리해
   가장 먼저 눈에 들어오도록 구성. id 기반으로 행을 식별해 추가/삭제/수정.
   피드백·특이사항은 세션 전체 공통 입력(SessionSharedNotesSection)으로 통합됐으므로
   여기서는 종목명·중량/횟수/세트·점수만 다룬다 */
export function ExerciseProgramList({
  exercises,
  exerciseOptions,
  recentExerciseNames = [],
  showScore = true,
  onAdd,
  onChangeRow,
  onRemoveRow,
}: {
  exercises: ExerciseSetRow[];
  exerciseOptions: readonly string[];
  // 최근/자주 기록한 종목 — 종목명 입력란 포커스 시 탭 한 번으로 고를 수 있는 칩으로 노출
  recentExerciseNames?: string[];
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
            recentExerciseNames={recentExerciseNames}
            showScore={showScore}
            onChange={(next) => onChangeRow(row.id, next)}
            onRemove={() => onRemoveRow(row.id)}
          />
        ))}
      </div>
    </div>
  );
}

function StepBtn({ icon, onClick }: { icon: React.ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="tap-haptic shrink-0 rounded-md flex items-center justify-center"
      style={{ width: 26, height: 26, background: "rgba(255,255,255,0.07)", color: "var(--ink-1)" }}
    >
      {icon}
    </button>
  );
}

function ProgramRow({
  row,
  index,
  exerciseOptions,
  recentExerciseNames,
  showScore,
  onChange,
  onRemove,
}: {
  row: ExerciseSetRow;
  index: number;
  exerciseOptions: readonly string[];
  recentExerciseNames: string[];
  showScore: boolean;
  onChange: (next: ExerciseSetRow) => void;
  onRemove: () => void;
}) {
  const listId = `ex-opt-${row.id}`;
  const parseRowSets = () => parseRandomSetSequence(row.setSequenceSummary || formatWorkoutSpec(row));

  // 세트 빌더 — 세트마다 독립된 행으로 항상 펼쳐 보여줘서, 선택 단계 없이
  // 바로 무게/횟수 스텝퍼를 탭해 실시간으로 기록할 수 있게 한다
  const [sets, setSets] = useState<ParsedSetEntry[]>(parseRowSets);
  // 텍스트 직접 입력 — 기존 자유 입력 포맷과의 하위 호환 모드(토글로 전환)
  const [textMode, setTextMode] = useState(false);
  const [quickSpecText, setQuickSpecText] = useState(() => row.setSequenceSummary || formatWorkoutSpec(row));
  const [nameFocused, setNameFocused] = useState(false);

  // row.id가 바뀌거나(종목 교체, 직전 회차 불러오기 등) 외부에서 row 값이 새로 주입되면 재동기화
  useEffect(() => {
    setSets(parseRowSets());
    setQuickSpecText(row.setSequenceSummary || formatWorkoutSpec(row));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row.id]);

  // 세트 배열이 바뀔 때마다 요약 텍스트(setSequenceSummary)와 통계용 요약값(weightKg/reps/sets)을
  // 함께 재계산해서 저장 — 재진입 시 이 요약 텍스트에서 세트 행이 다시 복원된다
  const commitSets = (nextSets: ParsedSetEntry[]) => {
    setSets(nextSets);
    const summary = summarizeParsedSets(nextSets);
    const sequenceSummary = formatSetSequenceSummary(nextSets);
    setQuickSpecText(sequenceSummary);
    onChange({
      ...row,
      weightKg: summary.weightKg,
      reps: summary.reps,
      sets: summary.sets,
      setSequenceSummary: sequenceSummary,
    });
  };

  const addSet = () => {
    const last = sets[sets.length - 1];
    commitSets([...sets, last ? { ...last } : { weightKg: null, reps: 10 }]);
  };

  const duplicateSet = (i: number) => {
    const next = [...sets];
    next.splice(i + 1, 0, { ...sets[i] });
    commitSets(next);
  };

  const removeSet = (i: number) => {
    commitSets(sets.filter((_, idx) => idx !== i));
  };

  const updateSet = (i: number, patch: Partial<ParsedSetEntry>) => {
    commitSets(sets.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));
  };

  // 텍스트 직접 입력 — 자유 텍스트를 그대로 파싱해 저장하되, 세트 행 모드로 되돌아가도
  // 같은 세트 배열을 그대로 보여줄 수 있게 sets 상태도 함께 갱신한다
  const handleQuickSpecChange = (value: string) => {
    setQuickSpecText(value);
    const parsedSets = parseRandomSetSequence(value);
    const summary = summarizeParsedSets(parsedSets);
    const sequenceSummary = formatSetSequenceSummary(parsedSets);
    setSets(parsedSets);
    onChange({
      ...row,
      weightKg: summary.weightKg !== "" ? summary.weightKg : row.weightKg,
      reps: summary.reps !== "" ? summary.reps : row.reps,
      sets: summary.sets !== "" ? summary.sets : row.sets,
      setSequenceSummary: sequenceSummary || row.setSequenceSummary,
    });
  };

  const handleQuickSpecBlur = () => {
    const parsedSets = parseRandomSetSequence(quickSpecText);
    if (parsedSets.length > 0) {
      const summary = formatSetSequenceSummary(parsedSets);
      if (summary) setQuickSpecText(summary);
    }
  };

  const nameSuggestions = recentExerciseNames.filter((n) => n !== row.name).slice(0, 6);

  return (
    <div className="rounded-xl p-3 flex flex-col gap-2.5" style={{ background: "var(--pt-4)" }}>
      <div className="flex items-center gap-2">
        <span className="font-cond text-xs tabular-nums text-ink-3 shrink-0">{index + 1}</span>
        {/* 종목명 입력 — 비어 보이지 않도록 다른 입력란과 동일한 .pt-input-flat 박스로 */}
        <input
          type="text"
          list={listId}
          value={row.name}
          onChange={(e) => onChange({ ...row, name: e.target.value })}
          onFocus={() => setNameFocused(true)}
          onBlur={() => setNameFocused(false)}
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

      {/* 종목 선택 편의 — 종목명 입력란 포커스 시 최근/자주 쓴 종목을 탭 한 번으로 선택 */}
      {nameFocused && nameSuggestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {nameSuggestions.map((n) => (
            <button
              key={n}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onChange({ ...row, name: n })}
              className="tap-haptic rounded-full px-2.5 py-1 text-[11px] font-cond font-bold"
              style={{ background: "rgba(255,255,255,0.05)", color: "var(--ink-2)" }}
            >
              {n}
            </button>
          ))}
        </div>
      )}

      {/* 세트 구성 — 칩 빌더(기본) / 텍스트 직접 입력(하위 호환) */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-cond font-bold text-ink-4 uppercase tracking-wider leading-none">세트</span>
          <button
            type="button"
            onClick={() => setTextMode((v) => !v)}
            className="text-[10px] font-cond font-bold text-ink-3 leading-none"
          >
            {textMode ? "칩으로 입력" : "텍스트 직접 입력"}
          </button>
        </div>

        {textMode ? (
          <input
            type="text"
            value={quickSpecText}
            onChange={(e) => handleQuickSpecChange(e.target.value)}
            onBlur={handleQuickSpecBlur}
            placeholder="예: 40kg 12회 50kg 8회"
            className="pt-input-flat text-xs tabular-nums"
            style={{ height: 36, minHeight: 0, padding: "0 12px", lineHeight: "36px" }}
          />
        ) : (
          <>
            {sets.length === 0 ? (
              <p className="text-[11px] font-cond text-ink-4 py-1">세트를 추가해 기록을 시작하세요</p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {sets.map((s, i) => (
                  <div key={i} className="flex items-center gap-1.5">
                    <span className="text-[11px] font-cond font-bold text-ink-3 tabular-nums w-5 shrink-0 text-center">
                      {i + 1}
                    </span>
                    {/* 무게 — 탭 한 번에 2.5kg 단위로 조정, 숫자를 직접 눌러 입력도 가능 */}
                    <div className="flex items-center rounded-lg overflow-hidden shrink-0" style={{ background: "rgba(255,255,255,0.05)" }}>
                      <StepBtn icon={<Minus size={12} />} onClick={() => updateSet(i, { weightKg: clampWeight((s.weightKg ?? 0) - WEIGHT_STEP) })} />
                      <input
                        type="number"
                        inputMode="decimal"
                        value={s.weightKg ?? ""}
                        onChange={(e) => updateSet(i, { weightKg: e.target.value === "" ? null : Number(e.target.value) })}
                        placeholder="0"
                        className="w-11 text-center bg-transparent font-mono-num font-bold text-sm tabular-nums text-ink-0"
                        style={{ border: "none", outline: "none" }}
                      />
                      <span className="text-[10px] font-cond text-ink-4 pr-2 shrink-0">kg</span>
                      <StepBtn icon={<Plus size={12} />} onClick={() => updateSet(i, { weightKg: clampWeight((s.weightKg ?? 0) + WEIGHT_STEP) })} />
                    </div>
                    {/* 횟수 — 탭 한 번에 1회 단위로 조정 */}
                    <div className="flex items-center rounded-lg overflow-hidden shrink-0" style={{ background: "rgba(255,255,255,0.05)" }}>
                      <StepBtn icon={<Minus size={12} />} onClick={() => updateSet(i, { reps: Math.max(0, (s.reps ?? 0) - 1) })} />
                      <input
                        type="number"
                        inputMode="numeric"
                        value={s.reps ?? ""}
                        onChange={(e) => updateSet(i, { reps: e.target.value === "" ? null : Number(e.target.value) })}
                        placeholder="0"
                        className="w-9 text-center bg-transparent font-mono-num font-bold text-sm tabular-nums text-ink-0"
                        style={{ border: "none", outline: "none" }}
                      />
                      <span className="text-[10px] font-cond text-ink-4 pr-2 shrink-0">회</span>
                      <StepBtn icon={<Plus size={12} />} onClick={() => updateSet(i, { reps: (s.reps ?? 0) + 1 })} />
                    </div>
                    <button
                      type="button"
                      onClick={() => duplicateSet(i)}
                      aria-label="세트 복제"
                      className="tap-haptic shrink-0 ml-auto p-1.5 text-ink-3"
                    >
                      <Copy size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSet(i)}
                      aria-label="세트 삭제"
                      className="tap-haptic shrink-0 p-1.5 text-ink-3 hover:text-danger"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={addSet}
              className="tap-haptic flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-cond font-bold"
              style={{ background: "rgba(255,255,255,0.05)", color: "#2FD172", border: "1px dashed rgba(47,209,114,0.35)" }}
            >
              <Plus size={12} /> 세트 추가
            </button>
          </>
        )}
      </div>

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
