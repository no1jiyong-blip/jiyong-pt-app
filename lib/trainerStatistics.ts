import type { Member, Session } from "@/lib/types";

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

export interface DistributionBucketItem {
  key: string;
  label: string;
  count: number;
  percent: number;
}

export interface MemberClassCountItem {
  memberId: string;
  memberName: string;
  sessionCount: number;
  sharePercent: number;
}

export interface TrainerOverviewStats {
  thisWeekActualCount: number;
  overallWeeklyAverage: number;
  thisMonthActualCount: number;
  thisMonthWeeklyAverage: number;
  memberClassCounts: MemberClassCountItem[];
  genderDistribution: DistributionBucketItem[];
  ageDistribution: DistributionBucketItem[];
}

/* 관리자 통계 탭 — 현장 수업 운영 현황(이번 주/이번 달 실제 수업 수·주간 평균)과
   회원 구성(회원별 수업 수·성별·나이 분포)만 다룬다. 숙제/개인 운동 모니터링,
   기간 선택형 필터는 두지 않고 "이번 주"/"이번 달" 고정 기준으로 집계한다 */
export function computeTrainerOverviewStats(
  sessions: Session[],
  members: Member[],
  now: Date = new Date()
): TrainerOverviewStats {
  const completedSessions = sessions.filter((s) => s.status === "completed");

  // 1. 이번 주 실제 수업 수
  const { startYmd: weekStart, endYmd: weekEnd } = getMondayToSundayRange(now);
  const thisWeekActualCount = completedSessions.filter((s) => s.date >= weekStart && s.date <= weekEnd).length;

  // 2. 주간 평균 수업 수(완료 기록의 날짜 범위 기준 주 수로 나눔)
  let overallWeeklyAverage = 0;
  if (completedSessions.length > 0) {
    const sortedDates = [...completedSessions].map((s) => s.date).filter(Boolean).sort();
    const firstDateStr = sortedDates[0];
    const [fy, fm, fd] = firstDateStr.split("-").map(Number);
    const firstMs = new Date(fy, fm - 1, fd).getTime();
    const todayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const elapsedDays = Math.max(1, Math.floor((todayMs - firstMs) / 86_400_000) + 1);
    const totalWeeks = Math.max(1, elapsedDays / 7);
    overallWeeklyAverage = Number((completedSessions.length / totalWeeks).toFixed(1));
  }

  // 3. 이번 달 실제 수업 수 & 4. 이번 달 주간 평균 수업 수
  const monthPrefix = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
  const thisMonthSessions = completedSessions.filter((s) => s.date.startsWith(monthPrefix));
  const thisMonthActualCount = thisMonthSessions.length;
  const dayOfMonth = Math.max(1, now.getDate());
  const elapsedMonthWeeks = Math.max(1, Number((dayOfMonth / 7).toFixed(2)));
  const thisMonthWeeklyAverage =
    thisMonthActualCount > 0 ? Number((thisMonthActualCount / elapsedMonthWeeks).toFixed(1)) : 0;

  // 5. 회원별 수업 수 — 완료 세션 기준, 전체 회원 포함(0회인 회원도 리스트에 보이게)
  const countByMemberId = new Map<string, { name: string; count: number }>();
  members.forEach((m) => countByMemberId.set(m.id, { name: m.name, count: 0 }));
  completedSessions.forEach((s) => {
    const existing = countByMemberId.get(s.member_id);
    if (existing) existing.count += 1;
  });
  const totalCompletedForShare = completedSessions.length;
  const memberClassCounts: MemberClassCountItem[] = [...countByMemberId.entries()]
    .map(([memberId, info]) => ({
      memberId,
      memberName: info.name,
      sessionCount: info.count,
      sharePercent: totalCompletedForShare > 0 ? Math.round((info.count / totalCompletedForShare) * 100) : 0,
    }))
    .sort((a, b) => b.sessionCount - a.sessionCount);

  // 6. 성별 분포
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
    .filter((item) => item.count > 0 || item.key !== "unknown");

  // 7. 나이 분포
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
    .filter((item) => item.count > 0 || item.label !== "미입력");

  return {
    thisWeekActualCount,
    overallWeeklyAverage,
    thisMonthActualCount,
    thisMonthWeeklyAverage,
    memberClassCounts,
    genderDistribution,
    ageDistribution,
  };
}
