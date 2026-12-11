"use client";

import { useMemo, useState } from "react";
import type { Member, Session, RegistrationEvent } from "@/lib/types";
import {
  computeTrainerOverviewStats,
  type DistributionBucketItem,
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

/* 분포 바 한 줄 — 가장 비중이 큰 항목만 볼트로 가볍게 강조하고 나머지는 차분한
   톤으로 통일해 컬러 위계를 준다(전부 같은 색이면 밋밋하고, 전부 다른 색이면 산만해짐) */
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
    <div className="flex flex-col gap-3.5">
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

function DistributionCard({
  title,
  items,
  onItemClick,
  emptyLabel,
  countUnit = "명",
}: {
  title: string;
  items: DistributionBucketItem[];
  onItemClick?: (key: string) => void;
  emptyLabel: string;
  countUnit?: string;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 15 }}>{title}</h2>
      <div className="rounded-2xl overflow-hidden border border-white/[0.06] p-4" style={{ background: "#141414" }}>
        {items.length === 0 ? (
          <p className="py-2 text-center text-xs font-cond text-ink-4">{emptyLabel}</p>
        ) : (
          <DistributionList items={items} onItemClick={onItemClick} countUnit={countUnit} />
        )}
      </div>
    </section>
  );
}

function TrackProgressCard({ items, onItemClick }: { items: TrackProgressItem[]; onItemClick: (track: string) => void }) {
  const maxPercent = Math.max(0, ...items.map((i) => i.percent));
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 15 }}>트랙/프로그램별 진행 · 평균 점수</h2>
      <div className="rounded-2xl overflow-hidden border border-white/[0.06] p-4 flex flex-col gap-3.5" style={{ background: "#141414" }}>
        {items.length === 0 ? (
          <p className="py-2 text-center text-xs font-cond text-ink-4">선택한 기간에 집계된 수업이 없습니다</p>
        ) : (
          items.map((item) => {
            const isTop = item.percent === maxPercent && maxPercent > 0;
            const barColor = isTop ? "var(--volt)" : "var(--ink-3)";
            return (
              <button key={item.key} onClick={() => onItemClick(item.key)} className="tap-haptic flex flex-col gap-1.5 text-left">
                <div className="flex items-center justify-between text-sm font-cond">
                  <span className="font-bold text-ink-1">{item.label}</span>
                  <span className="text-ink-3 text-xs tabular-nums">
                    {item.count}건 · {item.percent}%
                    {item.avgScore !== null && <span className="ml-1.5 text-ink-2">· 평균 {item.avgScore}점</span>}
                  </span>
                </div>
                <div className="rounded-full overflow-hidden" style={{ height: 4, background: "rgba(255,255,255,0.06)" }}>
                  <div className="h-full rounded-full" style={{ width: `${item.percent}%`, background: barColor }} />
                </div>
              </button>
            );
          })
        )}
      </div>
    </section>
  );
}

/* 요일별 수업 집중도 — 비는 요일을 그대로 드러내는 게 핵심이라 0건 요일도 숨기지 않는다 */
function WeekdayConcentrationCard({
  items,
  busiest,
  calmest,
}: {
  items: DistributionBucketItem[];
  busiest: WeekdayHighlight | null;
  calmest: WeekdayHighlight | null;
}) {
  const hasData = items.some((i) => i.count > 0);
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 15 }}>요일별 수업 집중도</h2>
      <div className="rounded-2xl overflow-hidden border border-white/[0.06] p-4 flex flex-col gap-3.5" style={{ background: "#141414" }}>
        {!hasData || !busiest || !calmest ? (
          <p className="py-2 text-center text-xs font-cond text-ink-4">선택한 기간에 집계된 수업이 없습니다</p>
        ) : (
          <>
            <p className="text-xs font-cond text-ink-3">
              가장 빡빡한 요일 <span className="font-bold text-volt">{busiest.label}요일({busiest.count}건)</span>
              {" · "}
              가장 여유로운 요일 <span className="font-bold text-ink-1">{calmest.label}요일({calmest.count}건)</span>
            </p>
            <DistributionList items={items} countUnit="건" />
          </>
        )}
      </div>
    </section>
  );
}

/* 캔슬/결석 발생 시간대·요일 — 결석/취소 기록 자체가 없으면 빈 차트 대신 한 줄 안내로 대체 */
function CancelPatternCard({
  hasCancelData,
  timeItems,
  weekdayItems,
  topTime,
  topWeekday,
}: {
  hasCancelData: boolean;
  timeItems: DistributionBucketItem[];
  weekdayItems: DistributionBucketItem[];
  topTime: WeekdayHighlight | null;
  topWeekday: WeekdayHighlight | null;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 15 }}>캔슬/결석 발생 시간대 및 요일</h2>
      <div className="rounded-2xl overflow-hidden border border-white/[0.06] p-4" style={{ background: "#141414" }}>
        {!hasCancelData ? (
          <p className="py-2 text-center text-xs font-cond text-ink-4">캔슬/결석 집중 패턴 없음</p>
        ) : (
          <div className="flex flex-col gap-5">
            {(topTime || topWeekday) && (
              <p className="text-xs font-cond text-ink-3">
                {topTime && <>가장 잦은 시간대 <span className="font-bold text-volt">{topTime.label}({topTime.count}건)</span></>}
                {topTime && topWeekday && " · "}
                {topWeekday && <>가장 잦은 요일 <span className="font-bold text-volt">{topWeekday.label}요일({topWeekday.count}건)</span></>}
              </p>
            )}
            <div className="flex flex-col gap-2">
              <p className="text-[10px] font-cond text-ink-4 uppercase tracking-wider leading-none">시간대</p>
              <DistributionList items={timeItems} countUnit="건" />
            </div>
            <div className="flex flex-col gap-2">
              <p className="text-[10px] font-cond text-ink-4 uppercase tracking-wider leading-none">요일</p>
              <DistributionList items={weekdayItems} countUnit="건" />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function formatSignedDiff(n: number, unit: string): string {
  if (n === 0) return `±0${unit}`;
  return n > 0 ? `+${n}${unit}` : `${n}${unit}`;
}

function diffColor(n: number): string {
  return n > 0 ? "var(--volt)" : "var(--ink-2)";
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

  return (
    <div className="px-5 flex flex-col gap-8">
      {/* 기간 세그먼트 — 출석률·캔슬률·재등록률·시간대/요일/트랙 통계에 반영됨
          (이번 주/이번 달 실제+예정 수업 수는 "지금" 기준 스냅샷이라 영향받지 않음) */}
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

      {/* ── 1: 이번 주/이번 달 실제+예정 수업 수 — 같은 단위(주/월)의 평균과 비교 ── */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-white/[0.06] p-5 flex flex-col gap-2" style={{ background: "#141414" }}>
          <p className="text-[10px] font-cond text-ink-3 uppercase tracking-wider leading-none">이번 주 수업</p>
          <p className="font-display tabular-nums leading-none" style={{ fontSize: 26, color: "var(--volt)" }}>
            {stats.thisWeekActualCount}<span className="text-ink-3 text-sm ml-1">회</span>
          </p>
          <p className="text-[10px] font-cond text-ink-4 tabular-nums leading-none">
            예정 {stats.thisWeekScheduledRemaining}건 · 합계 {stats.thisWeekActualCount + stats.thisWeekScheduledRemaining}건
          </p>
          <p className="text-[10px] font-cond text-ink-4 tabular-nums leading-none">주간 평균 {stats.weeklyAverage}회</p>
        </div>

        <div className="rounded-2xl border border-white/[0.06] p-5 flex flex-col gap-2" style={{ background: "#141414" }}>
          <p className="text-[10px] font-cond text-ink-3 uppercase tracking-wider leading-none">이번 달 수업</p>
          <p className="font-display tabular-nums leading-none text-ink-0" style={{ fontSize: 26 }}>
            {stats.thisMonthActualCount}<span className="text-ink-3 text-sm ml-1">회</span>
          </p>
          <p className="text-[10px] font-cond text-ink-4 tabular-nums leading-none">
            예정 {stats.thisMonthScheduledRemaining}건 · 합계 {stats.thisMonthActualCount + stats.thisMonthScheduledRemaining}건
          </p>
          <p className="text-[10px] font-cond text-ink-4 tabular-nums leading-none">월간 평균 {stats.monthlyAverage}회</p>
        </div>
      </div>

      {/* ── 전월 대비 증감 — 기간 필터와 무관하게 항상 "이번 달 vs 지난 달" 고정 비교 ── */}
      <div className="rounded-2xl border border-white/[0.06] p-5 flex flex-col gap-2.5" style={{ background: "#141414" }}>
        <p className="text-[10px] font-cond text-ink-3 uppercase tracking-wider leading-none">전월 대비(이번 달 진행 중)</p>
        {stats.monthOverMonth.hasLastMonthData ? (
          <div className="flex items-center gap-4">
            <span className="font-cond text-sm text-ink-1">
              수업 수{" "}
              <span className="font-bold tabular-nums" style={{ color: diffColor(stats.monthOverMonth.sessionDiff) }}>
                {formatSignedDiff(stats.monthOverMonth.sessionDiff, "회")}
              </span>
            </span>
            <span className="font-cond text-sm text-ink-1">
              출석률{" "}
              {stats.monthOverMonth.attendanceDiff === null ? (
                <span className="text-ink-4">비교 데이터 부족</span>
              ) : (
                <span className="font-bold tabular-nums" style={{ color: diffColor(stats.monthOverMonth.attendanceDiff) }}>
                  {formatSignedDiff(stats.monthOverMonth.attendanceDiff, "%p")}
                </span>
              )}
            </span>
          </div>
        ) : (
          <p className="text-xs font-cond text-ink-4">비교할 지난 달 수업 기록이 없습니다</p>
        )}
      </div>

      {/* ── 2: 출석률 · 캔슬률 · 재등록률 · 재등록·만료 임박 회원 — 2x2로 균형 ── */}
      <div className="rounded-2xl overflow-hidden border border-white/[0.06]" style={{ background: "#141414" }}>
        <div className="grid grid-cols-2">
          <div className="p-5 flex flex-col gap-2" style={{ borderRight: "1px solid rgba(255,255,255,0.06)", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
            <p className="text-[10px] font-cond text-ink-3 uppercase tracking-wider leading-none">출석률</p>
            <p className="font-display tabular-nums leading-none text-ink-0" style={{ fontSize: 26 }}>
              {stats.attendanceRate === null ? "—" : stats.attendanceRate}
              {stats.attendanceRate !== null && <span className="text-ink-3 text-sm ml-1">%</span>}
            </p>
            <p className="text-[10px] font-cond text-ink-4 tabular-nums leading-none">
              완료 {stats.completedCountPeriod} / {stats.decidedCountPeriod}건
            </p>
          </div>
          <div className="p-5 flex flex-col gap-2" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
            <p className="text-[10px] font-cond text-ink-3 uppercase tracking-wider leading-none">캔슬률</p>
            <p className="font-display tabular-nums leading-none text-ink-0" style={{ fontSize: 26 }}>
              {stats.cancelRate === null ? "—" : stats.cancelRate}
              {stats.cancelRate !== null && <span className="text-ink-3 text-sm ml-1">%</span>}
            </p>
            <p className="text-[10px] font-cond text-ink-4 tabular-nums leading-none">
              결석/취소 {stats.cancelledCountPeriod} / {stats.decidedCountPeriod}건
            </p>
          </div>
          <div className="p-5 flex flex-col gap-2" style={{ borderRight: "1px solid rgba(255,255,255,0.06)" }}>
            <p className="text-[10px] font-cond text-ink-3 uppercase tracking-wider leading-none">재등록률</p>
            <p className="font-display tabular-nums leading-none text-ink-0" style={{ fontSize: 26 }}>
              {stats.renewalRate === null ? "—" : stats.renewalRate}
              {stats.renewalRate !== null && <span className="text-ink-3 text-sm ml-1">%</span>}
            </p>
            <p className="text-[10px] font-cond text-ink-4 tabular-nums leading-none">
              재등록 {stats.renewedCount} / 대상 {stats.renewalTargetCount}명
            </p>
          </div>
          <button onClick={onViewImminentMembers} className="tap-haptic p-5 flex flex-col gap-2 text-left transition-colors active:bg-white/[0.03]">
            <p className="text-[10px] font-cond text-ink-3 uppercase tracking-wider leading-none">재등록·만료 임박</p>
            <p className="font-display tabular-nums leading-none" style={{ fontSize: 26, color: "var(--volt)" }}>
              {stats.imminentCount}<span className="text-ink-3 text-sm ml-1">명</span>
            </p>
            <p className="text-[10px] font-cond text-ink-4 leading-none">잔여 2회 이하 또는 만료 7일 이내</p>
          </button>
        </div>
      </div>

      {/* ── 3: 주력 시간대 비중 / 요일별 수업 집중도 / 캔슬·결석 패턴(선택 기간 기준, 열람 전용) ── */}
      <DistributionCard
        title="주력 시간대 비중"
        items={stats.timeOfDayDistribution}
        emptyLabel="선택한 기간에 집계된 수업이 없습니다"
        countUnit="건"
      />
      <WeekdayConcentrationCard
        items={stats.weekdayDistribution}
        busiest={stats.busiestWeekday}
        calmest={stats.calmestWeekday}
      />
      <CancelPatternCard
        hasCancelData={stats.hasCancelData}
        timeItems={stats.cancelTimeOfDayDistribution}
        weekdayItems={stats.cancelWeekdayDistribution}
        topTime={stats.topCancelTime}
        topWeekday={stats.topCancelWeekday}
      />

      {/* ── 4: 회원 구성 — 성별·나이 분포(항목 탭 시 회원 탭에서 바로 확인) ── */}
      <DistributionCard
        title="성별 분포"
        items={stats.genderDistribution}
        onItemClick={(key) => onSelectGender(key as "male" | "female" | "unknown")}
        emptyLabel="집계된 회원 데이터가 없습니다"
      />
      <DistributionCard
        title="나이 분포"
        items={stats.ageDistribution}
        onItemClick={(key) => onSelectAgeGroup(key)}
        emptyLabel="집계된 회원 데이터가 없습니다"
      />

      {/* ── 5: 트랙/프로그램별 진행 건수 + 평균 운동 점수(선택 기간 기준, 탭 시 회원 탭에서 확인) ── */}
      <TrackProgressCard items={stats.trackProgress} onItemClick={(key) => onSelectTrack(key as Member["program_track"])} />
    </div>
  );
}
