export interface SessionLike {
  id: string;
  date: string; // 'YYYY-MM-DD'
  status?: string | null;
  title?: string | null;
  session_number?: number | null;
}

export function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** 미래 날짜이거나 'completed'가 아닌 회차를 예정 프로그램으로 간주 */
export function isUpcomingOrPlannedSession(
  session: SessionLike,
  todayStr: string = getTodayDateString()
): boolean {
  if (session.status === "completed") return false;
  if (session.status === "scheduled" || session.status === "planned") return true;
  return session.date >= todayStr;
}

/** 날짜순 기준 가장 직후의 '다음 수업' ID 반환 */
export function findNextUpcomingSessionId(
  sessions: SessionLike[],
  todayStr: string = getTodayDateString()
): string | null {
  const upcoming = sessions
    .filter((s) => isUpcomingOrPlannedSession(s, todayStr) && s.date >= todayStr)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (upcoming.length > 0) return upcoming[0].id;

  const anyPlanned = sessions
    .filter((s) => isUpcomingOrPlannedSession(s, todayStr))
    .sort((a, b) => a.date.localeCompare(b.date));

  return anyPlanned[0]?.id ?? null;
}

/** session_number가 비어 있는 과거/예정 기록에도 날짜순 회차 번호 보완 */
export function buildSessionNumberMap(sessions: SessionLike[]): Record<string, number> {
  const sortedAsc = [...sessions].sort((a, b) => a.date.localeCompare(b.date));
  const map: Record<string, number> = {};
  sortedAsc.forEach((s, idx) => {
    map[s.id] =
      typeof s.session_number === "number" && !Number.isNaN(s.session_number)
        ? s.session_number
        : idx + 1;
  });
  return map;
}
