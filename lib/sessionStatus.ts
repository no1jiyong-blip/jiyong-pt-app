export interface SessionLike {
  id: string;
  date: string; // 'YYYY-MM-DD'
  status?: string | null;
  title?: string | null;
  session_number?: number | null;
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
