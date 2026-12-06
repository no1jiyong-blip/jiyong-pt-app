export interface SessionLike {
  id: string;
  date: string; // 'YYYY-MM-DD'
  time?: string | null;
  status?: string | null;
  title?: string | null;
  session_number?: number | null;
}

/** 날짜(+같은 날짜면 시간) 순서로 항상 다시 매겨서 회차 번호를 계산한다. 저장된
 * session_number는 신뢰하지 않음 — 데이터가 꼬여 "1회차"가 중복되거나 비어 보이는
 * 문제를 날짜순 기준으로 항상 자연스럽게 이어지도록 보완한다 */
export function buildSessionNumberMap(sessions: SessionLike[]): Record<string, number> {
  const sortedAsc = [...sessions].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return (a.time ?? "").localeCompare(b.time ?? "");
  });
  const map: Record<string, number> = {};
  sortedAsc.forEach((s, idx) => { map[s.id] = idx + 1; });
  return map;
}
