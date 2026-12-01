"use client";

import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import type { Member, Session, Homework, PersonalLog, RegistrationEvent } from "@/lib/types";
import { getTodayISO, daysUntilISO } from "@/lib/utils";

type Period = "month" | "quarter" | "all";

interface Props {
  members: Member[];
  sessions: Session[];
  homework: Homework[];
  personalLogs: PersonalLog[];
  registrationEvents: RegistrationEvent[];
  onViewImminentMembers: () => void;
}

const pad = (n: number) => String(n).padStart(2, "0");

/* 기간 선택에 대응하는 시작일 — "전체"는 null(하한 없음) */
function getPeriodStart(period: Period, today: string): string | null {
  if (period === "all") return null;
  const d = new Date(`${today}T00:00:00`);
  if (period === "month") {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`;
  }
  // 최근 3개월 = 이번 달 포함 최근 3개월의 1일부터
  const start = new Date(d.getFullYear(), d.getMonth() - 2, 1);
  return `${start.getFullYear()}-${pad(start.getMonth() + 1)}-01`;
}

export function StatsDashboard({
  members, sessions, homework, personalLogs, registrationEvents, onViewImminentMembers,
}: Props) {
  const [period, setPeriod] = useState<Period>("month");
  const today = getTodayISO();
  const periodStart = getPeriodStart(period, today);
  const inPeriod = (dateStr: string) => (!periodStart || dateStr >= periodStart) && dateStr <= today;

  const stats = useMemo(() => {
    // 지난 날짜의 확정된(완료/결석) 세션만 — 아직 결과를 모르는 '예정'은 제외
    const decidedSessions = sessions.filter((s) => inPeriod(s.date) && s.status !== "scheduled");
    const completed = decidedSessions.filter((s) => s.status === "completed");
    const cancelled = decidedSessions.filter((s) => s.status === "cancelled");
    const attendanceRate = decidedSessions.length > 0 ? Math.round((completed.length / decidedSessions.length) * 100) : null;
    const cancelRate = decidedSessions.length > 0 ? Math.round((cancelled.length / decidedSessions.length) * 100) : null;
    const completedCount = completed.length;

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
    const renewalRate = duePool.size > 0
      ? Math.round(([...duePool].filter((id) => regMemberIds.has(id)).length / duePool.size) * 100)
      : null;

    // 기간 주 수 (전체 기간 선택 시 가장 이른 세션 날짜를 하한으로 사용)
    const effectiveStart = periodStart
      ?? decidedSessions.reduce((min, s) => (s.date < min ? s.date : min), decidedSessions[0]?.date ?? today);
    const weeks = Math.max(1, Math.round((new Date(today).getTime() - new Date(`${effectiveStart}T00:00:00`).getTime()) / (7 * 86400000)));

    // 트랙별 비교
    const tracks = (["rehab_senior", "strength"] as const).map((track) => {
      const trackMembers = members.filter((m) => m.program_track === track);
      const trackIds = new Set(trackMembers.map((m) => m.id));
      const trackDecided = decidedSessions.filter((s) => trackIds.has(s.member_id));
      const trackCompleted = trackDecided.filter((s) => s.status === "completed").length;
      const attendance = trackDecided.length > 0 ? Math.round((trackCompleted / trackDecided.length) * 100) : null;
      const trackHomework = homework.filter((h) => trackIds.has(h.member_id) && inPeriod(h.week_start));
      const hwDone = trackHomework.filter((h) => h.is_completed).length;
      const hwRate = trackHomework.length > 0 ? Math.round((hwDone / trackHomework.length) * 100) : null;
      return { track, count: trackMembers.length, attendance, hwRate };
    });

    // 주 평균 수업 빈도(회원 1인당)
    const avgWeeklyFreq = members.length > 0 ? completedCount / weeks / members.length : 0;

    // 재등록 임박 회원 — 잔여 2회 이하 또는 만료 7일 이내
    const imminentCount = members.filter((m) => {
      const remaining = m.total_sessions - m.used_sessions;
      const expSoon = m.membership_end_date ? daysUntilISO(m.membership_end_date) <= 7 : false;
      return remaining <= 2 || expSoon;
    }).length;

    // 회원 자율 운동·숙제 참여
    const personalInPeriod = personalLogs.filter((l) => inPeriod(l.log_date));
    const uniquePersonalDays = new Set(personalInPeriod.map((l) => `${l.member_id}_${l.log_date}`)).size;
    const avgPersonalFreq = members.length > 0 ? uniquePersonalDays / weeks / members.length : 0;
    const homeworkInPeriod = homework.filter((h) => inPeriod(h.week_start));
    const hwDoneInPeriod = homeworkInPeriod.filter((h) => h.is_completed).length;
    const hwRateOverall = homeworkInPeriod.length > 0 ? Math.round((hwDoneInPeriod / homeworkInPeriod.length) * 100) : null;

    return {
      attendanceRate, cancelRate, completedCount, renewalRate,
      tracks, avgWeeklyFreq, imminentCount, avgPersonalFreq, hwRateOverall,
    };
  }, [members, sessions, homework, personalLogs, registrationEvents, period, periodStart, today]);

  return (
    <div className="px-5 flex flex-col gap-7">
      {/* 기간 세그먼트 */}
      <div className="flex items-center gap-1.5">
        {([["month", "이번 달"], ["quarter", "최근 3개월"], ["all", "전체"]] as [Period, string][]).map(([key, label]) => {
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

      {/* 핵심 운영 KPI 4종 — 단일 서페이스 2x2 */}
      <div className="rounded-2xl overflow-hidden border border-white/[0.06]" style={{ background: "#141414" }}>
        <div className="grid grid-cols-2">
          {[
            { label: "평균 출석률", value: stats.attendanceRate, unit: "%" },
            { label: "캔슬·노쇼율", value: stats.cancelRate, unit: "%" },
            { label: "재등록률", value: stats.renewalRate, unit: "%" },
            { label: "완료 세션 수", value: stats.completedCount, unit: "회" },
          ].map((kpi, i) => (
            <div
              key={kpi.label}
              className="p-4 flex flex-col gap-1.5"
              style={{
                borderRight: i % 2 === 0 ? "1px solid rgba(255,255,255,0.06)" : undefined,
                borderBottom: i < 2 ? "1px solid rgba(255,255,255,0.06)" : undefined,
              }}
            >
              <p className="text-[10px] font-cond text-ink-3 uppercase tracking-wider leading-none">{kpi.label}</p>
              <p className="font-display tabular-nums leading-none text-white" style={{ fontSize: 26 }}>
                {kpi.value === null ? "—" : kpi.value}
                {kpi.value !== null && <span className="text-ink-3 text-sm ml-1">{kpi.unit}</span>}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* 트랙별 비교 */}
      <section className="flex flex-col gap-3">
        <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 15 }}>트랙별 비교</h2>
        <div className="rounded-2xl overflow-hidden border border-white/[0.06] divide-y divide-white/[0.06]" style={{ background: "#141414" }}>
          {stats.tracks.map(({ track, count, attendance, hwRate }) => {
            const totalMembers = members.length || 1;
            const sharePct = Math.round((count / totalMembers) * 100);
            return (
              <div key={track} className="px-4 py-3.5 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-cond font-bold text-ink-0 text-sm">
                    {track === "rehab_senior" ? "시니어·재활" : "근력"}
                  </span>
                  <span className="font-cond text-ink-3 text-xs tabular-nums">
                    {count}명 · {sharePct}%
                  </span>
                </div>
                <div className="progress-track" style={{ height: 5 }}>
                  <div className="progress-fill" style={{ width: `${sharePct}%` }} />
                </div>
                <div className="flex items-center gap-4 text-[11px] font-cond text-ink-3">
                  <span>출석률 <b className="text-ink-1 tabular-nums">{attendance === null ? "—" : `${attendance}%`}</b></span>
                  <span>숙제 완료율 <b className="text-ink-1 tabular-nums">{hwRate === null ? "—" : `${hwRate}%`}</b></span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 세션 소진 & 재등록 관리 */}
      <section className="flex flex-col gap-3">
        <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 15 }}>세션 소진 & 재등록 관리</h2>
        <div className="rounded-2xl overflow-hidden border border-white/[0.06] divide-y divide-white/[0.06]" style={{ background: "#141414" }}>
          <div className="px-4 py-3.5 flex items-center justify-between gap-3">
            <span className="font-cond text-ink-2 text-sm">주 평균 수업 빈도 (회원당)</span>
            <span className="font-display tabular-nums text-white" style={{ fontSize: 18 }}>
              {stats.avgWeeklyFreq.toFixed(1)}<span className="text-ink-3 text-xs ml-1">회/주</span>
            </span>
          </div>
          <button
            onClick={onViewImminentMembers}
            className="tap-haptic w-full px-4 py-3.5 flex items-center justify-between gap-3 active:bg-white/[0.03] transition-colors"
          >
            <span className="font-cond text-ink-2 text-sm">재등록 임박 회원</span>
            <span className="flex items-center gap-1.5">
              <span className="font-display tabular-nums leading-none" style={{ fontSize: 18, color: stats.imminentCount > 0 ? "var(--danger)" : "var(--ink-0)" }}>
                {stats.imminentCount}<span className="text-ink-3 text-xs ml-1">명</span>
              </span>
              <ChevronRight size={14} className="text-ink-3" />
            </span>
          </button>
        </div>
      </section>

      {/* 회원 자율 운동·숙제 참여 */}
      <section className="flex flex-col gap-3">
        <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 15 }}>회원 자율 운동·숙제 참여</h2>
        <div className="rounded-2xl overflow-hidden border border-white/[0.06] divide-y divide-white/[0.06]" style={{ background: "#141414" }}>
          <div className="px-4 py-3.5 flex items-center justify-between gap-3">
            <span className="font-cond text-ink-2 text-sm">개인 운동 기록 빈도 (회원당)</span>
            <span className="font-display tabular-nums text-white" style={{ fontSize: 18 }}>
              {stats.avgPersonalFreq.toFixed(1)}<span className="text-ink-3 text-xs ml-1">일/주</span>
            </span>
          </div>
          <div className="px-4 py-3.5 flex items-center justify-between gap-3">
            <span className="font-cond text-ink-2 text-sm">주간 숙제 이행률</span>
            <span className="font-display tabular-nums text-white" style={{ fontSize: 18 }}>
              {stats.hwRateOverall === null ? "—" : stats.hwRateOverall}
              {stats.hwRateOverall !== null && <span className="text-ink-3 text-xs ml-1">%</span>}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
