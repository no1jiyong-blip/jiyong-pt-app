"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  type Member,
  type Session,
  type ExerciseRecord,
  type BenchmarkData,
  type PersonalLog,
  type Homework,
  calcOneRM,
  getAgeGroup,
} from "@/lib/types";
import { getWeekStartISO } from "@/lib/utils";
import { parseMemo } from "@/lib/workoutMemo";
import { computeOneRMProgress } from "@/lib/growth";
import { buildGrowthScoreSummaries } from "@/lib/growthScore";
import { TabHeader } from "@/components/member/TabHeader";
import { GrowthScoreFeedbackSection } from "@/components/shared/GrowthScoreFeedbackSection";
import { HeroSBDChart } from "@/components/shared/HeroSBDChart";
import { SupportCarousel } from "@/components/shared/SupportCarousel";
import { OneRMReportCard } from "@/components/shared/OneRMReportCard";
import { BodyMetrics } from "@/components/shared/BodyMetrics";
import { AnalysisInsights } from "@/components/shared/AnalysisInsights";

interface Props {
  member: Member;
  sessions: Session[];
  recordsBySession: Record<string, ExerciseRecord[]>;
  personalLogs: PersonalLog[];
  homework: Homework[];
}

type SubTab = "strength" | "body" | "analysis";

/* ─── 성별별 3대 운동 설정 ─── */
const MALE_SBD = ["스쿼트", "데드리프트", "벤치프레스"];
const FEMALE_SBD = ["스쿼트", "데드리프트", "숄더프레스"];

/* 선택 종목 등급(ACSM 벤치마크) 한글 라벨 */
const LEVEL_LABEL: Record<string, string> = {
  NOVICE: "입문",
  BEGINNER: "초급",
  INTERMEDIATE: "중급",
  ADVANCED: "상급",
  ELITE: "엘리트",
};

export function GrowthTab({
  member,
  sessions,
  recordsBySession,
  personalLogs,
  homework,
}: Props) {
  const [subTab, setSubTab] = useState<SubTab>("strength");
  const [benchmarks, setBenchmarks] = useState<BenchmarkData[]>([]);
  const isRehabSenior = member.program_track === "rehab_senior";
  const [seniorView, setSeniorView] = useState<"focus" | "strength">("focus");

  const ageGroup = getAgeGroup(member.birth_date);
  const sbdConfig = member.gender === "female" ? FEMALE_SBD : MALE_SBD;
  const [selectedEx, setSelectedEx] = useState(sbdConfig[0]);

  /* 시니어·재활 트랙 — 이번 주 출석 현황(PT + 개인 운동) */
  const weekAttendance = useMemo(() => {
    const weekStart = getWeekStartISO();
    const today = new Date().toISOString().slice(0, 10);
    const ptCount = sessions.filter(
      (s) => s.status === "completed" && s.date >= weekStart && s.date <= today
    ).length;
    const personalDays = new Set(
      personalLogs
        .filter((l) => l.log_date >= weekStart && l.log_date <= today)
        .map((l) => l.log_date)
    ).size;
    return { ptCount, personalDays, total: ptCount + personalDays };
  }, [sessions, personalLogs]);

  /* 시니어·재활 트랙 — 이번 주 주간 숙제 완료율 */
  const weeklyHomeworkStats = useMemo(() => {
    const weekStart = getWeekStartISO();
    const current = homework.filter((h) => h.week_start === weekStart);
    const completedCount = current.filter((h) => h.is_completed).length;
    return { items: current, completedCount, totalCount: current.length };
  }, [homework]);

  /* 시니어·재활 트랙 — 최근 컨디션·불편 부위 변화 (개인 운동 일지 memo에서 복원, 최근 3건) */
  const recentConditionLogs = useMemo(() => {
    return [...personalLogs]
      .filter((l) => l.memo)
      .sort((a, b) => b.log_date.localeCompare(a.log_date))
      .slice(0, 3)
      .map((l) => ({ date: l.log_date, ...parseMemo(l.memo) }))
      .filter((l) => l.feeling || l.painAreas.length > 0);
  }, [personalLogs]);

  /* 데이터 로드 */
  useEffect(() => {
    (async () => {
      if (member.gender && ageGroup) {
        const { data } = await supabase
          .from("benchmark_data")
          .select("*")
          .eq("gender", member.gender)
          .eq("age_group", ageGroup);
        setBenchmarks((data ?? []) as BenchmarkData[]);
      }
    })();
  }, [member.gender, ageGroup]);

  /* 종합 등급 계산 */
  const overall = useMemo(() => {
    const myMax = new Map<string, number>();
    sessions
      .filter((s) => s.status === "completed")
      .forEach((s) => {
        (recordsBySession[s.id] ?? []).forEach((r) => {
          const orm = calcOneRM(r.weight ?? 0, r.reps ?? 0);
          if (orm > 0) {
            const cur = myMax.get(r.exercise_name) ?? 0;
            if (orm > cur) myMax.set(r.exercise_name, orm);
          }
        });
      });

    const percentiles: number[] = [];
    sbdConfig.forEach((name) => {
      const my = myMax.get(name) ?? 0;
      if (my <= 0) return;
      const bench = benchmarks.find((b) => b.exercise_name === name);
      if (!bench) return;
      const { beginner_kg, intermediate_kg, advanced_kg, elite_kg } = bench;
      const pct =
        my >= elite_kg
          ? 99
          : my >= advanced_kg
          ? 75 + ((my - advanced_kg) / Math.max(1, elite_kg - advanced_kg)) * 24
          : my >= intermediate_kg
          ? 50 +
            ((my - intermediate_kg) /
              Math.max(1, advanced_kg - intermediate_kg)) *
              25
          : my >= beginner_kg
          ? 25 +
            ((my - beginner_kg) /
              Math.max(1, intermediate_kg - beginner_kg)) *
              25
          : (my / Math.max(1, beginner_kg)) * 25;
      percentiles.push(Math.max(0, Math.min(100, pct)));
    });

    const avg =
      percentiles.length > 0
        ? Math.round(percentiles.reduce((a, b) => a + b, 0) / percentiles.length)
        : 0;
    return { avg, topPct: Math.max(1, 100 - avg), valid: percentiles.length > 0, myMax };
  }, [sessions, recordsBySession, benchmarks, sbdConfig]);

  /* 선택된 종목의 등급 (ACSM 벤치마크 기준) */
  const selectedLevel = useMemo(() => {
    const current = overall.myMax.get(selectedEx) ?? 0;
    const bench = benchmarks.find((b) => b.exercise_name === selectedEx);
    if (!bench || current <= 0) return null;
    if (current >= bench.elite_kg) return "ELITE";
    if (current >= bench.advanced_kg) return "ADVANCED";
    if (current >= bench.intermediate_kg) return "INTERMEDIATE";
    if (current >= bench.beginner_kg) return "BEGINNER";
    return "NOVICE";
  }, [overall.myMax, benchmarks, selectedEx]);

  /* 3대 운동 종목별 진행 상황 (3대 운동 합계 그리드 + 등록 대비 총 증량에 사용) */
  const liftProgress = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeOneRMProgress>>();
    sbdConfig.forEach((name) => {
      map.set(name, computeOneRMProgress(name, sessions, recordsBySession));
    });
    return map;
  }, [sbdConfig, sessions, recordsBySession]);

  const bigThreeTotal = sbdConfig.reduce(
    (sum, name) => sum + (liftProgress.get(name)?.latest?.orm ?? 0),
    0
  );
  const totalGainKg = sbdConfig.reduce((sum, name) => {
    const p = liftProgress.get(name);
    if (!p?.first || !p?.latest) return sum;
    return sum + (p.latest.orm - p.first.orm);
  }, 0);

  /* 종목별 수행 점수(0~100) + 공개 피드백 — 트레이너가 공개로 지정한 값만 */
  const growthScoreItems = useMemo(
    () => buildGrowthScoreSummaries(sessions, recordsBySession),
    [sessions, recordsBySession]
  );

  return (
    <div className="anim-tab-slide flex flex-col gap-7 pt-2 pb-36">
      {/* 헤더 */}
      <div className="px-5">
        <TabHeader title="GROWTH REPORT" subtitle="데이터로 증명되는 당신의 발전" />
      </div>

      {/* 서브탭 세그먼트 컨트롤 */}
      <div className="px-5">
        <SegmentControl value={subTab} onChange={setSubTab} />
      </div>

      {/* ─── STRENGTH 탭 ─── */}
      {subTab === "strength" && (
        <div className="flex flex-col gap-8">
          {/* 시니어·재활 트랙 — 출석·숙제·컨디션 중심 요약이 기본, 3대 중량은 칩으로 전환 */}
          {isRehabSenior && seniorView === "focus" && (
            <div className="px-5">
              <SeniorFocusSummary
                weekAttendance={weekAttendance}
                homeworkStats={weeklyHomeworkStats}
                recentConditionLogs={recentConditionLogs}
                onShowStrength={() => setSeniorView("strength")}
              />
            </div>
          )}

          {isRehabSenior && seniorView === "strength" && (
            <div className="px-5">
              <button
                onClick={() => setSeniorView("focus")}
                className="tap-haptic inline-flex items-center gap-1 px-3 py-1.5 rounded-full font-cond font-bold text-[11px]"
                style={{ background: "rgba(255,255,255,0.05)", color: "var(--ink-2)", border: "1px solid var(--pt-5)" }}
              >
                ← 출석·숙제 요약으로
              </button>
            </div>
          )}

          {(!isRehabSenior || seniorView === "strength") && (
          <>
          {/* ① 근력 수준 결론 요약 — 근력 탭 전용 */}
          {overall.valid && (
            <div className="px-5">
              <StrengthSummary
                topPct={overall.topPct}
                percentile={overall.avg}
                totalGainKg={totalGainKg}
              />
            </div>
          )}

          {/* ② 3대 운동 핵심 결론 — 합계 + 통합 히어로 카드 */}
          <section className="px-5 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <span className="font-cond font-bold text-ink-0" style={{ fontSize: 15 }}>
                3대 운동 합계
              </span>
              {bigThreeTotal > 0 && (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-cond font-bold text-ink-3">합산</span>
                  <span className="font-mono-num font-extrabold text-volt text-base tabular-nums">{bigThreeTotal}kg</span>
                  {totalGainKg !== 0 && (
                    <span className="font-mono-num font-bold text-[11px] text-ink-3 tabular-nums">
                      (누적 {totalGainKg > 0 ? "+" : ""}{totalGainKg}kg)
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* 종목 선택 — 무채색 세그먼트 */}
            <div className="grid grid-cols-3 gap-2.5">
              {sbdConfig.map((name) => {
                const active = selectedEx === name;
                const p = liftProgress.get(name);
                return (
                  <button
                    key={name}
                    onClick={() => setSelectedEx(name)}
                    className="tap-haptic p-3 rounded-2xl text-left transition-all"
                    style={
                      active
                        ? { background: "rgba(211,255,82,0.07)", border: "1px solid var(--volt-glow-2)" }
                        : { background: "var(--pt-1)", border: "1px solid var(--pt-5)" }
                    }
                  >
                    <span className="block text-[10px] font-cond font-semibold text-ink-3 truncate mb-1">{name}</span>
                    <div className="flex items-baseline gap-0.5">
                      <span
                        className="font-mono-num font-extrabold tabular-nums"
                        style={{ fontSize: 18, color: active ? "var(--volt)" : "var(--ink-0)" }}
                      >
                        {p?.latest?.orm ?? 0}
                      </span>
                      <span className="text-[9px] font-cond font-bold text-ink-4">kg</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* 통합 히어로 카드 — 핵심 수치 + 단일 라인 추이 그래프 */}
            <div
              className="pt-card flex flex-col gap-5"
              style={{
                padding: 22,
                background: "linear-gradient(160deg, rgba(211,255,82,0.06) 0%, rgba(20,20,20,0.88) 65%)",
                borderColor: "rgba(211,255,82,0.2)",
              }}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="font-bold text-ink-0 text-base">{selectedEx}</span>
                {selectedLevel && (
                  <span
                    className="font-cond font-bold px-2 py-0.5 rounded text-[11px] leading-none"
                    style={{ background: "rgba(211,255,82,0.1)", color: "var(--volt)", border: "1px solid var(--volt-glow-2)" }}
                  >
                    {LEVEL_LABEL[selectedLevel] ?? selectedLevel}
                  </span>
                )}
              </div>

              <OneRMReportCard
                exerciseName={selectedEx}
                sessions={sessions}
                recordsBySession={recordsBySession}
                startDate={member.session_start_date}
                goalKg={benchmarks.find((b) => b.exercise_name === selectedEx)?.advanced_kg}
                bare
              />

              <HeroSBDChart
                sessions={sessions}
                recordsBySession={recordsBySession}
                benchmarks={benchmarks}
                gender={member.gender}
                only={selectedEx}
              />
            </div>
          </section>

          {/* ③ 보조 종목 */}
          <div className="px-5">
            <SupportCarousel
              sessions={sessions}
              recordsBySession={recordsBySession}
              excludeNames={sbdConfig}
            />
          </div>

          {/* ④ 종목별 수행 점수 & 공개 피드백 */}
          <div className="px-5">
            <GrowthScoreFeedbackSection items={growthScoreItems} />
          </div>
          </>
          )}
        </div>
      )}

      {/* ─── BODY 탭 ─── */}
      {subTab === "body" && (
        <div className="px-5">
          <BodyMetrics memberId={member.id} gender={member.gender} age={member.birth_date} />
        </div>
      )}

      {/* ─── ANALYSIS 탭 ─── */}
      {subTab === "analysis" && (
        <div className="px-5">
          <AnalysisInsights
            member={member}
            sessions={sessions}
            recordsBySession={recordsBySession}
            personalLogs={personalLogs}
          />
        </div>
      )}

      <div style={{ height: 12 }} />
    </div>
  );
}

/* ── 근력 수준 결론 요약 (근력 탭 전용) ── */
function StrengthSummary({
  topPct,
  percentile,
  totalGainKg,
}: {
  topPct: number;
  percentile: number;
  totalGainKg: number;
}) {
  return (
    <div
      className="pt-card flex flex-col gap-3"
      style={{
        padding: 20,
        background: "linear-gradient(160deg, rgba(211,255,82,0.07) 0%, rgba(20,20,20,0.88) 65%)",
        borderColor: "var(--volt-glow-2)",
      }}
    >
      <span className="font-cond font-bold text-ink-0" style={{ fontSize: 14 }}>
        근력 수준
      </span>
      <p className="text-xs text-ink-1 leading-relaxed">
        3대 운동 기준 상위{" "}
        <span className="font-bold" style={{ color: "var(--volt)" }}>
          {topPct}%
        </span>{" "}
        수준이며, 등록 대비{" "}
        <span className="font-bold" style={{ color: "var(--volt)" }}>
          {totalGainKg > 0 ? "+" : ""}{totalGainKg}kg
        </span>{" "}
        성장했습니다.
      </p>
      <div
        className="w-full rounded-full overflow-hidden"
        style={{ height: 6, background: "rgba(255,255,255,0.06)" }}
      >
        <div
          className="h-full rounded-full"
          style={{
            width: `${percentile}%`,
            background: "var(--volt)",
            transition: "width 0.7s ease",
          }}
        />
      </div>
    </div>
  );
}

const FEELING_LABEL: Record<string, string> = {
  full: "제대로 함",
  light: "가볍게 풀음",
  barely: "겨우 해냄",
};

/* ── 시니어·재활 트랙 전용 최상단 요약 — 출석 현황 · 주간 숙제 완료율 · 최근 컨디션/불편 부위 ── */
function SeniorFocusSummary({
  weekAttendance,
  homeworkStats,
  recentConditionLogs,
  onShowStrength,
}: {
  weekAttendance: { ptCount: number; personalDays: number; total: number };
  homeworkStats: { completedCount: number; totalCount: number };
  recentConditionLogs: { date: string; feeling: string | null; painAreas: string[] }[];
  onShowStrength: () => void;
}) {
  const hwPct = homeworkStats.totalCount > 0
    ? Math.round((homeworkStats.completedCount / homeworkStats.totalCount) * 100)
    : 0;

  return (
    <div className="flex flex-col gap-4">
      {/* 출석 현황 + 주간 숙제 완료율 */}
      <div
        className="pt-card flex flex-col gap-4"
        style={{
          padding: 20,
          background: "linear-gradient(160deg, rgba(211,255,82,0.07) 0%, rgba(20,20,20,0.88) 65%)",
          borderColor: "var(--volt-glow-2)",
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <p className="text-[10px] font-cond text-ink-3 leading-none">이번 주 출석</p>
            <p className="font-mono-num font-extrabold tabular-nums text-white leading-none" style={{ fontSize: 26 }}>
              {weekAttendance.total}
              <span className="text-ink-3 text-sm font-cond font-bold ml-1">회</span>
            </p>
            <p className="text-[10px] font-cond text-ink-3 leading-none">
              PT {weekAttendance.ptCount}회 · 개인 운동 {weekAttendance.personalDays}회
            </p>
          </div>
          <div className="flex flex-col gap-1">
            <p className="text-[10px] font-cond text-ink-3 leading-none">주간 숙제 완료율</p>
            <p className="font-mono-num font-extrabold tabular-nums text-white leading-none" style={{ fontSize: 26 }}>
              {hwPct}
              <span className="text-ink-3 text-sm font-cond font-bold ml-1">%</span>
            </p>
            <p className="text-[10px] font-cond text-ink-3 leading-none">
              {homeworkStats.completedCount}/{homeworkStats.totalCount} 완료
            </p>
          </div>
        </div>
        <div className="w-full rounded-full overflow-hidden" style={{ height: 6, background: "rgba(255,255,255,0.06)" }}>
          <div
            className="h-full rounded-full"
            style={{ width: `${hwPct}%`, background: "var(--volt)", transition: "width 0.7s ease" }}
          />
        </div>
      </div>

      {/* 최근 컨디션 · 불편 부위 변화 */}
      <div className="pt-card flex flex-col gap-3" style={{ padding: 20 }}>
        <span className="font-cond font-bold text-ink-0" style={{ fontSize: 14 }}>
          최근 컨디션 · 불편 부위
        </span>
        {recentConditionLogs.length === 0 ? (
          <p className="text-xs text-ink-3 leading-relaxed">아직 기록된 컨디션이 없습니다</p>
        ) : (
          <div className="flex flex-col gap-2">
            {recentConditionLogs.map((log) => (
              <div key={log.date} className="flex items-center justify-between gap-3">
                <span className="font-cond text-ink-3 text-[11px] tabular-nums shrink-0">
                  {log.date.slice(5, 7)}.{log.date.slice(8, 10)}
                </span>
                <span className="text-xs text-ink-1 text-right leading-tight">
                  {log.feeling ? FEELING_LABEL[log.feeling] ?? log.feeling : "—"}
                  {log.painAreas.length > 0 && (
                    <span className="text-warn"> · 불편: {log.painAreas.join("·")}</span>
                  )}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3대 중량 보기 전환 칩 */}
      <button
        onClick={onShowStrength}
        className="tap-haptic self-start inline-flex items-center gap-1 px-3 py-1.5 rounded-full font-cond font-bold text-[11px]"
        style={{ background: "rgba(255,255,255,0.05)", color: "var(--ink-2)", border: "1px solid var(--pt-5)" }}
      >
        3대 중량 보기 ›
      </button>
    </div>
  );
}

/* ── Segment Control ── */
function SegmentControl({
  value,
  onChange,
}: {
  value: SubTab;
  onChange: (v: SubTab) => void;
}) {
  const ITEMS: { key: SubTab; label: string }[] = [
    { key: "strength", label: "근력" },
    { key: "body", label: "체성분" },
    { key: "analysis", label: "출석" },
  ];

  return (
    <div
      className="flex p-1 gap-1 rounded-xl"
      style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}
    >
      {ITEMS.map(({ key, label }) => {
        const active = value === key;
        return (
          <button
            key={key}
            onClick={() => onChange(key)}
            className="tap-haptic flex-1 py-2.5 rounded-lg transition-all font-cond font-bold text-sm"
            style={
              active
                ? { background: "rgba(255,255,255,0.09)", color: "var(--ink-0)" }
                : { color: "var(--ink-3)" }
            }
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
