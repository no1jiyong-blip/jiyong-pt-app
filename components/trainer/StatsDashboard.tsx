"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";
import type { Member, Session, RegistrationEvent } from "@/lib/types";
import { computeTrainerStatistics, type StatsPeriod } from "@/lib/trainerStatistics";

interface Props {
  members: Member[];
  sessions: Session[];
  registrationEvents: RegistrationEvent[];
}

const PERIOD_OPTIONS: [StatsPeriod, string][] = [
  ["this_month", "이번 달"],
  ["last_3_months", "최근 3개월"],
  ["all", "전체"],
];

export function StatsDashboard({ members, sessions, registrationEvents }: Props) {
  const router = useRouter();
  const [period, setPeriod] = useState<StatsPeriod>("this_month");
  const [showRenewalList, setShowRenewalList] = useState(true);

  const stats = useMemo(
    () => computeTrainerStatistics(sessions, members, registrationEvents, period),
    [sessions, members, registrationEvents, period]
  );

  const goToMember = (memberId: string) => router.push(`/trainer/member/${memberId}`);

  return (
    <div className="px-5 flex flex-col gap-8">
      {/* 기간 세그먼트 */}
      <div className="flex items-center gap-1.5">
        {PERIOD_OPTIONS.map(([key, label]) => {
          const active = period === key;
          return (
            <button
              key={key}
              onClick={() => setPeriod(key)}
              className="tap-haptic rounded-full px-3 py-1.5 font-cond font-bold text-[11px] leading-none transition-colors border"
              style={
                active
                  ? { background: "rgba(211,255,82,0.1)", color: "var(--volt)", borderColor: "var(--volt-glow-2)" }
                  : { background: "transparent", color: "var(--ink-3)", borderColor: "rgba(255,255,255,0.06)" }
              }
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* ── 1순위: 핵심 수업·출결·재등록 KPI 4종 ── */}
      <div className="rounded-2xl overflow-hidden border border-white/[0.06]" style={{ background: "#141414" }}>
        <div className="grid grid-cols-2">
          {[
            { label: "완료 세션 수", value: stats.completedCount, unit: "회", sub: `주 평균 ${stats.avgWeeklySessions}회` },
            {
              label: "출석률",
              value: stats.attendanceRate,
              unit: "%",
              sub: `결석/취소 ${stats.cancelledCount}건${stats.cancelRate !== null ? ` (${stats.cancelRate}%)` : ""}`,
            },
            { label: "재등록률", value: stats.renewalRate, unit: "%", sub: `재등록 ${stats.renewedCount} / 대상 ${stats.renewalTargetCount}명` },
            {
              label: "재등록·만료 챙길 회원",
              value: stats.actionNeededMembers.length,
              unit: "명",
              sub: "잔여 2회 이하 또는 만료 7일 이내",
              accent: true,
            },
          ].map((kpi, i) => (
            <div
              key={kpi.label}
              className="p-5 flex flex-col gap-2"
              style={{
                borderRight: i % 2 === 0 ? "1px solid rgba(255,255,255,0.06)" : undefined,
                borderBottom: i < 2 ? "1px solid rgba(255,255,255,0.06)" : undefined,
              }}
            >
              <p className="text-[10px] font-cond text-ink-3 uppercase tracking-wider leading-none">{kpi.label}</p>
              <p
                className="font-display tabular-nums leading-none"
                style={{ fontSize: 26, color: kpi.accent ? "var(--volt)" : "var(--ink-0)" }}
              >
                {kpi.value === null ? "—" : kpi.value}
                {kpi.value !== null && <span className="text-ink-3 text-sm ml-1">{kpi.unit}</span>}
              </p>
              <p className="text-[10px] font-cond text-ink-4 tabular-nums leading-none">{kpi.sub}</p>
            </div>
          ))}
        </div>
      </div>

      {/* ── 2순위: 재등록·만료 챙길 회원 — 리스트에서 바로 확인하고 탭하면 해당 회원 상세로 이동 ── */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 15 }}>재등록·만료 챙길 회원</h2>
          <button
            onClick={() => setShowRenewalList((v) => !v)}
            className="font-cond font-semibold text-xs text-ink-3 hover:text-ink-0 transition-colors"
          >
            {showRenewalList ? "접기" : "펼치기"}
          </button>
        </div>

        {showRenewalList && (
          <div className="rounded-2xl overflow-hidden border border-white/[0.06] divide-y divide-white/[0.06]" style={{ background: "#141414" }}>
            {stats.actionNeededMembers.length === 0 ? (
              <p className="py-6 text-center text-xs font-cond text-ink-4">지금 챙겨야 할 잔여·만료 임박 회원이 없습니다</p>
            ) : (
              stats.actionNeededMembers.map((m) => (
                <button
                  key={m.memberId}
                  onClick={() => goToMember(m.memberId)}
                  className="tap-haptic w-full flex items-center justify-between gap-3 px-4 py-3 text-left transition-colors active:bg-white/[0.03]"
                >
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="font-cond font-bold text-ink-0 text-sm truncate">{m.memberName}</span>
                    <span className="text-[11px] font-cond text-ink-4 tabular-nums leading-none">선택 기간 {m.periodSessions}회 진행</span>
                  </div>
                  <span className="flex items-center gap-1.5 shrink-0">
                    <span
                      className="px-2 py-1 rounded-md text-xs font-cond font-bold tabular-nums"
                      style={{ background: "rgba(211,255,82,0.12)", color: "var(--volt)" }}
                    >
                      잔여 {m.remainingSessions}회
                    </span>
                    <ChevronRight size={14} className="text-ink-3" />
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </section>

      {/* ── 3순위: 프로그램·트랙 비중(선택 기간 수업 건수 기준) ── */}
      <section className="flex flex-col gap-3">
        <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 15 }}>프로그램·트랙 비중</h2>
        <div className="rounded-2xl overflow-hidden border border-white/[0.06] p-4 flex flex-col gap-3.5" style={{ background: "#141414" }}>
          {stats.trackBreakdown.length === 0 ? (
            <p className="py-2 text-center text-xs font-cond text-ink-4">선택한 기간에 집계된 수업이 없습니다</p>
          ) : (
            stats.trackBreakdown.map((item) => (
              <div key={item.track} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-sm font-cond">
                  <span className="font-bold text-ink-1">{item.label}</span>
                  <span className="text-ink-3 text-xs tabular-nums">{item.count}건 · {item.sharePercent}%</span>
                </div>
                <div className="rounded-full overflow-hidden" style={{ height: 5, background: "rgba(255,255,255,0.06)" }}>
                  <div className="h-full rounded-full" style={{ width: `${item.sharePercent}%`, background: "var(--volt)" }} />
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* ── 4순위: 회원별 수업 및 잔여 회차 — 탭하면 해당 회원 상세로 이동 ── */}
      <section className="flex flex-col gap-3">
        <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 15 }}>회원별 수업 및 잔여 회차</h2>
        <div className="rounded-2xl overflow-hidden border border-white/[0.06] divide-y divide-white/[0.06]" style={{ background: "#141414" }}>
          {stats.memberSummaries.length === 0 ? (
            <p className="py-6 text-center text-xs font-cond text-ink-4">등록된 회원이 없습니다</p>
          ) : (
            stats.memberSummaries.map((m) => (
              <button
                key={m.memberId}
                onClick={() => goToMember(m.memberId)}
                className="tap-haptic w-full flex items-center justify-between gap-3 px-4 py-3 text-left transition-colors active:bg-white/[0.03]"
              >
                <span className="font-cond font-semibold text-ink-0 text-sm truncate">{m.memberName}</span>
                <span className="flex items-center gap-3 text-xs font-cond tabular-nums shrink-0">
                  <span className="text-ink-3">기간 {m.periodSessions}회</span>
                  <span className="font-bold text-ink-1">잔여 {m.remainingSessions}/{m.totalSessions}회</span>
                </span>
              </button>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
