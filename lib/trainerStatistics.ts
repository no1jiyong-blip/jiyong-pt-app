import type { Member, Session, RegistrationEvent } from "@/lib/types";
import { getTodayISO, daysUntilISO } from "@/lib/utils";

export type StatsPeriod = "this_month" | "last_3_months" | "all";

const pad2 = (n: number) => String(n).padStart(2, "0");

function formatLocalYmd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** 기간 선택에 대응하는 시작일 — "전체"는 null(하한 없음) */
export function getStatsPeriodStart(period: StatsPeriod, today: string = getTodayISO()): string | null {
  if (period === "all") return null;
  const d = new Date(`${today}T00:00:00`);
  if (period === "this_month") {
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-01`;
  }
  // 최근 3개월 = 이번 달 포함 최근 3개월의 1일부터
  const start = new Date(d.getFullYear(), d.getMonth() - 2, 1);
  return `${start.getFullYear()}-${pad2(start.getMonth() + 1)}-01`;
}

/** 월요일 시작 ~ 일요일 끝 기준 이번 주 범위('YYYY-MM-DD') 반환 */
function getMondayToSundayRange(now: Date = new Date()): { startYmd: string; endYmd: string } {
  const dayOfWeek = now.getDay(); // 0(일) ~ 6(토)
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMonday);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  return { startYmd: formatLocalYmd(monday), endYmd: formatLocalYmd(sunday) };
}

export function resolveMemberAge(birthDate: string | null, currentYear: number): number | null {
  if (!birthDate || birthDate.length < 4) return null;
  const y = Number(birthDate.slice(0, 4));
  if (!y || y < 1920 || y > currentYear) return null;
  return currentYear - y + 1; // 한국 나이 기준
}

export function resolveAgeGroupLabel(age: number | null): string {
  if (age == null) return "미입력";
  if (age < 20) return "10대 이하";
  if (age < 30) return "20대";
  if (age < 40) return "30대";
  if (age < 50) return "40대";
  if (age < 60) return "50대";
  return "60대 이상";
}

function resolveGenderKey(gender: Member["gender"]): "male" | "female" | "unknown" {
  if (gender === "male") return "male";
  if (gender === "female") return "female";
  return "unknown";
}

const TRACK_LABEL: Record<Member["program_track"], string> = {
  rehab_senior: "시니어·재활",
  strength: "근력",
};

export interface DistributionBucketItem {
  key: string;
  label: string;
  count: number;
  percent: number;
}

export interface TrackProgressItem extends DistributionBucketItem {
  avgScore: number | null;
}

export interface WeekdayHighlight {
  label: string;
  count: number;
}

export interface MonthOverMonthStats {
  thisMonthCount: number;
  lastMonthCount: number;
  sessionDiff: number;
  thisMonthAttendanceRate: number | null;
  lastMonthAttendanceRate: number | null;
  attendanceDiff: number | null;
  hasLastMonthData: boolean;
}

export interface TrainerOverviewStats {
  // "지금" 스냅샷 — 선택된 기간 필터와 무관하게 항상 현재 주/월 기준
  thisWeekActualCount: number;
  thisWeekScheduledRemaining: number;
  thisMonthActualCount: number;
  thisMonthScheduledRemaining: number;
  // "이번 달 vs 바로 지난 달" 고정 비교 — 기간 필터와 무관
  monthOverMonth: MonthOverMonthStats;
  // 아래부터는 선택된 기간(이번 달/최근 3개월/전체) 기준 — weeklyAverage/monthlyAverage도
  // "이번 주/이번 달 실제 수업 수"와 비교할 기준 페이스로, 선택된 기간 내 평균을 반영한다
  weeklyAverage: number;
  monthlyAverage: number;
  attendanceRate: number | null;
  cancelRate: number | null;
  completedCountPeriod: number;
  cancelledCountPeriod: number;
  decidedCountPeriod: number;
  renewalRate: number | null;
  renewalTargetCount: number;
  renewedCount: number;
  timeOfDayDistribution: DistributionBucketItem[];
  unrecordedTimeCount: number;
  weekdayDistribution: DistributionBucketItem[];
  busiestWeekday: WeekdayHighlight | null;
  calmestWeekday: WeekdayHighlight | null;
  hasCancelData: boolean;
  cancelTimeOfDayDistribution: DistributionBucketItem[];
  cancelUnrecordedTimeCount: number;
  cancelWeekdayDistribution: DistributionBucketItem[];
  topCancelTime: WeekdayHighlight | null;
  topCancelWeekday: WeekdayHighlight | null;
  trackProgress: TrackProgressItem[];
  // 항상 현재 스냅샷(기간 필터 영향 없음)
  imminentCount: number;
  genderDistribution: DistributionBucketItem[];
  ageDistribution: DistributionBucketItem[];
}

function timeBucketOf(time: string | null | undefined): string | null {
  if (!time) return null;
  const hour = Number(time.slice(0, 2));
  if (Number.isNaN(hour)) return null;
  if (hour < 12) return "오전";
  if (hour < 18) return "오후";
  return "저녁";
}

const WEEKDAY_LABELS = ["일", "월", "화", "수", "목", "금", "토"];
const WEEKDAY_ORDER = ["월", "화", "수", "목", "금", "토", "일"];

function weekdayLabelOf(dateYmd: string): string {
  const [y, m, d] = dateYmd.split("-").map(Number);
  return WEEKDAY_LABELS[new Date(y, m - 1, d).getDay()];
}

/** 월~일 순서로 라벨별 건수 맵을 받아 가장 큰/가장 작은 항목을 뽑는다(동률이면 월~일 순 중 먼저 나오는 쪽) */
function pickWeekdayExtremes(countMap: Map<string, number>): { busiest: WeekdayHighlight | null; calmest: WeekdayHighlight | null } {
  const entries = WEEKDAY_ORDER.map((label) => ({ label, count: countMap.get(label) ?? 0 }));
  if (entries.every((e) => e.count === 0)) return { busiest: null, calmest: null };
  const busiest = entries.reduce((a, b) => (b.count > a.count ? b : a));
  const calmest = entries.reduce((a, b) => (b.count < a.count ? b : a));
  return { busiest, calmest };
}

/* 관리자 통계 탭 — 현장 수업 운영 현황과 회원 구성만 다룬다(숙제/자율 운동 모니터링은
   배제). "이번 주/이번 달 실제+예정 수업 수"는 항상 현재 기준 스냅샷이지만, 그와
   비교하는 주간/월간 평균을 포함해 출석률·캔슬률·재등록률·시간대/요일 패턴·트랙별
   진행·평균 점수는 모두 선택된 기간(이번 달/최근 3개월/전체) 필터와 같은 모수
   (decidedInPeriod = 그 기간 내 완료+결석 세션)를 공유해 일관되게 계산된다. 성별·나이
   분포와 재등록·만료 임박 회원 수만 "현재 회원 구성/현재 상태" 스냅샷이라 기간
   필터의 영향을 받지 않는다 */
export function computeTrainerOverviewStats(
  sessions: Session[],
  members: Member[],
  registrationEvents: RegistrationEvent[],
  exerciseScores: { session_id: string; score: number | null }[],
  period: StatsPeriod,
  now: Date = new Date()
): TrainerOverviewStats {
  const today = getTodayISO();
  const periodStart = getStatsPeriodStart(period, today);
  const inPeriod = (dateStr: string) => (!periodStart || dateStr >= periodStart) && dateStr <= today;

  const completedSessions = sessions.filter((s) => s.status === "completed");

  // 이번 주 실제(완료) + 남은 예정 수업
  const { startYmd: weekStart, endYmd: weekEnd } = getMondayToSundayRange(now);
  const thisWeekActualCount = completedSessions.filter((s) => s.date >= weekStart && s.date <= weekEnd).length;
  const thisWeekScheduledRemaining = sessions.filter(
    (s) => s.status === "scheduled" && s.date >= today && s.date <= weekEnd
  ).length;

  // 이번 달 실제(완료) + 남은 예정 수업
  const monthPrefixNow = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
  const thisMonthActualCount = completedSessions.filter((s) => s.date.startsWith(monthPrefixNow)).length;
  const thisMonthScheduledRemaining = sessions.filter(
    (s) => s.status === "scheduled" && s.date.startsWith(monthPrefixNow) && s.date >= today
  ).length;

  // 전월 대비 증감 — 기간 필터와 무관하게 항상 "이번 달 vs 바로 지난 달"을 고정 비교
  const thisMonthDecidedFixed = sessions.filter((s) => s.date.startsWith(monthPrefixNow) && s.status !== "scheduled");
  const thisMonthAttendanceRate =
    thisMonthDecidedFixed.length > 0
      ? Math.round((thisMonthDecidedFixed.filter((s) => s.status === "completed").length / thisMonthDecidedFixed.length) * 100)
      : null;

  const lastMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const monthPrefixLast = `${lastMonthDate.getFullYear()}-${pad2(lastMonthDate.getMonth() + 1)}`;
  const lastMonthSessions = sessions.filter((s) => s.date.startsWith(monthPrefixLast));
  const lastMonthCount = lastMonthSessions.filter((s) => s.status === "completed").length;
  const lastMonthDecided = lastMonthSessions.filter((s) => s.status !== "scheduled");
  const lastMonthAttendanceRate =
    lastMonthDecided.length > 0
      ? Math.round((lastMonthDecided.filter((s) => s.status === "completed").length / lastMonthDecided.length) * 100)
      : null;

  const monthOverMonth: MonthOverMonthStats = {
    thisMonthCount: thisMonthActualCount,
    lastMonthCount,
    sessionDiff: thisMonthActualCount - lastMonthCount,
    thisMonthAttendanceRate,
    lastMonthAttendanceRate,
    attendanceDiff:
      thisMonthAttendanceRate !== null && lastMonthAttendanceRate !== null
        ? thisMonthAttendanceRate - lastMonthAttendanceRate
        : null,
    hasLastMonthData: lastMonthSessions.length > 0,
  };

  // 선택된 기간 기준 출석률/캔슬률(완료·결석 모두 확정된 세션 기준, 예정은 제외)
  const decidedInPeriod = sessions.filter((s) => inPeriod(s.date) && s.status !== "scheduled");

  // 주간/월간 평균 — "이번 주/이번 달 실제 수업 수"와 비교할 기준값. 선택된 기간(이번 달/최근
  // 3개월/전체) 내 완료 세션을 그 기간 길이로 나눈 평균이라, 다른 기간별 통계(시간대/요일/
  // 트랙 비중)와 같은 모수·같은 기간 필터를 공유한다("전체" 선택 시에는 가장 이른 완료
  // 세션 날짜를 하한으로 사용해 지금까지의 전체 평균 페이스를 보여줌)
  const completedInPeriodForAvg = completedSessions.filter((s) => inPeriod(s.date));
  let weeklyAverage = 0;
  let monthlyAverage = 0;
  if (completedInPeriodForAvg.length > 0) {
    const effectiveStartStr = periodStart ?? [...completedInPeriodForAvg].map((s) => s.date).sort()[0];
    const [sy, sm, sd] = effectiveStartStr.split("-").map(Number);
    const startMs = new Date(sy, sm - 1, sd).getTime();
    const todayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const elapsedDays = Math.max(1, Math.floor((todayMs - startMs) / 86_400_000) + 1);
    const totalWeeks = Math.max(1, elapsedDays / 7);
    weeklyAverage = Number((completedInPeriodForAvg.length / totalWeeks).toFixed(1));

    const elapsedMonths = Math.max(1, (now.getFullYear() - sy) * 12 + (now.getMonth() - (sm - 1)) + 1);
    monthlyAverage = Number((completedInPeriodForAvg.length / elapsedMonths).toFixed(1));
  }
  const completedInPeriod = decidedInPeriod.filter((s) => s.status === "completed");
  const cancelledInPeriod = decidedInPeriod.filter((s) => s.status === "cancelled");
  const decidedCountPeriod = decidedInPeriod.length;
  const attendanceRate = decidedCountPeriod > 0 ? Math.round((completedInPeriod.length / decidedCountPeriod) * 100) : null;
  const cancelRate = decidedCountPeriod > 0 ? Math.round((cancelledInPeriod.length / decidedCountPeriod) * 100) : null;

  // 재등록률 — 선택된 기간 내 "소진(잔여 0) 또는 만료"에 도달한 회원 대비,
  // 같은 기간 내 재등록 이벤트가 발생한 회원 비율(근사치)
  const regMemberIdsInPeriod = new Set(registrationEvents.filter((r) => inPeriod(r.event_date)).map((r) => r.member_id));
  const duePool = new Set<string>();
  members.forEach((m) => {
    const remaining = m.total_sessions - m.used_sessions;
    const lastCompleted = sessions
      .filter((s) => s.member_id === m.id && s.status === "completed")
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    if (remaining <= 0 && lastCompleted && inPeriod(lastCompleted.date)) duePool.add(m.id);
    if (m.membership_end_date && inPeriod(m.membership_end_date)) duePool.add(m.id);
  });
  const renewedCount = [...duePool].filter((id) => regMemberIdsInPeriod.has(id)).length;
  const renewalRate = duePool.size > 0 ? Math.round((renewedCount / duePool.size) * 100) : null;

  // 재등록·만료 임박 회원 — "지금" 기준 스냅샷(잔여 2회 이하 또는 만료 7일 이내)
  const imminentCount = members.filter((m) => {
    const remaining = m.total_sessions - m.used_sessions;
    const expSoon = m.membership_end_date ? daysUntilISO(m.membership_end_date) <= 7 : false;
    return remaining <= 2 || expSoon;
  }).length;

  // 성별 분포(현재 회원 구성)
  const totalMembers = members.length;
  const genderOrder = [
    { key: "male", label: "남성" },
    { key: "female", label: "여성" },
    { key: "unknown", label: "미입력" },
  ];
  const genderCountMap = new Map<string, number>([["male", 0], ["female", 0], ["unknown", 0]]);
  members.forEach((m) => {
    const key = resolveGenderKey(m.gender);
    genderCountMap.set(key, (genderCountMap.get(key) ?? 0) + 1);
  });
  const genderDistribution: DistributionBucketItem[] = genderOrder
    .map((g) => {
      const cnt = genderCountMap.get(g.key) ?? 0;
      return { key: g.key, label: g.label, count: cnt, percent: totalMembers > 0 ? Math.round((cnt / totalMembers) * 100) : 0 };
    })
    .filter((item) => item.count > 0);

  // 나이 분포(현재 회원 구성) — 실제 인원이 있는 구간만
  const ageBucketsOrder = ["10대 이하", "20대", "30대", "40대", "50대", "60대 이상", "미입력"];
  const currentYear = now.getFullYear();
  const ageCountMap = new Map<string, number>();
  members.forEach((m) => {
    const label = resolveAgeGroupLabel(resolveMemberAge(m.birth_date, currentYear));
    ageCountMap.set(label, (ageCountMap.get(label) ?? 0) + 1);
  });
  const ageDistribution: DistributionBucketItem[] = ageBucketsOrder
    .map((label) => {
      const cnt = ageCountMap.get(label) ?? 0;
      return { key: label, label, count: cnt, percent: totalMembers > 0 ? Math.round((cnt / totalMembers) * 100) : 0 };
    })
    .filter((item) => item.count > 0);

  // 주력 시간대 비중 — 시간대/요일/트랙 비중 모두 같은 모수(선택 기간 내 "결정된"
  // 완료+결석 세션)를 공유해 서로 비교 가능하게 한다(예정 건은 아직 실제로 일어나지
  // 않았으므로 제외). 시간이 입력 안 된 건은 오전/오후/저녁 비중 계산에서 제외하고
  // 별도 건수로만 안내해, "미기록"이 차트에서 과하게 큰 비중을 차지하지 않게 한다
  const timeBucketOrder = ["오전", "오후", "저녁"];
  const timeTaggedInPeriod = decidedInPeriod.filter((s) => !!s.time);
  const unrecordedTimeCount = decidedInPeriod.length - timeTaggedInPeriod.length;
  const timeCountMap = new Map<string, number>();
  timeTaggedInPeriod.forEach((s) => {
    const label = timeBucketOf(s.time)!;
    timeCountMap.set(label, (timeCountMap.get(label) ?? 0) + 1);
  });
  const totalTimeTagged = timeTaggedInPeriod.length;
  const timeOfDayDistribution: DistributionBucketItem[] = timeBucketOrder
    .map((label) => {
      const cnt = timeCountMap.get(label) ?? 0;
      return { key: label, label, count: cnt, percent: totalTimeTagged > 0 ? Math.round((cnt / totalTimeTagged) * 100) : 0 };
    })
    .filter((item) => item.count > 0);

  // 요일별 수업 집중도 — 역시 decidedInPeriod 기준. 비는 요일을 그대로 보여주는 게
  // 핵심이라 0건인 요일도 숨기지 않는다(다른 분포와 달리 필터링하지 않음)
  const sessionWeekdayCountMap = new Map<string, number>();
  decidedInPeriod.forEach((s) => {
    const label = weekdayLabelOf(s.date);
    sessionWeekdayCountMap.set(label, (sessionWeekdayCountMap.get(label) ?? 0) + 1);
  });
  const weekdayDistribution: DistributionBucketItem[] = WEEKDAY_ORDER.map((label) => {
    const cnt = sessionWeekdayCountMap.get(label) ?? 0;
    return { key: label, label, count: cnt, percent: decidedCountPeriod > 0 ? Math.round((cnt / decidedCountPeriod) * 100) : 0 };
  });
  const { busiest: busiestWeekday, calmest: calmestWeekday } = pickWeekdayExtremes(sessionWeekdayCountMap);

  // 캔슬/결석 발생 시간대·요일 — 선택된 기간 내 결석·취소 건 기준(결석 건수 대비 비중).
  // 시간대 쪽은 마찬가지로 시간 미기록 건을 제외하고 계산
  const totalCancelled = cancelledInPeriod.length;
  const hasCancelData = totalCancelled > 0;

  const cancelTimeTagged = cancelledInPeriod.filter((s) => !!s.time);
  const cancelUnrecordedTimeCount = totalCancelled - cancelTimeTagged.length;
  const cancelTimeCountMap = new Map<string, number>();
  cancelTimeTagged.forEach((s) => {
    const label = timeBucketOf(s.time)!;
    cancelTimeCountMap.set(label, (cancelTimeCountMap.get(label) ?? 0) + 1);
  });
  const totalCancelTimeTagged = cancelTimeTagged.length;
  const cancelTimeOfDayDistribution: DistributionBucketItem[] = timeBucketOrder
    .map((label) => {
      const cnt = cancelTimeCountMap.get(label) ?? 0;
      return { key: label, label, count: cnt, percent: totalCancelTimeTagged > 0 ? Math.round((cnt / totalCancelTimeTagged) * 100) : 0 };
    })
    .filter((item) => item.count > 0);
  const topCancelTime = cancelTimeOfDayDistribution.length > 0
    ? cancelTimeOfDayDistribution.reduce((a, b) => (b.count > a.count ? b : a))
    : null;

  const weekdayCountMap = new Map<string, number>();
  cancelledInPeriod.forEach((s) => {
    const label = weekdayLabelOf(s.date);
    weekdayCountMap.set(label, (weekdayCountMap.get(label) ?? 0) + 1);
  });
  const cancelWeekdayDistribution: DistributionBucketItem[] = WEEKDAY_ORDER
    .map((label) => {
      const cnt = weekdayCountMap.get(label) ?? 0;
      return { key: label, label, count: cnt, percent: totalCancelled > 0 ? Math.round((cnt / totalCancelled) * 100) : 0 };
    })
    .filter((item) => item.count > 0);
  const { busiest: topCancelWeekday } = pickWeekdayExtremes(weekdayCountMap);

  // 트랙/프로그램별 진행 건수(선택 기간 내 확정 세션 기준) + 평균 운동 점수(같은 기간 내 완료 세션의 기록 점수)
  const sessionById = new Map(sessions.map((s) => [s.id, s] as const));
  const trackOfMember = new Map(members.map((m) => [m.id, m.program_track] as const));
  const trackSessionCounts = new Map<Member["program_track"], number>([["rehab_senior", 0], ["strength", 0]]);
  decidedInPeriod.forEach((s) => {
    const track = trackOfMember.get(s.member_id);
    if (!track) return;
    trackSessionCounts.set(track, (trackSessionCounts.get(track) ?? 0) + 1);
  });
  const totalTrackSessions = [...trackSessionCounts.values()].reduce((a, b) => a + b, 0);

  const completedSessionIdsInPeriod = new Set(completedInPeriod.map((s) => s.id));
  const trackScoreSums = new Map<Member["program_track"], { sum: number; count: number }>([
    ["rehab_senior", { sum: 0, count: 0 }],
    ["strength", { sum: 0, count: 0 }],
  ]);
  exerciseScores.forEach((r) => {
    if (r.score == null) return;
    if (!completedSessionIdsInPeriod.has(r.session_id)) return;
    const session = sessionById.get(r.session_id);
    if (!session) return;
    const track = trackOfMember.get(session.member_id);
    if (!track) return;
    const bucket = trackScoreSums.get(track)!;
    bucket.sum += r.score;
    bucket.count += 1;
  });

  const trackProgress: TrackProgressItem[] = (["rehab_senior", "strength"] as const)
    .map((track) => {
      const count = trackSessionCounts.get(track) ?? 0;
      const scoreBucket = trackScoreSums.get(track)!;
      return {
        key: track,
        label: TRACK_LABEL[track],
        count,
        percent: totalTrackSessions > 0 ? Math.round((count / totalTrackSessions) * 100) : 0,
        avgScore: scoreBucket.count > 0 ? Number((scoreBucket.sum / scoreBucket.count).toFixed(1)) : null,
      };
    })
    .filter((item) => item.count > 0);

  return {
    thisWeekActualCount,
    thisWeekScheduledRemaining,
    weeklyAverage,
    thisMonthActualCount,
    thisMonthScheduledRemaining,
    monthlyAverage,
    monthOverMonth,
    attendanceRate,
    cancelRate,
    completedCountPeriod: completedInPeriod.length,
    cancelledCountPeriod: cancelledInPeriod.length,
    decidedCountPeriod,
    renewalRate,
    renewalTargetCount: duePool.size,
    renewedCount,
    timeOfDayDistribution,
    unrecordedTimeCount,
    weekdayDistribution,
    busiestWeekday,
    calmestWeekday,
    hasCancelData,
    cancelTimeOfDayDistribution,
    cancelUnrecordedTimeCount,
    cancelWeekdayDistribution,
    topCancelTime,
    topCancelWeekday,
    trackProgress,
    imminentCount,
    genderDistribution,
    ageDistribution,
  };
}
