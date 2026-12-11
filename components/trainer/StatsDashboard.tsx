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

/* 정렬된 리스트 행 — 막대 대신 작은 점 + 글자 위계로 1위 항목만 표시한다.
   화면 전체에서 가로 막대 반복을 피하고, 정보는 건수·비중 숫자로 충분히 전달 */
function StatRow({
  item,
  isTop,
  countUnit,
  onClick,
  sub,
}: {
  item: DistributionBucketItem;
  isTop: boolean;
  countUnit: string;
  onClick?: () => void;
  sub?: React.ReactNode;
}) {
  const content = (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 min-w-0">
          <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: isTop ? "var(--volt)" : "var(--ink-4)" }} />
          <span className={`font-cond text-sm truncate ${isTop ? "font-bold text-ink-0" : "text-ink-1"}`}>{item.label}</span>
        </span>
        <span className="font-cond text-xs tabular-nums text-ink-3 shrink-0">{item.count}{countUnit} · {item.percent}%</span>
      </div>
      {sub && <div className="pl-3.5">{sub}</div>}
    </div>
  );
  return onClick ? (
    <button onClick={onClick} className="tap-haptic text-left">{content}</button>
  ) : (
    content
  );
}

function StatRowList({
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
    <div className="flex flex-col gap-2.5">
      {items.map((item) => (
        <StatRow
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
    <div className="flex flex-col gap-2.5">
      {items.map((item) => (
        <StatRow
          key={item.key}
          item={item}
          isTop={item.percent === maxPercent && maxPercent > 0}
          countUnit="건"
          onClick={() => onItemClick(item.key)}
          sub={<span className="text-[11px] font-cond text-ink-4">평균 점수 {item.avgScore !== null ? `${item.avgScore}점` : "—"}</span>}
        />
      ))}
    </div>
  );
}

/* 성별 분포 — 개별 가로 바 대신 한 줄짜리 통합 비중 바 + 범례로. 가장 큰 비중만
   볼트, 나머지는 차분한 그레이 톤 단계로 구분해 색을 절제한다 */
function SegmentedGenderBar({
  items,
  onItemClick,
}: {
  items: DistributionBucketItem[];
  onItemClick: (key: string) => void;
}) {
  const maxPercent = Math.max(0, ...items.map((i) => i.percent));
  const otherTones = ["var(--ink-3)", "var(--ink-4)"];
  let otherIdx = 0;
  const colored = items.map((item) => {
    const isTop = item.percent === maxPercent && maxPercent > 0;
    const color = isTop ? "var(--volt)" : otherTones[otherIdx++ % otherTones.length];
    return { ...item, color, isTop };
  });
  return (
    <div className="flex flex-col gap-3">
      <div className="flex w-full rounded-full overflow-hidden" style={{ height: 10, background: "rgba(255,255,255,0.06)" }}>
        {colored.map((c) => (
          <div key={c.key} style={{ width: `${c.percent}%`, background: c.color }} />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {colored.map((c) => (
          <button key={c.key} onClick={() => onItemClick(c.key)} className="tap-haptic flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: c.color }} />
            <span className={`font-cond text-xs ${c.isTop ? "font-bold text-ink-0" : "text-ink-2"}`}>{c.label}</span>
            <span className="font-cond text-xs tabular-nums text-ink-4">{c.count}명 · {c.percent}%</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* 요일별 수업 집중도 — 세로 바 7개로. 가장 빡빡한 요일만 볼트로 세우고,
   0건/적은 요일은 짧고 흐리게 가라앉혀 시선을 끌지 않게 한다 */
function WeekdayVerticalChart({ items, busiest }: { items: DistributionBucketItem[]; busiest: WeekdayHighlight | null }) {
  const maxCount = Math.max(1, ...items.map((i) => i.count));
  return (
    <div className="flex items-end justify-between gap-2" style={{ height: 76 }}>
      {items.map((item) => {
        const isTop = !!busiest && item.label === busiest.label && item.count === busiest.count && item.count > 0;
        const barHeight = item.count === 0 ? 3 : Math.max(8, Math.round((item.count / maxCount) * 48));
        return (
          <div key={item.key} className="flex-1 flex flex-col items-center justify-end gap-1.5 h-full">
            <span
              className="text-[10px] font-cond tabular-nums leading-none"
              style={{ color: isTop ? "var(--ink-0)" : "var(--ink-4)", fontWeight: isTop ? 700 : 400 }}
            >
              {item.count}
            </span>
            <div
              className="w-full rounded-full"
              style={{ height: barHeight, maxWidth: 22, background: isTop ? "var(--volt)" : "rgba(255,255,255,0.12)" }}
            />
            <span
              className="text-[10px] font-cond leading-none"
              style={{ color: isTop ? "var(--ink-0)" : "var(--ink-4)", fontWeight: isTop ? 700 : 400 }}
            >
              {item.label}
            </span>
          </div>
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
            <p className="text-[11px] font-cond text-ink-4 leading-snug">
              잔여 2회 이하<br />또는 만료 7일 이내
            </p>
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
                <StatRowList items={stats.timeOfDayDistribution} />
                {stats.unrecordedTimeCount > 0 && (
                  <p className="text-[10px] font-cond text-ink-4">시간 미기록 {stats.unrecordedTimeCount}건 제외</p>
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
                <WeekdayVerticalChart items={stats.weekdayDistribution} busiest={stats.busiestWeekday} />
              </>
            )}
          </div>

          <div className="p-4 flex flex-col gap-2">
            <SubHeader>캔슬·결석 패턴</SubHeader>
            {!stats.hasCancelData ? (
              <EmptyLine text="캔슬/결석 집중 패턴 없음" />
            ) : (
              cancelSummary && <p className="text-xs font-cond text-ink-1">{cancelSummary}</p>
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
              <SegmentedGenderBar
                items={stats.genderDistribution}
                onItemClick={(key) => onSelectGender(key as "male" | "female" | "unknown")}
              />
            )}
          </div>
          <div className="p-4 flex flex-col gap-3">
            <SubHeader>나이</SubHeader>
            {stats.ageDistribution.length === 0 ? (
              <EmptyLine text="집계된 회원 데이터가 없어요" />
            ) : (
              <StatRowList items={stats.ageDistribution} onItemClick={onSelectAgeGroup} countUnit="명" />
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
