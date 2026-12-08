export interface AttendanceSessionLike {
  id: string;
  status?: string | null; // 'scheduled' | 'completed' | 'cancelled'
}

/** 출석 완료(completed)와 결석(cancelled) 모두 회차를 소진한 것으로 간주한다 —
 *  아직 진행 전인 'scheduled'만 소진하지 않은 상태로 본다 */
export function isSessionConsumingQuota(session: AttendanceSessionLike): boolean {
  const st = (session.status ?? "").toLowerCase();
  return st === "completed" || st === "cancelled";
}

/** 전체 회차 기준 소진 횟수 및 잔여 횟수 계산 */
export function calculateRemainingSessions(
  totalSessions: number,
  sessions: AttendanceSessionLike[]
): { usedCount: number; remainingCount: number } {
  const safeTotal = Math.max(0, totalSessions || 0);
  const usedCount = sessions.filter(isSessionConsumingQuota).length;
  const remainingCount = Math.max(0, safeTotal - usedCount);
  return { usedCount, remainingCount };
}
