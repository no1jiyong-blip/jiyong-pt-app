/* ════════════════════════════════════════════════════════════
   종목별 이력 검색 — 회원 앱 WORKOUT 탭 + 트레이너 운동일지 공용
   PT 운동 기록(exercise_records)과 개인 운동 기록(personal_logs)을
   한 종목 기준으로 합쳐 날짜별 세트 요약(ExerciseOccurrence[])으로 만든다.
   ════════════════════════════════════════════════════════════ */

import type { Session, ExerciseRecord, PersonalLog } from "@/lib/types";

export interface ExerciseOccurrence {
  date: string;
  source: "pt" | "personal";
  sessionId?: string;
  exerciseName: string;
  weight: number | null;
  reps: number | null;
  sets: number | null;
}

/* 기록이 있는 모든 종목명을 빈도순으로 — 검색창 아래 "최근 수행 종목" 빠른 칩용 */
export function topExerciseNames(
  sessions: Session[],
  recordsBySession: Record<string, ExerciseRecord[]>,
  personalLogs: PersonalLog[],
  limit = 8
): string[] {
  const freq = new Map<string, number>();
  sessions.forEach((s) => {
    (recordsBySession[s.id] ?? []).forEach((r) => {
      if (!r.exercise_name) return;
      freq.set(r.exercise_name, (freq.get(r.exercise_name) ?? 0) + 1);
    });
  });
  personalLogs.forEach((l) => {
    if (!l.exercise_name || !(l.sets ?? 0)) return;
    freq.set(l.exercise_name, (freq.get(l.exercise_name) ?? 0) + 1);
  });
  return [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name]) => name);
}

/* 종목명(부분 일치, 대소문자 무관)으로 모든 회차의 날짜·중량·횟수·세트를 추려 최신순으로 반환 */
export function findExerciseOccurrences(
  query: string,
  sessions: Session[],
  recordsBySession: Record<string, ExerciseRecord[]>,
  personalLogs: PersonalLog[]
): ExerciseOccurrence[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const out: ExerciseOccurrence[] = [];

  sessions.forEach((s) => {
    (recordsBySession[s.id] ?? []).forEach((r) => {
      if (!r.exercise_name.toLowerCase().includes(q)) return;
      out.push({
        date: s.date, source: "pt", sessionId: s.id,
        exerciseName: r.exercise_name, weight: r.weight, reps: r.reps, sets: r.sets,
      });
    });
  });

  personalLogs.forEach((l) => {
    if (!(l.sets ?? 0) || !l.exercise_name.toLowerCase().includes(q)) return;
    out.push({
      date: l.log_date, source: "personal",
      exerciseName: l.exercise_name, weight: l.weight, reps: l.reps, sets: l.sets,
    });
  });

  return out.sort((a, b) => b.date.localeCompare(a.date));
}
