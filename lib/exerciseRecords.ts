import { supabase } from "@/lib/supabase";

interface ExerciseRowForSave {
  name: string;
  weightKg: number | "";
  reps: number | "";
  sets: number | "";
  score: number | "";
  setSequenceSummary: string;
}

function isSchemaCacheColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === "PGRST204") return true;
  return !!error.message && /schema cache/i.test(error.message);
}

/* exercise_records insert — score/description 컬럼이 아직 실제 DB에 반영되지 않아
   PostgREST 스키마 캐시 오류(PGRST204, "...column... schema cache...")가 나면
   해당 컬럼을 하나씩 제외하고 다시 시도해, 마이그레이션이 적용되기 전에도
   종목 기록(이름/중량/횟수/세트) 자체는 유실되지 않게 한다.
   스키마 캐시 문제가 아닌 다른 에러(제약 조건 위반 등)는 바로 반환하고 재시도하지 않는다 */
export async function insertExerciseRecordsWithFallback(
  sessionId: string,
  rows: ExerciseRowForSave[]
): Promise<{ error: { message: string } | null }> {
  const validRows = rows.filter((r) => r.name.trim());
  if (validRows.length === 0) return { error: null };

  const base = (r: ExerciseRowForSave) => ({
    session_id: sessionId,
    exercise_name: r.name.trim(),
    weight: r.weightKg === "" ? null : r.weightKg,
    reps: r.reps === "" ? null : r.reps,
    sets: r.sets === "" ? null : r.sets,
  });

  const attempts: Array<Record<string, unknown>[]> = [
    validRows.map((r) => ({ ...base(r), score: r.score === "" ? null : r.score, description: r.setSequenceSummary || null })),
    validRows.map((r) => ({ ...base(r), description: r.setSequenceSummary || null })),
    validRows.map((r) => base(r)),
  ];

  let lastError: { message: string; code?: string } | null = null;
  for (const payload of attempts) {
    const { error } = await supabase.from("exercise_records").insert(payload);
    if (!error) return { error: null };
    lastError = error;
    if (!isSchemaCacheColumnError(error)) {
      return { error };
    }
    console.error(
      "[exercise_records] 스키마 캐시에서 컬럼을 찾지 못해 더 적은 컬럼으로 재시도합니다. " +
        "Supabase에서 `alter table public.exercise_records add column if not exists score integer;` 와 " +
        "`notify pgrst, 'reload schema';` 를 실행해 주세요.",
      error
    );
  }
  return { error: lastError };
}
