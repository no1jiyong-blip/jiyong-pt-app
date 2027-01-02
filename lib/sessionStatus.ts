import { isSessionConsumingQuota } from "@/lib/sessionQuota";

export interface SessionLike {
  id: string;
  date: string; // 'YYYY-MM-DD'
  time?: string | null;
  status?: string | null;
  title?: string | null;
  session_number?: number | null;
}

const byDateTime = (a: SessionLike, b: SessionLike) => {
  if (a.date !== b.date) return a.date.localeCompare(b.date);
  return (a.time ?? "").localeCompare(b.time ?? "");
};

/** 날짜(+같은 날짜면 시간) 순서로 항상 다시 매겨서 회차 번호를 계산한다. 저장된
 * session_number는 신뢰하지 않음 — 데이터가 꼬여 "1회차"가 중복되거나 비어 보이는
 * 문제를 날짜순 기준으로 항상 자연스럽게 이어지도록 보완한다.
 *
 * members.used_sessions는 lib/sessionQuota의 isSessionConsumingQuota와 같은 기준으로
 * "완료(completed) + 결석(cancelled)" 둘 다 소진으로 보고 증가한다(RosterCard 참고).
 * 그래서 회차 번호도 같은 기준으로 매겨야 "다음 수업 PT N회차"가 실제 진행·잔여 회차와
 * 맞는다 — 소진된(완료+결석) 세션을 먼저 날짜순 1..N으로 매기고, 아직 소진되지 않은
 * (scheduled) 세션은 그 뒤를 이어 날짜순으로 N+1, N+2...로 매긴다. 이렇게 하면 "다음
 * 수업"의 번호가 항상 usedCount + 1이 되어 잔여 세션 표시와 정확히 일치한다. */
export function buildSessionNumberMap(sessions: SessionLike[]): Record<string, number> {
  const consumed = [...sessions].filter(isSessionConsumingQuota).sort(byDateTime);
  const pending = [...sessions].filter((s) => !isSessionConsumingQuota(s)).sort(byDateTime);
  const map: Record<string, number> = {};
  consumed.forEach((s, idx) => { map[s.id] = idx + 1; });
  pending.forEach((s, idx) => { map[s.id] = consumed.length + idx + 1; });
  return map;
}
