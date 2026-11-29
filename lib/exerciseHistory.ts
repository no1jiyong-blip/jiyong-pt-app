import type { PersonalLog, Session, ExerciseRecord } from "@/lib/types";

/* ════════════════════════════════════════════════════════════════
   상세 운동 기록 모달의 종목 개인화·자동완성·직전 기록 프리필에 쓰이는
   공용 헬퍼. PT 세션(exercise_records) + 개인 운동(personal_logs) 기록을
   하나의 평탄화된 배열로 합쳐서 다루면 "회원의 전체 기록"을 한 번에
   조회할 수 있다.
   ════════════════════════════════════════════════════════════════ */

export interface SetEntry {
  id: string;
  weight: number; // 0이면 '맨몸'으로 표시
  reps: number;
}

export interface LoggedExerciseDraft {
  id: string;
  name: string;
  sets: SetEntry[];
  intensity?: number;
  condition?: number;
  memo?: string;
}

export interface LastRecordHint {
  weight: number;
  reps: number;
  dateLabel: string; // 예: '11/24'
  source: "pt" | "personal";
}

export interface FlatExerciseLog {
  name: string;
  weight: number;
  reps: number;
  date: string;
  source: "pt" | "personal";
}

let idCounter = 0;
export function genEntryId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now()}-${idCounter}`;
}

// 무게 표기 헬퍼 (0kg -> 맨몸)
export function formatWeightLabel(weight: number): string {
  return weight <= 0 ? "맨몸" : `${weight}kg`;
}

// 종목명 정규화 (공백 정리로 표기 흔들림 방지)
export function normalizeExerciseName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

// 회원의 기존 기록(PT + 개인 운동)에서 가장 최근 동일 종목 기록 찾기
export function findLatestExerciseRecord(
  exerciseName: string,
  allLogs: FlatExerciseLog[]
): LastRecordHint | null {
  const target = normalizeExerciseName(exerciseName).toLowerCase();
  if (!target) return null;

  const matched = allLogs
    .filter((item) => normalizeExerciseName(item.name).toLowerCase() === target)
    .sort((a, b) => b.date.localeCompare(a.date))[0];

  if (!matched) return null;

  const [, m, d] = matched.date.split("-");
  return {
    weight: matched.weight,
    reps: matched.reps,
    dateLabel: m && d ? `${Number(m)}/${Number(d)}` : matched.date,
    source: matched.source ?? "personal",
  };
}

/* 완료된 PT 수업의 exercise_records + personal_logs를 하나의 평탄화된
   종목 기록 배열로 합친다 — "출석"만 기록된 간편 기록 placeholder 행은
   실제 종목이 아니므로 제외한다 */
export function buildExerciseHistory(
  sessions: Session[],
  recordsBySession: Record<string, ExerciseRecord[]>,
  personalLogs: PersonalLog[]
): FlatExerciseLog[] {
  const fromPt: FlatExerciseLog[] = sessions
    .filter((s) => s.status === "completed")
    .flatMap((s) =>
      (recordsBySession[s.id] ?? []).map((r) => ({
        name: r.exercise_name,
        weight: r.weight ?? 0,
        reps: r.reps ?? 0,
        date: s.date,
        source: "pt" as const,
      }))
    );

  const fromPersonal: FlatExerciseLog[] = personalLogs
    .filter((l) => l.exercise_name !== "출석")
    .map((l) => ({
      name: l.exercise_name,
      weight: l.weight ?? 0,
      reps: l.reps ?? 0,
      date: l.log_date,
      source: "personal" as const,
    }));

  return [...fromPt, ...fromPersonal];
}

// 종목별 수행 빈도 집계 — 자주 한 종목을 추천 칩 상단에 올리는 데 사용
export function rankExercisesByFrequency(history: FlatExerciseLog[]): string[] {
  const counts = new Map<string, number>();
  history.forEach((item) => {
    const name = normalizeExerciseName(item.name);
    if (!name) return;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  });
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
}
