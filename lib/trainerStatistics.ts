import type { Member, Session, RegistrationEvent } from "@/lib/types";
import { getTodayISO } from "@/lib/utils";

const pad2 = (n: number) => String(n).padStart(2, "0");

function formatLocalYmd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** 월요일 시작 ~ 일요일 끝 기준 이번 주 범위('YYYY-MM-DD') 반환 */
function getMondayToSundayRange(now: Date = new Date()): { startYmd: string; endYmd: string } {
  const dayOfWeek = now.getDay(); // 0(일) ~ 6(토)
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMonday);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  return { startYmd: formatLocalYmd(monday), endYmd: formatLocalYmd(sunday) };
}

function resolveMemberAge(birthDate: string | null, currentYear: number): number | null {
  if (!birthDate || birthDate.length < 4) return null;
  const y = Number(birthDate.slice(0, 4));
  if (!y || y < 1920 || y > currentYear) return null;
  return currentYear - y + 1; // 한국 나이 기준
}

function resolveAgeGroupLabel(age: number | null): string {
  if (age == null) return "미입력";
  if (age < 20) return "10대 이하";
  if (age < 30) return "20대";
  if (age < 40) return "30대";
  if (age < 50) return "40대";
  if (age < 60) return "50대";
  return "60대 이상";
}

function resolveGenderLabel(gender: Member["gender"]): { key: string; label: string } {
  if (gender === "male") return { key: "male", label: "남성" };
  if (gender === "female") return { key: "female", label: "여성" };
  return { key: "unknown", label: "미입력" };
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

export interface TrainerOverviewStats {
  thisWeekActualCount: number;
  weeklyAverage: number;
  thisMonthActualCount: number;
  monthlyAverage: number;
  attendanceRate: number | null;
  cancelRate: number | null;
  completedCountThisMonth: number;
  cancelledCountThisMonth: number;
  decidedCountThisMonth: number;
  renewalRate: number | null;
  renewalTargetCount: number;
  renewedCount: number;
  genderDistribution: DistributionBucketItem[];
  ageDistribution: DistributionBucketItem[];
  trackDistribution: DistributionBucketItem[];
}

/* 관리자 통계 탭 — 현장 수업 운영 현황(이번 주/이번 달 실제 수업 수와 그에 대응하는
   주간/월간 평균, 출석률·캔슬률·재등록률)과 회원 구성(성별·나이·트랙 분포)만 다룬다.
   회원별 수업 수·잔여 회차는 회원 탭에서 각 회원 단위로 바로 확인하므로 여기서는
   다루지 않는다. 기간 선택형 필터는 두지 않고 "이번 주"/"이번 달"/"전체" 고정
   기준으로 집계해, 실제 수업 수와 평균의 계산 단위(주 단위 vs 월 단위)가
   서로 어긋나지 않게 한다 */
export function computeTrainerOverviewStats(
  sessions: Session[],
  members: Member[],
  registrationEvents: RegistrationEvent[],
  now: Date = new Date()
): TrainerOverviewStats {
  const today = getTodayISO();
  const completedSessions = sessions.filter((s) => s.status === "completed");

  // 1. 이번 주 실제 수업 수
  const { startYmd: weekStart, endYmd: weekEnd } = getMondayToSundayRange(now);
  const thisWeekActualCount = completedSessions.filter((s) => s.date >= weekStart && s.date <= weekEnd).length;

  // 주간 평균 수업 — 완료 기록 전체 기간을 "주" 단위로 나눈 전체 평균(이번 주 실제 수업 수와 같은 "주" 단위로 비교 가능)
  let weeklyAverage = 0;
  // 월간 평균 수업 — 같은 완료 기록을 "개월" 단위로 나눈 전체 평균(이번 달 실제 수업 수와 같은 "월" 단위로 비교 가능)
  let monthlyAverage = 0;
  if (completedSessions.length > 0) {
    const sortedDates = [...completedSessions].map((s) => s.date).filter(Boolean).sort();
    const firstDateStr = sortedDates[0];
    const [fy, fm, fd] = firstDateStr.split("-").map(Number);
    const firstMs = new Date(fy, fm - 1, fd).getTime();
    const todayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const elapsedDays = Math.max(1, Math.floor((todayMs - firstMs) / 86_400_000) + 1);
    const totalWeeks = Math.max(1, elapsedDays / 7);
    weeklyAverage = Number((completedSessions.length / totalWeeks).toFixed(1));

    const elapsedMonths = Math.max(1, (now.getFullYear() - fy) * 12 + (now.getMonth() - (fm - 1)) + 1);
    monthlyAverage = Number((completedSessions.length / elapsedMonths).toFixed(1));
  }

  // 2. 이번 달 실제 수업 수 + 이번 달 출석률/캔슬률(완료·결석 모두 확정된 세션 기준, 예정은 제외)
  const monthPrefix = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
  const decidedThisMonth = sessions.filter((s) => s.date.startsWith(monthPrefix) && s.status !== "scheduled");
  const completedCountThisMonth = decidedThisMonth.filter((s) => s.status === "completed").length;
  const cancelledCountThisMonth = decidedThisMonth.filter((s) => s.status === "cancelled").length;
  const decidedCountThisMonth = decidedThisMonth.length;
  const thisMonthActualCount = completedCountThisMonth;
  const attendanceRate = decidedCountThisMonth > 0 ? Math.round((completedCountThisMonth / decidedCountThisMonth) * 100) : null;
  const cancelRate = decidedCountThisMonth > 0 ? Math.round((cancelledCountThisMonth / decidedCountThisMonth) * 100) : null;

  // 3. 재등록률 — 잔여 소진(0회 이하) 또는 만료일이 이미 지난 "재등록 대상" 회원 대비,
  //    재등록 이벤트가 한 번이라도 발생한 회원 비율(전체 기간 기준)
  const regMemberIds = new Set(registrationEvents.map((r) => r.member_id));
  const duePool = new Set<string>();
  members.forEach((m) => {
    const remaining = m.total_sessions - m.used_sessions;
    const hasCompletedAny = sessions.some((s) => s.member_id === m.id && s.status === "completed");
    if (remaining <= 0 && hasCompletedAny) duePool.add(m.id);
    if (m.membership_end_date && m.membership_end_date <= today) duePool.add(m.id);
  });
  const renewedCount = [...duePool].filter((id) => regMemberIds.has(id)).length;
  const renewalRate = duePool.size > 0 ? Math.round((renewedCount / duePool.size) * 100) : null;

  // 4. 성별 분포
  const totalMembers = members.length;
  const genderOrder = [
    { key: "male", label: "남성" },
    { key: "female", label: "여성" },
    { key: "unknown", label: "미입력" },
  ];
  const genderCountMap = new Map<string, number>([["male", 0], ["female", 0], ["unknown", 0]]);
  members.forEach((m) => {
    const { key } = resolveGenderLabel(m.gender);
    genderCountMap.set(key, (genderCountMap.get(key) ?? 0) + 1);
  });
  const genderDistribution: DistributionBucketItem[] = genderOrder
    .map((g) => {
      const cnt = genderCountMap.get(g.key) ?? 0;
      return { key: g.key, label: g.label, count: cnt, percent: totalMembers > 0 ? Math.round((cnt / totalMembers) * 100) : 0 };
    })
    .filter((item) => item.count > 0);

  // 5. 나이 분포 — 실제 인원이 있는 구간만 남김(0명 구간은 숨김)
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

  // 6. 프로그램·트랙 분포
  const trackCountMap = new Map<Member["program_track"], number>([["rehab_senior", 0], ["strength", 0]]);
  members.forEach((m) => trackCountMap.set(m.program_track, (trackCountMap.get(m.program_track) ?? 0) + 1));
  const trackDistribution: DistributionBucketItem[] = (["rehab_senior", "strength"] as const)
    .map((track) => {
      const cnt = trackCountMap.get(track) ?? 0;
      return { key: track, label: TRACK_LABEL[track], count: cnt, percent: totalMembers > 0 ? Math.round((cnt / totalMembers) * 100) : 0 };
    })
    .filter((item) => item.count > 0);

  return {
    thisWeekActualCount,
    weeklyAverage,
    thisMonthActualCount,
    monthlyAverage,
    attendanceRate,
    cancelRate,
    completedCountThisMonth,
    cancelledCountThisMonth,
    decidedCountThisMonth,
    renewalRate,
    renewalTargetCount: duePool.size,
    renewedCount,
    genderDistribution,
    ageDistribution,
    trackDistribution,
  };
}
