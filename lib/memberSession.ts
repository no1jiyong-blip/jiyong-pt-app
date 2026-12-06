export interface MemberSessionRecord {
  id: string;
  member_id?: string | null;
  date: string; // 'YYYY-MM-DD'
  time?: string | null;
  session_number?: number | null;
  title?: string | null;
  status?: "scheduled" | "planned" | "completed" | string | null;
}

export interface MemberExerciseItem {
  id: string;
  session_id: string;
  exercise_name: string;
  weight?: number | null;
  reps?: number | null;
  sets?: number | null;
  score?: number | null;
}

export function getLocalTodayYmd(baseDate: Date = new Date()): string {
  const y = baseDate.getFullYear();
  const m = String(baseDate.getMonth() + 1).padStart(2, "0");
  const d = String(baseDate.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * 날짜/상태 기준으로 '예정 수업'인지 '완료된 운동 기록'인지 판별
 * - 미래 날짜(date > today)는 미완료 예정으로 간주(DB status가 completed로 잘못 찍힌 미래 건 방어)
 * - 오늘 포함 과거 날짜 중 status === 'completed'면 완료 기록으로 간주
 */
export function isScheduledSessionForMember(
  session: MemberSessionRecord,
  todayYmd: string = getLocalTodayYmd()
): boolean {
  if (!session?.date) return false;
  if (session.date > todayYmd) return true;
  if (session.status === "completed") return false;
  return session.status === "scheduled" || session.status === "planned" || session.date >= todayYmd;
}

/**
 * 오늘(todayYmd) 이후 또는 오늘 날짜의 예정 수업 중 가장 직후 1건 반환
 */
export function getNextUpcomingMemberSession(
  sessions: MemberSessionRecord[],
  todayYmd: string = getLocalTodayYmd()
): MemberSessionRecord | null {
  const candidates = sessions
    .filter((s) => isScheduledSessionForMember(s, todayYmd) && s.date >= todayYmd)
    .sort((a, b) => {
      const dateCmp = a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      return (a.time ?? "99:99").localeCompare(b.time ?? "99:99");
    });

  return candidates[0] ?? null;
}

export function formatKoreanDateWithWeekday(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return ymd;
  const dt = new Date(y, m - 1, d);
  const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
  return `${m}월 ${d}일 (${weekdays[dt.getDay()]})`;
}

export function formatDDayLabel(targetYmd: string, todayYmd: string = getLocalTodayYmd()): string {
  const [ty, tm, td] = targetYmd.split("-").map(Number);
  const [oy, om, od] = todayYmd.split("-").map(Number);
  if (!ty || !tm || !td || !oy || !om || !od) return "";
  const targetUtc = Date.UTC(ty, tm - 1, td);
  const todayUtc = Date.UTC(oy, om - 1, od);
  const diffDays = Math.round((targetUtc - todayUtc) / 86_400_000);
  if (diffDays === 0) return "D-DAY";
  if (diffDays > 0) return `D-${diffDays}`;
  return `D+${Math.abs(diffDays)}`;
}
