export interface ParsedSetEntry {
  weightKg: number | null;
  reps: number | null;
}

/**
 * "40kg 12회 50kg 8회", "50kg 12개, 60kg 10개", "80kg 8회 4세트", "3x10" 등
 * 무작위/연속 세트 텍스트를 세트 배열로 변환합니다.
 */
export function parseRandomSetSequence(rawText: string): ParsedSetEntry[] {
  const cleaned = rawText.trim();
  if (!cleaned) return [];

  const sets: ParsedSetEntry[] = [];

  // 1. "50kg 12회" 또는 "50kg 12개" 쌍을 순서대로 추출
  const pairRegex = /(\d+(?:\.\d+)?)\s*kg\s*,?\s*(\d+)\s*(?:회|개|reps?|번)?/gi;
  let match: RegExpExecArray | null;

  while ((match = pairRegex.exec(cleaned)) !== null) {
    sets.push({
      weightKg: Number(match[1]),
      reps: Number(match[2]),
    });
  }

  if (sets.length > 0) {
    // 쌍이 정확히 하나만 잡혔는데("80kg 8회") 뒤에 "4세트"처럼 세트 수가 별도로
    // 붙어 있으면, 그 한 쌍을 세트 수만큼 복제해야 한다. 그렇지 않으면 세트 수가
    // 무시되고 항상 1세트로만 저장되어(통계 볼륨 계산이 실제보다 축소됨) 버그였음.
    // 쌍이 2개 이상이면 이미 각 세트가 명시적으로 적힌 것이므로 손대지 않는다.
    if (sets.length === 1) {
      const setsCountMatch = cleaned.match(/(\d+)\s*(?:세트|sets?)/i);
      if (setsCountMatch) {
        const count = Math.max(1, Number(setsCountMatch[1]));
        const only = sets[0];
        return Array.from({ length: count }, () => ({ ...only }));
      }
    }
    return sets;
  }

  // 2. "80kg 8회 4세트"처럼 뒤에 '세트'가 붙은 경우
  const weightMatch = cleaned.match(/(\d+(?:\.\d+)?)\s*kg/i);
  const repsMatch = cleaned.match(/(\d+)\s*(?:회|개|reps?|번)/i);
  const setsCountMatch = cleaned.match(/(\d+)\s*(?:세트|sets?)/i);

  if (weightMatch || repsMatch) {
    const w = weightMatch ? Number(weightMatch[1]) : null;
    const r = repsMatch ? Number(repsMatch[1]) : null;
    const count = setsCountMatch ? Math.max(1, Number(setsCountMatch[1])) : 1;
    for (let i = 0; i < count; i += 1) {
      sets.push({ weightKg: w, reps: r });
    }
    return sets;
  }

  // 3. "3x10" 형태
  const crossMatch = cleaned.match(/\b(\d+)\s*[x×*]\s*(\d+)\b/);
  if (crossMatch) {
    const count = Math.max(1, Number(crossMatch[1]));
    const r = Number(crossMatch[2]);
    for (let i = 0; i < count; i += 1) {
      sets.push({ weightKg: null, reps: r });
    }
    return sets;
  }

  // 4. "12개, 10개"처럼 횟수/개수만 여러 개 적힌 경우
  const repsOnlyMatches = Array.from(cleaned.matchAll(/(\d+)\s*(?:회|개|reps?|번)/gi));
  if (repsOnlyMatches.length > 0) {
    return repsOnlyMatches.map((m) => ({
      weightKg: null,
      reps: Number(m[1]),
    }));
  }

  return [];
}

/** 세트 배열을 "40kg×12회 · 50kg×8회"처럼 짧고 깔끔한 한 줄로 포맷 — quickSpecText 정규화에 사용 */
export function formatSetSequenceSummary(sets: ParsedSetEntry[]): string {
  if (!sets || sets.length === 0) return "";
  return sets
    .map((s) => {
      const w = s.weightKg != null ? `${s.weightKg}kg` : "";
      const r = s.reps != null ? `${s.reps}회` : "";
      if (w && r) return `${w}×${r}`;
      return w || r;
    })
    .filter(Boolean)
    .join(" · ");
}

/** 파싱된 세트 배열에서 기존 exercise_records 컬럼(최고중량·평균횟수·세트수)으로 요약 —
    통계/GROWTH 집계는 이 요약값을 그대로 사용한다 */
export function summarizeParsedSets(sets: ParsedSetEntry[]): {
  weightKg: number | "";
  reps: number | "";
  sets: number | "";
  totalVolume: number;
} {
  if (!sets || sets.length === 0) {
    return { weightKg: "", reps: "", sets: "", totalVolume: 0 };
  }

  const weights = sets
    .map((s) => s.weightKg)
    .filter((w): w is number => typeof w === "number" && !Number.isNaN(w));
  const repsList = sets
    .map((s) => s.reps)
    .filter((r): r is number => typeof r === "number" && !Number.isNaN(r));

  const maxWeight = weights.length > 0 ? Math.max(...weights) : "";
  const avgReps =
    repsList.length > 0
      ? Math.round(repsList.reduce((a, b) => a + b, 0) / repsList.length)
      : "";

  const totalVolume = sets.reduce((sum, s) => {
    if (typeof s.weightKg === "number" && typeof s.reps === "number") {
      return sum + s.weightKg * s.reps;
    }
    return sum;
  }, 0);

  return { weightKg: maxWeight, reps: avgReps, sets: sets.length, totalVolume };
}

/** summarizeParsedSets의 역방향 — 기존 중량/횟수/세트 값을 "80kg 8회 4세트" 형태로 초기 표시할 때 사용 */
export function formatWorkoutSpec(spec: {
  weightKg: number | "";
  reps: number | "";
  sets: number | "";
}): string {
  const parts: string[] = [];
  if (spec.weightKg !== "") parts.push(`${spec.weightKg}kg`);
  if (spec.reps !== "") parts.push(`${spec.reps}회`);
  if (spec.sets !== "") parts.push(`${spec.sets}세트`);
  return parts.join(" ");
}

/** DB에 저장된 중량/횟수/세트(number | null)를 "115kg × 8회 · 4세트"처럼 한 줄로 압축 —
    운동일지 카드의 종목 리스트에서 "중량 - · 횟수 - · 세트 -" 같은 중복 라벨 대신 사용 */
export function formatCompactSpec(spec: {
  weightKg: number | null;
  reps: number | null;
  sets: number | null;
}): string {
  const weightReps: string[] = [];
  if (spec.weightKg != null) weightReps.push(`${spec.weightKg}kg`);
  if (spec.reps != null) weightReps.push(`${spec.reps}회`);
  const main = weightReps.join(" × ");
  if (spec.sets != null) return main ? `${main} · ${spec.sets}세트` : `${spec.sets}세트`;
  return main;
}
