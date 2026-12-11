import type { Member, Session, RegistrationEvent } from "@/lib/types";
import { getTodayISO, daysUntilISO } from "@/lib/utils";

export type StatsPeriod = "this_month" | "last_3_months" | "all";

const pad = (n: number) => String(n).padStart(2, "0");

/** 기간 선택에 대응하는 시작일 — "전체"는 null(하한 없음) */
export function getStatsPeriodStart(period: StatsPeriod, today: string = getTodayISO()): string | null {
  if (period === "all") return null;
  const d = new Date(`${today}T00:00:00`);
  if (period === "this_month") {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`;
  }
  // 최근 3개월 = 이번 달 포함 최근 3개월의 1일부터
  const start = new Date(d.getFullYear(), d.getMonth() - 2, 1);
  return `${start.getFullYear()}-${pad(start.getMonth() + 1)}-01`;
}

export interface TrackBreakdownItem {
  track: Member["program_track"];
  label: string;
  count: number;
  sharePercent: number;
}

export interface MemberSessionSummaryItem {
  memberId: string;
  memberName: string;
  periodSessions: number;
  remainingSessions: number;
  totalSessions: number;
  needsRenewalAttention: boolean;
}

export interface ComputedTrainerStats {
  attendanceRate: number | null;
  cancelRate: number | null;
  completedCount: number;
  cancelledCount: number;
  decidedCount: number;
  avgWeeklySessions: number;
  renewalTargetCount: number;
  renewedCount: number;
  renewalRate: number | null;
  actionNeededMembers: MemberSessionSummaryItem[];
  trackBreakdown: TrackBreakdownItem[];
  memberSummaries: MemberSessionSummaryItem[];
}

const TRACK_LABEL: Record<Member["program_track"], string> = {
  rehab_senior: "시니어·재활",
  strength: "근력",
};

/* 관리자 통계 탭 — 숙제/개인 운동 모니터링은 배제하고 현장 수업·출결·회차·재등록
   관리에 필요한 지표만 계산한다. 기간(이번 달/최근 3개월/전체) 선택에 따라 모든
   지표가 같은 날짜 기준(inPeriod)으로 일관되게 집계되도록 이 함수 하나에서 처리 */
export function computeTrainerStatistics(
  sessions: Session[],
  members: Member[],
  registrationEvents: RegistrationEvent[],
  period: StatsPeriod,
  today: string = getTodayISO()
): ComputedTrainerStats {
  const periodStart = getStatsPeriodStart(period, today);
  const inPeriod = (dateStr: string) => (!periodStart || dateStr >= periodStart) && dateStr <= today;

  // 지난 날짜의 확정된(완료/결석) 세션만 — 아직 결과를 모르는 '예정'은 제외
  const decidedSessions = sessions.filter((s) => inPeriod(s.date) && s.status !== "scheduled");
  const completedSessions = decidedSessions.filter((s) => s.status === "completed");
  const cancelledSessions = decidedSessions.filter((s) => s.status === "cancelled");
  const decidedCount = decidedSessions.length;
  const completedCount = completedSessions.length;
  const cancelledCount = cancelledSessions.length;
  const attendanceRate = decidedCount > 0 ? Math.round((completedCount / decidedCount) * 100) : null;
  const cancelRate = decidedCount > 0 ? Math.round((cancelledCount / decidedCount) * 100) : null;

  // 기간 주 수(전체 기간 선택 시 가장 이른 확정 세션 날짜를 하한으로 사용) — 주 평균 계산용
  const effectiveStart =
    periodStart ?? decidedSessions.reduce((min, s) => (s.date < min ? s.date : min), decidedSessions[0]?.date ?? today);
  const weeks = Math.max(
    1,
    Math.round((new Date(today).getTime() - new Date(`${effectiveStart}T00:00:00`).getTime()) / (7 * 86400000))
  );
  const avgWeeklySessions = Number((completedCount / weeks).toFixed(1));

  // 재등록률 — 기간 내 "소진(잔여 0) 또는 만료"에 도달한 회원 대비, 기간 내 재등록 이벤트 발생 회원 비율(근사치)
  const regMemberIds = new Set(registrationEvents.filter((r) => inPeriod(r.event_date)).map((r) => r.member_id));
  const duePool = new Set<string>();
  members.forEach((m) => {
    const remaining = m.total_sessions - m.used_sessions;
    const lastCompleted = sessions
      .filter((s) => s.member_id === m.id && s.status === "completed")
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    if (remaining <= 0 && lastCompleted && inPeriod(lastCompleted.date)) duePool.add(m.id);
    if (m.membership_end_date && inPeriod(m.membership_end_date)) duePool.add(m.id);
  });
  const renewedCount = [...duePool].filter((id) => regMemberIds.has(id)).length;
  const renewalRate = duePool.size > 0 ? Math.round((renewedCount / duePool.size) * 100) : null;

  // 회원별 기간 내 진행 횟수(완료 기준) + 잔여/전체 회차
  const periodSessionCountByMember = new Map<string, number>();
  completedSessions.forEach((s) => {
    periodSessionCountByMember.set(s.member_id, (periodSessionCountByMember.get(s.member_id) ?? 0) + 1);
  });

  const memberSummaries: MemberSessionSummaryItem[] = members
    .map((m) => {
      const remaining = Math.max(0, m.total_sessions - m.used_sessions);
      const expSoon = m.membership_end_date ? daysUntilISO(m.membership_end_date) <= 7 : false;
      return {
        memberId: m.id,
        memberName: m.name,
        periodSessions: periodSessionCountByMember.get(m.id) ?? 0,
        remainingSessions: remaining,
        totalSessions: m.total_sessions,
        needsRenewalAttention: remaining <= 2 || expSoon,
      };
    })
    .sort((a, b) => b.periodSessions - a.periodSessions);

  const actionNeededMembers = memberSummaries
    .filter((m) => m.needsRenewalAttention)
    .sort((a, b) => a.remainingSessions - b.remainingSessions);

  // 프로그램·트랙 비중 — 선택 기간 내 확정 세션 건수를 회원의 트랙으로 귀속
  const trackOfMember = new Map(members.map((m) => [m.id, m.program_track] as const));
  const trackCounts = new Map<Member["program_track"], number>();
  decidedSessions.forEach((s) => {
    const track = trackOfMember.get(s.member_id);
    if (!track) return;
    trackCounts.set(track, (trackCounts.get(track) ?? 0) + 1);
  });
  const totalTrackSessions = [...trackCounts.values()].reduce((a, b) => a + b, 0);
  const trackBreakdown: TrackBreakdownItem[] = (["rehab_senior", "strength"] as const)
    .map((track) => {
      const count = trackCounts.get(track) ?? 0;
      return {
        track,
        label: TRACK_LABEL[track],
        count,
        sharePercent: totalTrackSessions > 0 ? Math.round((count / totalTrackSessions) * 100) : 0,
      };
    })
    .filter((t) => t.count > 0);

  return {
    attendanceRate,
    cancelRate,
    completedCount,
    cancelledCount,
    decidedCount,
    avgWeeklySessions,
    renewalTargetCount: duePool.size,
    renewedCount,
    renewalRate,
    actionNeededMembers,
    trackBreakdown,
    memberSummaries,
  };
}
