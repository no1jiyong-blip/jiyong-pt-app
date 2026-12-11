"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import type { Member, Session } from "@/lib/types";
import { computeTrainerOverviewStats } from "@/lib/trainerStatistics";

interface Props {
  members: Member[];
  sessions: Session[];
}

export function StatsDashboard({ members, sessions }: Props) {
  const router = useRouter();

  const stats = useMemo(() => computeTrainerOverviewStats(sessions, members), [sessions, members]);

  const goToMember = (memberId: string) => router.push(`/trainer/member/${memberId}`);

  return (
    <div className="px-5 flex flex-col gap-8">
      {/* ── 1~4: 이번 주/이번 달 실제 수업 수 + 주간 평균 ── */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-white/[0.06] p-5 flex flex-col gap-2" style={{ background: "#141414" }}>
          <p className="text-[10px] font-cond text-ink-3 uppercase tracking-wider leading-none">이번 주 실제 수업 수</p>
          <p className="font-display tabular-nums leading-none" style={{ fontSize: 26, color: "var(--volt)" }}>
            {stats.thisWeekActualCount}<span className="text-ink-3 text-sm ml-1">회</span>
          </p>
          <p className="text-[10px] font-cond text-ink-4 tabular-nums leading-none">주간 평균 {stats.overallWeeklyAverage}회</p>
        </div>

        <div className="rounded-2xl border border-white/[0.06] p-5 flex flex-col gap-2" style={{ background: "#141414" }}>
          <p className="text-[10px] font-cond text-ink-3 uppercase tracking-wider leading-none">이번 달 실제 수업 수</p>
          <p className="font-display tabular-nums leading-none text-ink-0" style={{ fontSize: 26 }}>
            {stats.thisMonthActualCount}<span className="text-ink-3 text-sm ml-1">회</span>
          </p>
          <p className="text-[10px] font-cond text-ink-4 tabular-nums leading-none">이번 달 주간 평균 {stats.thisMonthWeeklyAverage}회</p>
        </div>
      </div>

      {/* ── 5: 회원별 수업 수 — 탭하면 해당 회원 상세로 이동 ── */}
      <section className="flex flex-col gap-3">
        <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 15 }}>회원별 수업 수</h2>
        <div className="rounded-2xl overflow-hidden border border-white/[0.06] divide-y divide-white/[0.06]" style={{ background: "#141414" }}>
          {stats.memberClassCounts.length === 0 ? (
            <p className="py-6 text-center text-xs font-cond text-ink-4">집계된 회원 수업 기록이 없습니다</p>
          ) : (
            stats.memberClassCounts.map((item) => (
              <button
                key={item.memberId}
                onClick={() => goToMember(item.memberId)}
                className="tap-haptic w-full flex items-center justify-between gap-3 px-4 py-3 text-left transition-colors active:bg-white/[0.03]"
              >
                <span className="font-cond font-semibold text-ink-0 text-sm truncate">{item.memberName}</span>
                <span className="font-cond font-bold tabular-nums text-ink-1 text-sm">
                  {item.sessionCount}회
                  <span className="ml-1.5 text-xs font-normal text-ink-4">({item.sharePercent}%)</span>
                </span>
              </button>
            ))
          )}
        </div>
      </section>

      {/* ── 6: 성별 분포 ── */}
      <section className="flex flex-col gap-3">
        <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 15 }}>성별 분포</h2>
        <div className="rounded-2xl overflow-hidden border border-white/[0.06] p-4 flex flex-col gap-3.5" style={{ background: "#141414" }}>
          {stats.genderDistribution.map((g) => (
            <div key={g.key} className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-sm font-cond">
                <span className="font-bold text-ink-1">{g.label}</span>
                <span className="text-ink-3 text-xs tabular-nums">{g.count}명 · {g.percent}%</span>
              </div>
              <div className="rounded-full overflow-hidden" style={{ height: 5, background: "rgba(255,255,255,0.06)" }}>
                <div className="h-full rounded-full" style={{ width: `${g.percent}%`, background: "var(--volt)" }} />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── 7: 나이 분포 ── */}
      <section className="flex flex-col gap-3">
        <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 15 }}>나이 분포</h2>
        <div className="rounded-2xl overflow-hidden border border-white/[0.06] p-4 flex flex-col gap-3.5" style={{ background: "#141414" }}>
          {stats.ageDistribution.map((a) => (
            <div key={a.key} className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-sm font-cond">
                <span className="font-bold text-ink-1">{a.label}</span>
                <span className="text-ink-3 text-xs tabular-nums">{a.count}명 · {a.percent}%</span>
              </div>
              <div className="rounded-full overflow-hidden" style={{ height: 5, background: "rgba(255,255,255,0.06)" }}>
                <div className="h-full rounded-full" style={{ width: `${a.percent}%`, background: "var(--ink-2)" }} />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
