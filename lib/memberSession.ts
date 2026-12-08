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
 * 날짜 + 실제 기록(exercise_records) 존재 여부를 함께 봐서 "진짜" 완료 여부를 판정한다.
 * - 미래 날짜는 DB status와 무관하게 절대 완료가 아니다(completed로 잘못 찍힌 미래 건 방어)
 * - 오늘 이전/당일 날짜는 실제 종목 기록이 있거나 status가 completed면 완료로 간주
 *   (출석 처리를 깜빡해 status가 scheduled로 남아있어도 실제 기록이 있으면 완료로 보정 —
 *   트레이너 운동일지 목록에서 완료/예정이 뒤집혀 보이는 문제의 근본 수정)
 */
export function isActuallyCompletedSession(
  session: MemberSessionRecord,
  hasRecords: boolean,
  todayYmd: string = getLocalTodayYmd()
): boolean {
  if (!session?.date) return false;
  if (session.date > todayYmd) return false;
  return hasRecords || session.status === "completed";
}

/** 세션의 date+time을 하나의 로컬 Date로 합친다. time이 없으면 시작 시각을 알 수 없음(null) */
export function parseSessionStartDate(session: { date: string; time?: string | null }): Date | null {
  if (!session?.date) return null;
  const [y, m, d] = session.date.split("-").map(Number);
  if (!y || !m || !d) return null;
  if (!session.time) return null;
  const parts = session.time.split(":").map(Number);
  const hh = parts[0] ?? 0;
  const mm = parts[1] ?? 0;
  const ss = parts[2] ?? 0;
  return new Date(y, m - 1, d, hh, mm, ss, 0);
}

/**
 * 지금(now) 기준으로 "다음 수업" 후보가 될 수 있는 수업인지 날짜+시작 시간까지 반영해 판별한다.
 * - 미래 날짜는 시간 무관 항상 해당
 * - 과거 날짜는 항상 제외
 * - 당일(date === 오늘)은: 시작 시간이 아직 안 지났으면 status가 completed로 잘못 찍혀 있어도
 *   예정으로 본다(날짜만 오늘이라 자동 완료 처리되거나 실수로 완료 처리된 경우까지 방어).
 *   시작 시각이 지났으면(또는 시작 시간 정보가 없으면) completed 여부로만 판정하되, 시작
 *   시각이 지났는데 아직 미완료 상태라도 다음 수업 후보에서는 제외하고 다음 예정 수업으로
 *   넘어간다(캘린더 점 표시 등 날짜 단위 판정에는 영향 없음 — isScheduledSessionForMember는 그대로 유지)
 */
export function isUpcomingAtNow(session: MemberSessionRecord, now: Date = new Date()): boolean {
  if (!session?.date) return false;
  const todayYmd = getLocalTodayYmd(now);
  if (session.date > todayYmd) return true;
  if (session.date < todayYmd) return false;

  const startAt = parseSessionStartDate(session);
  if (startAt && startAt.getTime() > now.getTime()) return true;
  if (session.status === "completed") return false;
  if (!startAt) return true;
  return false;
}

/**
 * 순수하게 날짜+시작 시간만으로 "아직 지나지 않은 미래 시점"인지 판별한다(status 무관).
 * 트레이너가 운동일지를 저장할 때 "이미 수행된 것으로 보고 자동으로 완료 처리할지"를
 * 결정하는 데 쓰인다 — 당일 날짜라도 시작 시간이 아직 안 지났으면 미래로 간주하고,
 * 시간 정보가 아예 없으면 기존처럼(날짜만 오늘/과거) 미래로 보지 않는다
 */
export function isSessionDateTimeInFuture(
  date: string,
  time: string | null | undefined,
  now: Date = new Date()
): boolean {
  const todayYmd = getLocalTodayYmd(now);
  if (date > todayYmd) return true;
  if (date < todayYmd) return false;
  const startAt = parseSessionStartDate({ date, time });
  if (!startAt) return false;
  return startAt.getTime() > now.getTime();
}

/** 지금(now) 기준 가장 가까운 "다음 수업" id — 당일 수업이 아직 시작 전이면 다음 날보다 우선됨 */
export function findNextSessionIdWithTime(
  sessions: MemberSessionRecord[],
  now: Date = new Date()
): string | null {
  const upcoming = sessions
    .filter((s) => isUpcomingAtNow(s, now))
    .sort((a, b) => {
      const dateCmp = a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      const aTime = parseSessionStartDate(a)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const bTime = parseSessionStartDate(b)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      return aTime - bTime;
    });

  return upcoming[0]?.id ?? null;
}

/**
 * 지금(now) 기준 가장 가까운 "다음 수업" 1건을 반환 — 날짜뿐 아니라 당일 수업의 시작 시간까지
 * 반영한다(예: 오늘 14시 수업이면 14시 전까지는 내일 수업보다 오늘 수업이 우선 선택됨)
 */
export function getNextUpcomingMemberSession(
  sessions: MemberSessionRecord[],
  now: Date = new Date()
): MemberSessionRecord | null {
  const id = findNextSessionIdWithTime(sessions, now);
  return id ? sessions.find((s) => s.id === id) ?? null : null;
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
