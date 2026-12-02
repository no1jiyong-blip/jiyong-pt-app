import type { Session, ExerciseRecord } from "@/lib/types";

export interface GrowthScoreSummaryItem {
  exerciseName: string;
  latestScore: number | null;
  avgScore: number | null;
  latestFeedback: string;
  date: string;
}

/* GROWTH 탭용 — 종목별 0~100점 수행 점수 + 가장 최근 공개 피드백 한 줄을 추출.
   트레이너가 LiveRecordModal에서 입력한 exercise_records.score/feedback만 사용하며,
   비공개 특이사항(description)·케어 내역(sessions.care_note)은 여기서 전혀 참조하지 않음 */
export function buildGrowthScoreSummaries(
  sessions: Session[],
  recordsBySession: Record<string, ExerciseRecord[]>
): GrowthScoreSummaryItem[] {
  const sortedDesc = [...sessions]
    .filter((s) => s.status === "completed")
    .sort((a, b) =>
      a.date === b.date
        ? (b.session_number ?? 0) - (a.session_number ?? 0)
        : b.date.localeCompare(a.date)
    );

  const grouped = new Map<string, { scores: number[]; latestFeedback: string; latestDate: string }>();

  for (const session of sortedDesc) {
    const records = recordsBySession[session.id] ?? [];
    for (const r of records) {
      const name = r.exercise_name.trim();
      if (!name) continue;
      const entry = grouped.get(name) ?? { scores: [], latestFeedback: "", latestDate: session.date };
      if (typeof r.score === "number" && !Number.isNaN(r.score)) {
        entry.scores.push(r.score);
      }
      if (!entry.latestFeedback && r.feedback?.trim()) {
        entry.latestFeedback = r.feedback.trim();
        entry.latestDate = session.date;
      }
      grouped.set(name, entry);
    }
  }

  return Array.from(grouped.entries()).map(([exerciseName, info]) => ({
    exerciseName,
    latestScore: info.scores.length > 0 ? info.scores[0] : null,
    avgScore:
      info.scores.length > 0
        ? Math.round(info.scores.reduce((acc, v) => acc + v, 0) / info.scores.length)
        : null,
    latestFeedback: info.latestFeedback,
    date: info.latestDate,
  }));
}
