export interface ParsedVolumeSpec {
  weightKg?: number;
  reps?: number;
  sets?: number;
}

/**
 * 예: "80kg 8회 4세트", "100kg 5x5", "12회 3세트", "맨몸 15회" 등에서
 * kg / 회(reps) / 세트(sets) 키워드 및 패턴을 추출합니다.
 */
export function parseWorkoutKeywordSpec(rawText: string): ParsedVolumeSpec {
  const text = rawText.trim().toLowerCase();
  if (!text) return {};

  const result: ParsedVolumeSpec = {};

  // 1. 중량 추출: 80kg, 80 kg, 82.5kg 등
  const weightMatch = text.match(/(\d+(?:\.\d+)?)\s*kg\b/);
  if (weightMatch) {
    result.weightKg = Number(weightMatch[1]);
  }

  // 2. 횟수 추출: 8회, 8 reps, 8rep 등
  const repsMatch = text.match(/(\d+)\s*(?:회|reps?|번)\b/);
  if (repsMatch) {
    result.reps = Number(repsMatch[1]);
  }

  // 3. 세트 추출: 4세트, 4 sets, 4set 등
  const setsMatch = text.match(/(\d+)\s*(?:세트|sets?)\b/);
  if (setsMatch) {
    result.sets = Number(setsMatch[1]);
  }

  // 4. "4x8" 또는 "3x10" 형태(세트 x 횟수) 보완
  const crossMatch = text.match(/\b(\d+)\s*[x×*]\s*(\d+)\b/);
  if (crossMatch) {
    if (result.sets === undefined) result.sets = Number(crossMatch[1]);
    if (result.reps === undefined) result.reps = Number(crossMatch[2]);
  }

  return result;
}

/** parseWorkoutKeywordSpec의 역변환 — 기존 중량/횟수/세트 값을 "80kg 8회 4세트" 형태로 초기 표시할 때 사용 */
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
