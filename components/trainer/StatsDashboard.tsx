"use client";

import { useMemo, useState } from "react";
import type { Member, Session, RegistrationEvent } from "@/lib/types";
import {
  computeTrainerOverviewStats,
  type DistributionBucketItem,
  type MonthOverMonthStats,
  type StatsPeriod,
  type TrackProgressItem,
  type WeekdayHighlight,
} from "@/lib/trainerStatistics";

interface Props {
  members: Member[];
  sessions: Session[];
  registrationEvents: RegistrationEvent[];
  exerciseScores: { session_id: string; score: number | null }[];
  onSelectTrack: (track: Member["program_track"]) => void;
  onSelectGender: (genderKey: "male" | "female" | "unknown") => void;
  onSelectAgeGroup: (ageGroupLabel: string) => void;
  onViewImminentMembers: () => void;
}

const PERIOD_OPTIONS: [StatsPeriod, string][] = [
  ["this_month", "이번 달"],
  ["last_3_months", "최근 3개월"],
  ["all", "전체"],
];

/* 빈 상태 한 줄 — 카드 안 서브섹션에서 쓰므로 별도 박스·테두리 없이 텍스트만(심플하게) */
function EmptyLine({ text }: { text: string }) {
  return <p className="py-1.5 text-center text-xs font-cond text-ink-4">{text}</p>;
}

function SubHeader({ children }: { children: React.ReactNode }) {
  return <p className="text-[10px] font-cond text-ink-4 uppercase tracking-wider leading-none">{children}</p>;
}

/* 분포 바 한 줄 — 가장 비중이 큰 항목만 볼트로 강조하고 나머지는 차분한 톤으로 통일한다.
   화면 전체에서 볼트를 쓰는 사실상 유일한 자리(핵심/최상위 항목 전용으로 절제) */
function DistributionRow({
  item,
  isTop,
  countUnit,
  onClick,
}: {
  item: DistributionBucketItem;
  isTop: boolean;
  countUnit: string;
  onClick?: () => void;
}) {
  const barColor = isTop ? "var(--volt)" : "var(--ink-3)";
  const content = (
    <>
      <div className="flex items-center justify-between text-sm font-cond">
        <span className="font-bold text-ink-1">{item.label}</span>
        <span className="text-ink-3 text-xs tabular-nums">{item.count}{countUnit} · {item.percent}%</span>
      </div>
      <div className="rounded-full overflow-hidden" style={{ height: 4, background: "rgba(255,255,255,0.06)" }}>
        <div className="h-full rounded-full" style={{ width: `${item.percent}%`, background: barColor }} />
      </div>
    </>
  );
  return onClick ? (
    <button onClick={onClick} className="tap-haptic flex flex-col gap-1.5 text-left">{content}</button>
  ) : (
    <div className="flex flex-col gap-1.5">{content}</div>
  );
}

function DistributionList({
  items,
  onItemClick,
  countUnit = "건",
}: {
  items: DistributionBucketItem[];
  onItemClick?: (key: string) => void;
  countUnit?: string;
}) {
  const maxPercent = Math.max(0, ...items.map((i) => i.percent));
  return (
    <div className="flex flex-col gap-3">
      {items.map((item) => (
        <DistributionRow
          key={item.key}
          item={item}
          isTop={item.percent === maxPercent && maxPercent > 0}
          countUnit={countUnit}
          onClick={onItemClick ? () => onItemClick(item.key) : undefined}
        />
      ))}
    </div>
  );
}

function TrackProgressList({ items, onItemClick }: { items: TrackProgressItem[]; onItemClick: (track: string) => void }) {
  const maxPercent = Math.max(0, ...items.map((i) => i.percent));
  return (
    <div className="flex flex-col gap-3">
      {items.map((item) => {
        const isTop = item.percent === maxPercent && maxPercent > 0;
        const barColor = isTop ? "var(--volt)" : "var(--ink-3)";
        return (
          <button key={item.key} onClick={() => onItemClick(item.key)} className="tap-haptic flex flex-col gap-1.5 text-left">
            <div className="flex items-center justify-between text-sm font-cond">
              <span className="font-bold text-ink-1">{item.label}</span>
              <span className="text-ink-3 text-xs tabular-nums">{item.count}건 · {item.percent}%</span>
            </div>
            <div className="rounded-full overflow-hidden" style={{ height: 4, background: "rgba(255,255,255,0.06)" }}>
              <div className="h-full rounded-full" style={{ width: `${item.percent}%`, background: barColor }} />
            </div>
            <p className="text-[11px] font-cond text-ink-4">
              {item.avgScore !== null ? <>평균 운동 점수 <b className="text-ink-2 tabular-nums">{item.avgScore}점</b></> : "점수 데이터 없음"}
            </p>
          </button>
        );
      })}
    </div>
  );
}

function weekdaySummaryText(busiest: WeekdayHighlight | null, calmest: WeekdayHighlight | null): string | null {
  if (!busiest || !calmest) return null;
  return `가장 빡빡한 요일은 ${busiest.label}요일(${busiest.count}건), 가장 여유로운 요일은 ${calmest.label}요일(${calmest.count}건)이에요`;
}

function cancelSummaryText(topTime: WeekdayHighlight | null, topWeekday: WeekdayHighlight | null): string | null {
  if (!topTime && !topWeekday) return null;
  const parts: string[] = [];
  if (topTime) parts.push(`${topTime.label}(${topTime.count}건)`);
  if (topWeekday) parts.push(`${topWeekday.label}요일(${topWeekday.count}건)`);
  return `캔슬·결석은 ${parts.join(" · ")}에 가장 잦았어요`;
}

/* 전월 대비 — 숫자를 그대로 던지지 않고 자연스러운 문장으로. 변화가 없을 때도
   "±0%p" 대신 "같아요"로 풀어 쓴다 */
function MonthOverMonthSummary({ data }: { data: MonthOverMonthStats }) {
  if (!data.hasLastMonthData) {
    return <p className="text-xs font-cond text-ink-4">비교할 지난 달 수업 기록이 없어요</p>;
  }
  const { sessionDiff, attendanceDiff } = data;
  const countNode =
    sessionDiff === 0 ? (
      "수업 수는 지난 달과 같고"
    ) : (
      <>수업이 지난 달보다 <b className="tabular-nums" style={{ color: sessionDiff > 0 ? "var(--volt)" : "var(--ink-2)" }}>{Math.abs(sessionDiff)}회</b> {sessionDiff > 0 ? "늘고" : "줄고"}</>
    );
  const attendanceNode =
    attendanceDiff === null ? (
      "출석률은 비교할 데이터가 부족해요"
    ) : attendanceDiff === 0 ? (
      "출석률은 지난 달과 같아요"
    ) : (
      <>출석률은 <b className="tabular-nums" style={{ color: attendanceDiff > 0 ? "var(--volt)" : "var(--ink-2)" }}>{Math.abs(attendanceDiff)}%p</b> {attendanceDiff > 0 ? "올랐어요" : "내렸어요"}</>
    );
  return (
    <p className="text-sm font-cond text-ink-1 leading-relaxed">
      {countNode}, {attendanceNode}
    </p>
  );
}

export function StatsDashboard({
  members, sessions, registrationEvents, exerciseScores,
  onSelectTrack, onSelectGender, onSelectAgeGroup, onViewImminentMembers,
}: Props) {
  const [period, setPeriod] = useState<StatsPeriod>("this_month");

  const stats = useMemo(
    () => computeTrainerOverviewStats(sessions, members, registrationEvents, exerciseScores, period),
    [sessions, members, registrationEvents, exerciseScores, period]
  );

  const weekdaySummary = weekdaySummaryText(stats.busiestWeekday, stats.calmestWeekday);
  const cancelSummary = cancelSummaryText(stats.topCancelTime, stats.topCancelWeekday);

  return (
    <div className="px-5 flex flex-col gap-6">
      {/* 기간 세그먼트 — 이번 주/이번 달 "실제" 수업 수를 뺀 나머지(평균·출석률·캔슬률·
          재등록률·시간대/요일/트랙 통계)는 전부 이 필터를 같은 기준으로 공유한다 */}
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

      {/* ── 카드 1: 수업 현황(이번 주/이번 달 + 평균 + 전월 대비) ── */}
      <div className="rounded-2xl overflow-hidden border border-white/[0.06] divide-y divide-white/[0.06]" style={{ background: "#141414" }}>
        <div className="p-5 grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <SubHeader>이번 주 수업</SubHeader>
            <p className="font-display tabular-nums leading-none text-ink-0" style={{ fontSize: 26 }}>
              {stats.thisWeekActualCount}<span className="text-ink-3 text-sm ml-1">회</span>
            </p>
            <p className="text-[11px] font-cond text-ink-4 tabular-nums leading-none">
              예정 {stats.thisWeekScheduledRemaining}건 · 주간 평균 {stats.weeklyAverage}회
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <SubHeader>이번 달 수업</SubHeader>
            <p className="font-display tabular-nums leading-none text-ink-0" style={{ fontSize: 26 }}>
              {stats.thisMonthActualCount}<span className="text-ink-3 text-sm ml-1">회</span>
            </p>
            <p className="text-[11px] font-cond text-ink-4 tabular-nums leading-none">
              예정 {stats.thisMonthScheduledRemaining}건 · 월간 평균 {stats.monthlyAverage}회
            </p>
          </div>
        </div>
        <div className="p-5 flex flex-col gap-1.5">
          <SubHeader>전월 대비</SubHeader>
          <MonthOverMonthSummary data={stats.monthOverMonth} />
        </div>
      </div>

      {/* ── 카드 2: 출결·재등록 ── */}
      <div className="rounded-2xl overflow-hidden border border-white/[0.06]" style={{ background: "#141414" }}>
        <div className="grid grid-cols-2">
          <div className="p-5 flex flex-col gap-1.5" style={{ borderRight: "1px solid rgba(255,255,255,0.06)", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
            <SubHeader>출석률</SubHeader>
            <p className="font-display tabular-nums leading-none text-ink-0" style={{ fontSize: 24 }}>
              {stats.attendanceRate === null ? "—" : stats.attendanceRate}
              {stats.attendanceRate !== null && <span className="text-ink-3 text-sm ml-1">%</span>}
            </p>
            <p className="text-[11px] font-cond text-ink-4 tabular-nums leading-none">
              완료 {stats.completedCountPeriod} / {stats.decidedCountPeriod}건
            </p>
          </div>
          <div className="p-5 flex flex-col gap-1.5" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
            <SubHeader>캔슬률</SubHeader>
            <p className="font-display tabular-nums leading-none text-ink-0" style={{ fontSize: 24 }}>
              {stats.cancelRate === null ? "—" : stats.cancelRate}
              {stats.cancelRate !== null && <span className="text-ink-3 text-sm ml-1">%</span>}
            </p>
            <p className="text-[11px] font-cond text-ink-4 tabular-nums leading-none">
              결석/취소 {stats.cancelledCountPeriod} / {stats.decidedCountPeriod}건
            </p>
          </div>
          <div className="p-5 flex flex-col gap-1.5" style={{ borderRight: "1px solid rgba(255,255,255,0.06)" }}>
            <SubHeader>재등록률</SubHeader>
            <p className="font-display tabular-nums leading-none text-ink-0" style={{ fontSize: 24 }}>
              {stats.renewalRate === null ? "—" : stats.renewalRate}
              {stats.renewalRate !== null && <span className="text-ink-3 text-sm ml-1">%</span>}
            </p>
            <p className="text-[11px] font-cond text-ink-4 tabular-nums leading-none">
              재등록 {stats.renewedCount} / 대상 {stats.renewalTargetCount}명
            </p>
          </div>
          <button onClick={onViewImminentMembers} className="tap-haptic p-5 flex flex-col gap-1.5 text-left transition-colors active:bg-white/[0.03]">
            <SubHeader>재등록·만료 임박</SubHeader>
            <p className="font-display tabular-nums leading-none text-ink-0" style={{ fontSize: 24 }}>
              {stats.imminentCount}<span className="text-ink-3 text-sm ml-1">명</span>
            </p>
            <p className="text-[11px] font-cond text-ink-4 leading-none">잔여 2회 이하 또는 만료 7일 이내</p>
          </button>
        </div>
      </div>

      {/* ── 카드 3: 운영 패턴(시간대·요일·캔슬 패턴, 선택 기간 기준) ── */}
      <section className="flex flex-col gap-3">
        <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 15 }}>운영 패턴</h2>
        <div className="rounded-2xl overflow-hidden border border-white/[0.06] divide-y divide-white/[0.06]" style={{ background: "#141414" }}>
          <div className="p-4 flex flex-col gap-3">
            <SubHeader>주력 시간대</SubHeader>
            {stats.timeOfDayDistribution.length === 0 ? (
              <EmptyLine text="선택한 기간에 집계된 수업이 없어요" />
            ) : (
              <>
                <DistributionList items={stats.timeOfDayDistribution} />
                {stats.unrecordedTimeCount > 0 && (
                  <p className="text-[10px] font-cond text-ink-4">시간 미기록 {stats.unrecordedTimeCount}건은 비중 계산에서 제외</p>
                )}
              </>
            )}
          </div>

          <div className="p-4 flex flex-col gap-3">
            <SubHeader>요일별 집중도</SubHeader>
            {!weekdaySummary ? (
              <EmptyLine text="선택한 기간에 집계된 수업이 없어요" />
            ) : (
              <>
                <p className="text-xs font-cond text-ink-1">{weekdaySummary}</p>
                <DistributionList items={stats.weekdayDistribution} />
              </>
            )}
          </div>

          <div className="p-4 flex flex-col gap-3">
            <SubHeader>캔슬·결석 패턴</SubHeader>
            {!stats.hasCancelData ? (
              <EmptyLine text="캔슬/결석 집중 패턴 없음" />
            ) : (
              <>
                {cancelSummary && <p className="text-xs font-cond text-ink-1">{cancelSummary}</p>}
                <DistributionList items={stats.cancelTimeOfDayDistribution} />
                {stats.cancelUnrecordedTimeCount > 0 && (
                  <p className="text-[10px] font-cond text-ink-4">시간 미기록 {stats.cancelUnrecordedTimeCount}건은 비중 계산에서 제외</p>
                )}
                <DistributionList items={stats.cancelWeekdayDistribution} />
              </>
            )}
          </div>
        </div>
      </section>

      {/* ── 카드 4: 회원 구성(성별·나이·트랙, 항목 탭 시 회원 탭에서 바로 확인) ── */}
      <section className="flex flex-col gap-3">
        <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 15 }}>회원 구성</h2>
        <div className="rounded-2xl overflow-hidden border border-white/[0.06] divide-y divide-white/[0.06]" style={{ background: "#141414" }}>
          <div className="p-4 flex flex-col gap-3">
            <SubHeader>성별</SubHeader>
            {stats.genderDistribution.length === 0 ? (
              <EmptyLine text="집계된 회원 데이터가 없어요" />
            ) : (
              <DistributionList
                items={stats.genderDistribution}
                onItemClick={(key) => onSelectGender(key as "male" | "female" | "unknown")}
                countUnit="명"
              />
            )}
          </div>
          <div className="p-4 flex flex-col gap-3">
            <SubHeader>나이</SubHeader>
            {stats.ageDistribution.length === 0 ? (
              <EmptyLine text="집계된 회원 데이터가 없어요" />
            ) : (
              <DistributionList items={stats.ageDistribution} onItemClick={onSelectAgeGroup} countUnit="명" />
            )}
          </div>
          <div className="p-4 flex flex-col gap-3">
            <SubHeader>트랙·프로그램 진행 · 평균 점수</SubHeader>
            {stats.trackProgress.length === 0 ? (
              <EmptyLine text="선택한 기간에 집계된 수업이 없어요" />
            ) : (
              <TrackProgressList items={stats.trackProgress} onItemClick={(key) => onSelectTrack(key as Member["program_track"])} />
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
