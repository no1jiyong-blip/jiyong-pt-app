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
 * 문제를 날짜순 기준으로 항상 자연스럽게 이어지도록 보완한다.
 * cancelled(결석·취소) 세션은 번호에서 제외한다 — members.used_sessions는 출석
 * 완료 처리 시에만 증가하므로, 결석 건까지 번호 칸을 차지하면 "다음 수업 PT N회차"가
 * "진행한 회차 + 1"과 어긋나게 된다("PT 25회차"인데 실제 진행·잔여 회차와 안 맞는 문제). */
export function buildSessionNumberMap(sessions: SessionLike[]): Record<string, number> {
  const sortedAsc = [...sessions]
    .filter((s) => s.status !== "cancelled")
    .sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return (a.time ?? "").localeCompare(b.time ?? "");
    });
  const map: Record<string, number> = {};
  sortedAsc.forEach((s, idx) => { map[s.id] = idx + 1; });
  return map;
}
