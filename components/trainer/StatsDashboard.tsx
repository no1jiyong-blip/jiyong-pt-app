"use client";

import { useMemo } from "react";
import type { Member, Session, RegistrationEvent } from "@/lib/types";
import { computeTrainerOverviewStats, type DistributionBucketItem } from "@/lib/trainerStatistics";

interface Props {
  members: Member[];
  sessions: Session[];
  registrationEvents: RegistrationEvent[];
}

function DistributionCard({ title, items, barColor }: { title: string; items: DistributionBucketItem[]; barColor: string }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 15 }}>{title}</h2>
      <div className="rounded-2xl overflow-hidden border border-white/[0.06] p-4 flex flex-col gap-3.5" style={{ background: "#141414" }}>
        {items.length === 0 ? (
          <p className="py-2 text-center text-xs font-cond text-ink-4">집계된 회원 데이터가 없습니다</p>
        ) : (
          items.map((item) => (
            <div key={item.key} className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-sm font-cond">
                <span className="font-bold text-ink-1">{item.label}</span>
                <span className="text-ink-3 text-xs tabular-nums">{item.count}명 · {item.percent}%</span>
              </div>
              <div className="rounded-full overflow-hidden" style={{ height: 4, background: "rgba(255,255,255,0.06)" }}>
                <div className="h-full rounded-full" style={{ width: `${item.percent}%`, background: barColor }} />
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

export function StatsDashboard({ members, sessions, registrationEvents }: Props) {
  const stats = useMemo(
    () => computeTrainerOverviewStats(sessions, members, registrationEvents),
    [sessions, members, registrationEvents]
  );

  return (
    <div className="px-5 flex flex-col gap-8">
      {/* ── 1: 이번 주/이번 달 실제 수업 수 — 같은 단위(주/월)의 평균과 나란히 비교 ── */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-white/[0.06] p-5 flex flex-col gap-2" style={{ background: "#141414" }}>
          <p className="text-[10px] font-cond text-ink-3 uppercase tracking-wider leading-none">이번 주 실제 수업 수</p>
          <p className="font-display tabular-nums leading-none" style={{ fontSize: 26, color: "var(--volt)" }}>
            {stats.thisWeekActualCount}<span className="text-ink-3 text-sm ml-1">회</span>
          </p>
          <p className="text-[10px] font-cond text-ink-4 tabular-nums leading-none">주간 평균 {stats.weeklyAverage}회</p>
        </div>

        <div className="rounded-2xl border border-white/[0.06] p-5 flex flex-col gap-2" style={{ background: "#141414" }}>
          <p className="text-[10px] font-cond text-ink-3 uppercase tracking-wider leading-none">이번 달 실제 수업 수</p>
          <p className="font-display tabular-nums leading-none text-ink-0" style={{ fontSize: 26 }}>
            {stats.thisMonthActualCount}<span className="text-ink-3 text-sm ml-1">회</span>
          </p>
          <p className="text-[10px] font-cond text-ink-4 tabular-nums leading-none">월간 평균 {stats.monthlyAverage}회</p>
        </div>
      </div>

      {/* ── 2: 출석률 · 캔슬률(이번 달 확정 세션 기준) · 재등록률(전체 기간 기준) ── */}
      <div className="rounded-2xl overflow-hidden border border-white/[0.06]" style={{ background: "#141414" }}>
        <div className="grid grid-cols-2">
          <div className="p-5 flex flex-col gap-2" style={{ borderRight: "1px solid rgba(255,255,255,0.06)", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
            <p className="text-[10px] font-cond text-ink-3 uppercase tracking-wider leading-none">출석률</p>
            <p className="font-display tabular-nums leading-none text-ink-0" style={{ fontSize: 26 }}>
              {stats.attendanceRate === null ? "—" : stats.attendanceRate}
              {stats.attendanceRate !== null && <span className="text-ink-3 text-sm ml-1">%</span>}
            </p>
            <p className="text-[10px] font-cond text-ink-4 tabular-nums leading-none">
              완료 {stats.completedCountThisMonth} / {stats.decidedCountThisMonth}건(이번 달)
            </p>
          </div>
          <div className="p-5 flex flex-col gap-2" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
            <p className="text-[10px] font-cond text-ink-3 uppercase tracking-wider leading-none">캔슬률</p>
            <p className="font-display tabular-nums leading-none text-ink-0" style={{ fontSize: 26 }}>
              {stats.cancelRate === null ? "—" : stats.cancelRate}
              {stats.cancelRate !== null && <span className="text-ink-3 text-sm ml-1">%</span>}
            </p>
            <p className="text-[10px] font-cond text-ink-4 tabular-nums leading-none">
              결석/취소 {stats.cancelledCountThisMonth} / {stats.decidedCountThisMonth}건(이번 달)
            </p>
          </div>
          <div className="col-span-2 p-5 flex flex-col gap-2">
            <p className="text-[10px] font-cond text-ink-3 uppercase tracking-wider leading-none">재등록률</p>
            <p className="font-display tabular-nums leading-none text-ink-0" style={{ fontSize: 26 }}>
              {stats.renewalRate === null ? "—" : stats.renewalRate}
              {stats.renewalRate !== null && <span className="text-ink-3 text-sm ml-1">%</span>}
            </p>
            <p className="text-[10px] font-cond text-ink-4 tabular-nums leading-none">
              재등록 {stats.renewedCount} / 대상 {stats.renewalTargetCount}명
            </p>
          </div>
        </div>
      </div>

      {/* ── 3: 회원 구성 — 성별·나이·트랙 분포(회원별 수업 수/잔여 회차는 회원 탭에서 확인) ── */}
      <DistributionCard title="성별 분포" items={stats.genderDistribution} barColor="var(--ink-2)" />
      <DistributionCard title="나이 분포" items={stats.ageDistribution} barColor="var(--ink-2)" />
      <DistributionCard title="프로그램·트랙 분포" items={stats.trackDistribution} barColor="var(--ink-2)" />
    </div>
  );
}
