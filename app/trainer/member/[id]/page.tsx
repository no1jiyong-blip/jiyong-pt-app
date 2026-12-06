"use client";

import { useEffect, useState, useCallback, use } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, Plus, Trash2, Save, CheckCircle2, Check, Circle,
  User, Dumbbell, Activity, ChevronDown, ChevronUp,
  Loader2, KeyRound, Pencil, X as XIcon,
  CalendarDays, Search, AlertTriangle,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { getCurrentUser } from "@/lib/auth";
import type {
  Member, Session, Homework, ExerciseRecord,
  BodyMeasurement, PersonalLog, BenchmarkData, SessionQuality,
} from "@/lib/types";
import { getAgeGroup, getAge } from "@/lib/types";
import {
  formatShortKoreanDate, getTodayISO, getWeekStartISO, daysUntilISO,
  formatWeekRange, parseHomeworkCategory, HOMEWORK_CATEGORIES,
} from "@/lib/utils";
import type { InBodyValues } from "@/lib/inbody";
import { parseMemo } from "@/lib/workoutMemo";
import { useTactilePress } from "@/lib/tactileFeedback";
import { topExerciseNames, findExerciseOccurrences } from "@/lib/recordSearch";
import { buildSessionNumberMap } from "@/lib/sessionStatus";
import { Avatar } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { LiveRecordModal } from "@/components/trainer/LiveRecordModal";
import { TrainerWorkoutJournalHub } from "@/components/trainer/TrainerWorkoutJournalHub";
import { ResetMemberPasswordModal } from "@/components/trainer/ResetMemberPasswordModal";
import { SessionEditModal } from "@/components/trainer/SessionEditModal";
import { HeroSBDChart } from "@/components/shared/HeroSBDChart";
import { SupportCarousel } from "@/components/shared/SupportCarousel";
import { MuscleBalanceRadar } from "@/components/shared/MuscleBalanceRadar";
import { OneRMReportCard } from "@/components/shared/OneRMReportCard";
import { AnalysisInsights } from "@/components/shared/AnalysisInsights";
import { InBodyPhotoCapture } from "@/components/shared/InBodyPhotoCapture";

type AdminSegment = "info" | "workout" | "stats";

const TAB_CONFIG: { key: AdminSegment; icon: typeof User; label: string }[] = [
  { key: "info",    icon: User,     label: "정보·만료" },
  { key: "workout", icon: Dumbbell, label: "운동일지" },
  { key: "stats",   icon: Activity, label: "통계" },
];

const FEELING_LABEL: Record<string, string> = {
  full: "제대로 함",
  light: "가볍게 풀음",
  barely: "겨우 해냄",
};

export default function TrainerMemberDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<AdminSegment>("info");
  const [member, setMember] = useState<Member | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [recordsBySession, setRecordsBySession] = useState<Record<string, ExerciseRecord[]>>({});
  const [homework, setHomework] = useState<Homework[]>([]);
  const [bodyHistory, setBodyHistory] = useState<BodyMeasurement[]>([]);
  const [personalLogs, setPersonalLogs] = useState<PersonalLog[]>([]);
  const [benchmarks, setBenchmarks] = useState<BenchmarkData[]>([]);
  const [qualities, setQualities] = useState<SessionQuality[]>([]);
  const [editingSession, setEditingSession] = useState<Session | null>(null);
  const [showSessionEdit, setShowSessionEdit] = useState(false);

  const loadData = useCallback(async () => {
    const [{ data: m }, { data: s }, { data: hw }, { data: bm }, { data: pl }] =
      await Promise.all([
        supabase.from("members").select("*").eq("id", id).maybeSingle(),
        supabase.from("sessions").select("*").eq("member_id", id).order("date", { ascending: false }),
        supabase.from("homework").select("*").eq("member_id", id)
          .order("week_start", { ascending: false }).order("created_at", { ascending: true }),
        supabase.from("body_measurements").select("*").eq("member_id", id).order("measured_at", { ascending: false }),
        supabase.from("personal_logs").select("*").eq("member_id", id).order("log_date", { ascending: false }),
      ]);

    setMember(m as Member | null);
    const sessList = (s ?? []) as Session[];
    setSessions(sessList);
    setHomework((hw ?? []) as Homework[]);
    setBodyHistory((bm ?? []) as BodyMeasurement[]);
    setPersonalLogs((pl ?? []) as PersonalLog[]);

    // 벤치마크 로드 (성별/연령 확인 후)
    const memberData = m as Member | null;
    if (memberData?.gender && memberData?.birth_date) {
      const ageGroup = getAgeGroup(memberData.birth_date);
      if (ageGroup) {
        const { data: bench } = await supabase
          .from("benchmark_data")
          .select("*")
          .eq("gender", memberData.gender)
          .eq("age_group", ageGroup);
        setBenchmarks((bench ?? []) as BenchmarkData[]);
      }
    }

    // session_quality 로드
    if (sessList.length > 0) {
      const completedIds = sessList
        .filter((s) => s.status === "completed")
        .map((s) => s.id);
      if (completedIds.length > 0) {
        const { data: sq } = await supabase
          .from("session_quality")
          .select("*")
          .in("session_id", completedIds);
        setQualities((sq ?? []) as SessionQuality[]);
      }
    }

    if (sessList.length > 0) {
      const ids = sessList.map((x) => x.id);
      const { data: recs } = await supabase.from("exercise_records").select("*").in("session_id", ids);
      const grouped: Record<string, ExerciseRecord[]> = {};
      (recs ?? []).forEach((r: ExerciseRecord) => {
        if (!grouped[r.session_id]) grouped[r.session_id] = [];
        grouped[r.session_id].push(r);
      });
      setRecordsBySession(grouped);
    }
  }, [id]);

  useEffect(() => {
    getCurrentUser().then((user) => {
      if (!user || user.role !== "trainer") { router.replace("/login"); return; }
      loadData().finally(() => setLoading(false));
    });
  }, [router, loadData]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-pt-0">
        <p className="font-display text-3xl tracking-wide-3 text-volt anim-pulse">LOADING...</p>
      </div>
    );
  }
  if (!member) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-pt-0 px-6">
        <p className="text-ink-2 font-cond">회원을 찾을 수 없습니다</p>
      </div>
    );
  }

  const remaining = member.total_sessions - member.used_sessions;

  return (
    <main className="min-h-screen bg-pt-0 pb-24">
      <div className="pt-container">
        {/* 상단 헤더 */}
        <header className="px-5 pt-10 pb-2 flex items-center gap-3 safe-pt">
          <button
            onClick={() => router.back()}
            className="tap-haptic w-11 h-11 rounded-full bg-pt-3 flex items-center justify-center text-ink-1 hover:bg-pt-4 shrink-0"
          >
            <ArrowLeft size={18} />
          </button>
          <div className="flex-1 min-w-0 flex items-center gap-3">
            <Avatar name={member.name} size={44} />
            <div className="flex flex-col gap-1.5 min-w-0">
              <p className="text-[10px] text-volt font-cond font-bold tracking-wider leading-none uppercase">
                ADMIN · 회원 관리
              </p>
              <h1 className="font-display text-2xl text-ink-0 tracking-wider leading-none truncate">
                {member.name}
              </h1>
            </div>
          </div>
          {/* 잔여 세션 배지 — 탭하면 세션 수정 모달 */}
          <button
            onClick={() => setShowSessionEdit(true)}
            className="tap-haptic flex flex-col items-center gap-0.5 shrink-0 px-3 py-2 rounded-xl"
            style={{
              background: remaining <= 3 ? "rgba(255,59,59,0.10)" : "rgba(211,255,82,0.10)",
              border: `1px solid ${remaining <= 3 ? "rgba(255,59,59,0.4)" : "var(--volt-glow-2)"}`,
            }}
          >
            <p
              className="font-display leading-none tabular-nums"
              style={{
                fontSize: 22,
                color: remaining <= 3 ? "var(--danger)" : "var(--volt)",
              }}
            >
              {remaining}
            </p>
            <p className="text-[9px] font-cond text-ink-3 leading-none">잔여</p>
          </button>
        </header>

        {/* 탭 바 */}
        <div className="px-5 mt-6">
          <div
            className="flex p-1.5 gap-1 rounded-2xl"
            style={{
              background: "rgba(255,255,255,0.03)",
              border: "1px solid rgba(255,255,255,0.07)",
              boxShadow: "inset 0 1px 3px rgba(0,0,0,0.4)",
            }}
          >
            {TAB_CONFIG.map(({ key, icon: Icon, label }) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  onClick={() => setActiveTab(key)}
                  className="tap-haptic flex-1 flex flex-col items-center gap-1.5 py-3 rounded-xl transition-all"
                  style={
                    active
                      ? { background: "rgba(255,255,255,0.09)", boxShadow: "0 1px 4px rgba(0,0,0,0.6)" }
                      : {}
                  }
                >
                  <Icon size={14} style={{ color: active ? "var(--volt)" : "var(--ink-3)" }} />
                  <span className="text-[10px] font-cond font-bold leading-none" style={{ color: active ? "var(--ink-0)" : "var(--ink-3)" }}>
                    {label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 세그먼트 컨텐츠 */}
        <div className="mt-6 anim-tab-slide">
          {activeTab === "info" && (
            <HomeTab
              member={member}
              sessions={sessions}
              homework={homework}
              personalLogs={personalLogs}
              onUpdate={loadData}
            />
          )}
          {activeTab === "workout" && (
            <div className="flex flex-col gap-8">
              <WorkoutTab
                memberId={id}
                member={member}
                sessions={sessions}
                recordsBySession={recordsBySession}
                personalLogs={personalLogs}
                homework={homework}
                benchmarks={benchmarks}
                onUpdate={loadData}
                onEditSession={(s) => setEditingSession(s)}
              />
              <MissionTab member={member} homework={homework} onUpdate={loadData} />
            </div>
          )}
          {activeTab === "stats" && (
            <div className="flex flex-col gap-8">
              <StatsTab
                member={member}
                sessions={sessions}
                recordsBySession={recordsBySession}
                personalLogs={personalLogs}
                qualities={qualities}
                benchmarks={benchmarks}
              />
              <BodyTab memberId={id} bodyHistory={bodyHistory} member={member} onUpdate={loadData} />
            </div>
          )}
        </div>
      </div>

      {editingSession && (
        <LiveRecordModal
          mode={{ type: "edit", session: editingSession }}
          memberId={id}
          memberName={member.name}
          memberUsedSessions={member.used_sessions}
          memberTotalSessions={member.total_sessions}
          onClose={() => setEditingSession(null)}
          onSaved={loadData}
        />
      )}

      {showSessionEdit && (
        <SessionEditModal
          member={member}
          onClose={() => setShowSessionEdit(false)}
          onSaved={loadData}
        />
      )}
    </main>
  );
}

/* ════════════════════════════════════════════════════════════════
   TAB 1: HOME — 회원 기본 정보 + 세션 관리
   ════════════════════════════════════════════════════════════════ */
function HomeTab({
  member, sessions, homework, personalLogs, onUpdate,
}: {
  member: Member;
  sessions: Session[];
  homework: Homework[];
  personalLogs: PersonalLog[];
  onUpdate: () => void;
}) {
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [programTrack, setProgramTrack] = useState(member.program_track);
  const [savingTrack, setSavingTrack] = useState(false);
  const [startDate, setStartDate] = useState(member.start_date ?? "");
  const [endDate, setEndDate] = useState(member.membership_end_date ?? "");
  const [savingPeriod, setSavingPeriod] = useState(false);

  // member prop이 바뀌면 (onUpdate 후) local state 동기화
  useEffect(() => {
    setProgramTrack(member.program_track);
    setStartDate(member.start_date ?? "");
    setEndDate(member.membership_end_date ?? "");
  }, [member.program_track, member.start_date, member.membership_end_date]);

  const changeProgramTrack = async () => {
    if (savingTrack) return;
    const next: Member["program_track"] = programTrack === "rehab_senior" ? "strength" : "rehab_senior";
    setSavingTrack(true);
    const { error } = await supabase
      .from("members")
      .update({ program_track: next })
      .eq("id", member.id);
    setSavingTrack(false);
    if (error) { alert(`변경 실패: ${error.message}`); return; }
    setProgramTrack(next);
    onUpdate();
  };

  const savePeriod = async () => {
    setSavingPeriod(true);
    const { error } = await supabase
      .from("members")
      .update({ start_date: startDate || null, membership_end_date: endDate || null })
      .eq("id", member.id);
    setSavingPeriod(false);
    if (error) { alert(`저장 실패: ${error.message}`); return; }
    onUpdate();
  };
  const periodChanged = startDate !== (member.start_date ?? "") || endDate !== (member.membership_end_date ?? "");

  const dLeft = member.membership_end_date ? daysUntilISO(member.membership_end_date) : null;
  const expiryLabel =
    dLeft === null ? null
    : dLeft < 0 ? `만료 ${Math.abs(dLeft)}일 지남`
    : dLeft === 0 ? "오늘 만료"
    : `D-${dLeft}`;
  const expiryImminent = dLeft !== null && dLeft <= 7;

  const remaining = member.total_sessions - member.used_sessions;
  const pct = member.total_sessions > 0 ? Math.round((member.used_sessions / member.total_sessions) * 100) : 0;

  const recentCompleted = sessions
    .filter((s) => s.status === "completed")
    .slice(0, 5);

  /* 이번 주 숙제 완료율 · 최근 컨디션/불편 부위 — 잔여 횟수는 상단 헤더 배지에 항상 표시됨 */
  const thisWeekStart = getWeekStartISO();
  const weekHomework = homework.filter((h) => h.week_start === thisWeekStart);
  const weekHwDone = weekHomework.filter((h) => h.is_completed).length;
  const recentConditionLog = personalLogs.find((l) => l.memo);
  const recentCondition = recentConditionLog ? parseMemo(recentConditionLog.memo) : null;

  return (
    <div className="px-5 flex flex-col gap-7">
      {/* 회원 기본 정보 — 외곽선 없이 여백으로만 구획, 핵심 수치가 최우선 */}
      <section className="flex flex-col gap-4">
        <SectionTitle bar="volt" en="MEMBER INFO" ko="회원 기본 정보" />

        <div className="flex flex-col gap-5">
          {/* 남은 횟수 + 프로그램 트랙 — 최우선 배치 */}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-3">
              <p className="font-cond font-bold text-ink-0 text-[15px] leading-none">
                남은 횟수: <span className="text-volt tabular-nums">{remaining}</span>/{member.total_sessions} 세션
                <span className="text-ink-3 ml-1">({pct}%)</span>
              </p>
              <button
                onClick={changeProgramTrack}
                disabled={savingTrack}
                className="tap-haptic inline-flex items-center gap-1 px-2 py-1 rounded-md font-cond font-bold text-[10px] leading-none shrink-0"
                style={
                  programTrack === "rehab_senior"
                    ? { background: "rgba(255,255,255,0.06)", color: "var(--ink-2)" }
                    : { background: "rgba(211,255,82,0.1)", color: "var(--volt)" }
                }
              >
                {programTrack === "rehab_senior" ? "시니어·재활" : "근력·퍼포먼스"}
              </button>
            </div>
            <div className="progress-track" style={{ height: 5 }}>
              <div className="progress-fill" style={{ width: `${pct}%` }} />
            </div>
            {(weekHomework.length > 0 || recentCondition) && (
              <div className="flex items-center gap-3 flex-wrap text-[11px] font-cond text-ink-3 leading-none">
                {weekHomework.length > 0 && (
                  <span>
                    이번 주 숙제 <b className="text-ink-1 tabular-nums">{weekHwDone}/{weekHomework.length}</b>
                  </span>
                )}
                {recentCondition?.feeling && (
                  <span>
                    컨디션 <b className="text-ink-1">{FEELING_LABEL[recentCondition.feeling] ?? recentCondition.feeling}</b>
                  </span>
                )}
                {recentCondition && recentCondition.painAreas.length > 0 && (
                  <span style={{ color: "var(--warn)" }}>불편: {recentCondition.painAreas.join("·")}</span>
                )}
              </div>
            )}
          </div>

          {/* 생년월일 · 성별 · 목표 · 시작일 — 한 줄씩, 외곽선 없이 */}
          <div className="flex flex-col gap-2.5">
            {[
              ["생년월일", getAge(member.birth_date) ? `${member.birth_date} (만 ${getAge(member.birth_date)}세)` : member.birth_date ?? "—"],
              ["성별", member.gender === "male" ? "남성" : member.gender === "female" ? "여성" : "—"],
              ["목표", member.goal ?? "—"],
            ].map(([label, value]) => (
              <div key={label} className="flex items-center justify-between gap-3 text-sm">
                <span className="text-ink-3 font-cond shrink-0">{label}</span>
                <span className="font-cond font-semibold text-ink-0 text-right truncate">{value}</span>
              </div>
            ))}
          </div>

          {/* 수강 기간 — 시작일·만료일 함께 수정, 만료일엔 D-day/임박 표시 */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <span className="text-ink-3 font-cond text-sm shrink-0">수강 기간</span>
              {expiryLabel && (
                <span
                  className="font-cond font-bold text-[11px] leading-none"
                  style={{ color: expiryImminent ? "var(--danger)" : "var(--ink-3)" }}
                >
                  {expiryLabel}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1">
                <label className="text-[9px] font-cond text-ink-4 uppercase leading-none">시작일</label>
                <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[9px] font-cond text-ink-4 uppercase leading-none">만료일</label>
                <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
              </div>
            </div>
            {periodChanged && (
              <button
                onClick={savePeriod}
                disabled={savingPeriod}
                className="tap-haptic px-3 py-2.5 rounded-xl font-cond font-bold text-xs disabled:opacity-40"
                style={{ background: "rgba(211,255,82,0.1)", color: "var(--volt)", border: "1px solid var(--volt-glow-2)" }}
              >
                {savingPeriod ? "저장 중..." : "저장"}
              </button>
            )}
          </div>

          {member.notes && (
            <div
              className="rounded-xl p-3 border"
              style={{ background: "rgba(255,140,0,0.06)", borderColor: "rgba(255,140,0,0.25)" }}
            >
              <p className="text-[9px] font-cond font-bold text-warn uppercase tracking-wider mb-1.5 leading-none">⚠ 특이사항</p>
              <p className="text-xs text-ink-1 leading-relaxed">{member.notes}</p>
            </div>
          )}

          <button
            onClick={() => setShowResetPassword(true)}
            className="tap-haptic flex items-center justify-center gap-1.5 py-2 text-xs font-cond font-semibold text-ink-3 hover:text-ink-1 transition-colors"
          >
            <KeyRound size={12} />
            비밀번호 재설정
          </button>
        </div>
      </section>

      {showResetPassword && (
        <ResetMemberPasswordModal
          memberId={member.id}
          memberName={member.name}
          onClose={() => setShowResetPassword(false)}
        />
      )}

      {/* 최근 수업 이력 — 단일 서페이스 + 구분선 */}
      {recentCompleted.length > 0 && (
        <section className="flex flex-col gap-4">
          <SectionTitle bar="blue" en="RECENT SESSIONS" ko="최근 완료 수업" />
          <div className="rounded-2xl overflow-hidden border border-white/[0.06]" style={{ background: "#141414" }}>
            <div className="divide-y divide-white/[0.06]">
              {recentCompleted.map((s) => (
                <div key={s.id} className="flex items-center gap-3 px-4 py-3">
                  <div
                    className="w-9 h-9 rounded-full flex items-center justify-center font-display text-sm leading-none shrink-0"
                    style={{ background: "var(--pt-4)", color: "var(--ink-1)" }}
                  >
                    {s.session_number ?? "—"}
                  </div>
                  <div className="flex-1 min-w-0 flex flex-col gap-1">
                    <p className="font-cond font-bold text-ink-0 text-sm leading-none truncate">
                      {s.title || "운동 기록"}
                    </p>
                    <p className="text-[10px] font-cond text-ink-3 leading-none">
                      {formatShortKoreanDate(s.date)}
                      {s.time && <span className="ml-2">{s.time}</span>}
                    </p>
                  </div>
                  <Check size={14} className="text-volt shrink-0" />
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════
   TAB 2: WORKOUT — PT 일지 입력 + 개인 운동 모니터링
   ════════════════════════════════════════════════════════════════ */
function WorkoutTab({
  memberId, member, sessions, recordsBySession, personalLogs, homework,
  benchmarks, onUpdate, onEditSession,
}: {
  memberId: string;
  member: Member;
  sessions: Session[];
  recordsBySession: Record<string, ExerciseRecord[]>;
  personalLogs: PersonalLog[];
  homework: Homework[];
  benchmarks: BenchmarkData[];
  onUpdate: () => void;
  onEditSession: (s: Session) => void;
}) {
  const [showNewSession, setShowNewSession] = useState(false);
  const [newDate, setNewDate] = useState(getTodayISO());
  const [newTime, setNewTime] = useState("10:00");
  const [newTitle, setNewTitle] = useState("");
  const [savingSession, setSavingSession] = useState(false);
  const [completingId, setCompletingId] = useState<string | null>(null);

  const [hwItems, setHwItems] = useState(homework);
  useEffect(() => setHwItems(homework), [homework]);

  const [newHomework, setNewHomework] = useState("");
  const [newHwTag, setNewHwTag] = useState<string>(HOMEWORK_CATEGORIES[0]);
  const [savingHw, setSavingHw] = useState(false);
  const [openPastWeek, setOpenPastWeek] = useState<string | null>(null);

  /* 종목별 이력 검색 + 불편/이슈만 보기 */
  const [exerciseQuery, setExerciseQuery] = useState("");
  const [issueOnly, setIssueOnly] = useState(false);

  const thisWeekStart = getWeekStartISO();
  const weekItems = hwItems.filter((h) => h.week_start === thisWeekStart);
  const weekCompleted = weekItems.filter((h) => h.is_completed).length;

  /* 이번 주를 제외한 과거 주차별 그룹 (최신순, 조회 전용) */
  const pastHwWeeks = (() => {
    const map = new Map<string, Homework[]>();
    hwItems.forEach((h) => {
      if (h.week_start === thisWeekStart) return;
      if (!map.has(h.week_start)) map.set(h.week_start, []);
      map.get(h.week_start)!.push(h);
    });
    return [...map.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([ws, list]) => {
        const { rangeLabel, weekLabel } = formatWeekRange(ws);
        return { weekStart: ws, items: list, rangeLabel, weekLabel };
      });
  })();

  /* 출석 완료 + 세션 차감 동시 처리 */
  const completeSession = async (session: Session) => {
    if (session.status === "completed") return;
    setCompletingId(session.id);
    // 1) 세션 status → completed
    await supabase.from("sessions").update({ status: "completed" }).eq("id", session.id);
    // 2) used_sessions +1 (잔여가 있을 때만)
    if (member.used_sessions < member.total_sessions) {
      await supabase
        .from("members")
        .update({ used_sessions: member.used_sessions + 1 })
        .eq("id", member.id);
    }
    setCompletingId(null);
    onUpdate();
  };

  /* 예정된 수업(출석 처리 대기) / 완료된 운동일지 — 역할이 다르므로 섹션을 분리해서 다룸.
     예정 목록은 날짜 오름차순으로 보여주고, 그중 오늘 이후(포함) 가장 빠른 scheduled 1건만
     "다음 수업" 뱃지(회원 HOME 카드·운동일지 탭과 동일한 기준)로 구분한다 */
  const upcomingSessions = [...sessions]
    .filter((s) => s.status !== "completed")
    .sort((a, b) => a.date.localeCompare(b.date));
  const completedSessions = sessions.filter((s) => s.status === "completed");
  const sessionNumberMap = buildSessionNumberMap(sessions);
  const todayISO = getTodayISO();
  const nextSessionId =
    sessions
      .filter((s) => s.status === "scheduled" && s.date >= todayISO)
      .sort((a, b) => a.date.localeCompare(b.date))[0]?.id ?? null;

  /* 운동일지 카드 삭제 — 연결된 exercise_records까지 함께 지우고, 완료 회차였다면
     차감된 세션 1회를 복구한 뒤 전역 데이터를 갱신해 목록/캘린더/잔여 횟수에 바로 반영 */
  const deleteJournalSession = async (session: Session) => {
    const { error: deleteRecordsError } = await supabase
      .from("exercise_records")
      .delete()
      .eq("session_id", session.id);
    if (deleteRecordsError) {
      console.error("[MemberDetail] exercise_records delete failed:", deleteRecordsError);
    }

    const { error: deleteSessionError } = await supabase.from("sessions").delete().eq("id", session.id);
    if (deleteSessionError) {
      console.error("[MemberDetail] session delete failed:", deleteSessionError);
      alert(`삭제에 실패했습니다.\n${deleteSessionError.message}`);
      return;
    }

    if (session.status === "completed" && member.used_sessions > 0) {
      const { error: usedSessionsError } = await supabase
        .from("members")
        .update({ used_sessions: member.used_sessions - 1 })
        .eq("id", member.id);
      if (usedSessionsError) {
        console.error("[MemberDetail] members.used_sessions revert failed:", usedSessionsError);
      }
    }

    onUpdate();
  };

  /* 직전 회차 불러오기 — 새 수업을 만들고 가장 최근 완료 회차의 종목·중량·세트를 그대로 복사 */
  const importFromLatest = async () => {
    const latest = [...completedSessions].sort((a, b) =>
      a.date === b.date ? (b.session_number ?? 0) - (a.session_number ?? 0) : b.date.localeCompare(a.date)
    )[0];
    if (!latest) return;
    const latestRecords = recordsBySession[latest.id] ?? [];

    const { data: existing } = await supabase
      .from("sessions").select("session_number").eq("member_id", memberId)
      .order("session_number", { ascending: false }).limit(1);
    const nextNum = existing && existing.length > 0 ? (existing[0].session_number ?? 0) + 1 : 1;

    const { data: newSession } = await supabase.from("sessions").insert({
      member_id: memberId, date: getTodayISO(), status: "scheduled",
      session_number: nextNum, title: latest.title ?? null,
    }).select().single();
    if (!newSession) return;

    const validRecords = latestRecords.filter((r) => r.exercise_name.trim());
    if (validRecords.length > 0) {
      await supabase.from("exercise_records").insert(
        validRecords.map((r) => ({
          session_id: newSession.id,
          exercise_name: r.exercise_name,
          weight: r.weight,
          reps: r.reps,
          sets: r.sets,
        }))
      );
    }
    onUpdate();
    onEditSession(newSession as Session);
  };

  /* 개인 운동 모니터링 피드 — PT 기록은 운동일지(TrainerWorkoutJournalHub)에서 전담 */
  interface PersonalFeedItem { date: string; logs: PersonalLog[] }
  const personalFeed: PersonalFeedItem[] = (() => {
    const grouped = new Map<string, PersonalLog[]>();
    personalLogs.forEach((l) => {
      if (!grouped.has(l.log_date)) grouped.set(l.log_date, []);
      grouped.get(l.log_date)!.push(l);
    });
    return Array.from(grouped.entries())
      .map(([date, logs]) => ({ date, logs }))
      .sort((a, b) => b.date.localeCompare(a.date));
  })();

  /* 종목별 이력 빠른 찾기 — 최근 수행 종목 칩 + 검색어로 날짜·중량·횟수·세트만 추려보기 */
  const quickExercises = topExerciseNames(sessions, recordsBySession, personalLogs);
  const exerciseMatches = exerciseQuery.trim()
    ? findExerciseOccurrences(exerciseQuery, sessions, recordsBySession, personalLogs)
    : [];

  /* 불편·문제 발생 이력 빠른 찾기 — 트레이너는 비공개 메모·케어 내역까지 함께 조회 */
  type IssueItem = { date: string; label: string; snippet: string; private: boolean };
  const issueItems: IssueItem[] = (() => {
    const out: IssueItem[] = [];
    sessions.filter((s) => s.status === "completed").forEach((s) => {
      if (s.private_note) out.push({ date: s.date, label: "PT 비공개 특이사항", snippet: s.private_note, private: true });
      if (s.care_note) out.push({ date: s.date, label: "PT 케어 내역", snippet: s.care_note, private: true });
      if (s.feedback) out.push({ date: s.date, label: "PT 피드백", snippet: s.feedback, private: false });
    });
    const byDate = new Map<string, PersonalLog[]>();
    personalLogs.forEach((l) => {
      if (!byDate.has(l.log_date)) byDate.set(l.log_date, []);
      byDate.get(l.log_date)!.push(l);
    });
    byDate.forEach((logs, date) => {
      const areas = new Set<string>();
      logs.forEach((l) => parseMemo(l.memo).painAreas.forEach((a) => areas.add(a)));
      if (areas.size > 0) out.push({ date, label: "개인 운동 불편", snippet: [...areas].join("·"), private: false });
    });
    return out.sort((a, b) => b.date.localeCompare(a.date));
  })();

  const addSession = async () => {
    setSavingSession(true);
    const { data: existing } = await supabase
      .from("sessions").select("session_number").eq("member_id", memberId)
      .order("session_number", { ascending: false }).limit(1);
    const nextNum = existing && existing.length > 0 ? (existing[0].session_number ?? 0) + 1 : 1;
    await supabase.from("sessions").insert({
      member_id: memberId, date: newDate, time: newTime,
      title: newTitle.trim() || null, status: "scheduled", session_number: nextNum,
    });
    setSavingSession(false);
    setShowNewSession(false);
    setNewTitle("");
    onUpdate();
  };

  const addHomework = async () => {
    if (!newHomework.trim()) return;
    setSavingHw(true);
    const content = `[${newHwTag}] ${newHomework.trim()}`;
    await supabase.from("homework").insert({
      member_id: memberId, week_start: thisWeekStart,
      content, is_completed: false,
    });
    setSavingHw(false);
    setNewHomework("");
    onUpdate();
  };

  const removeHomework = async (hwId: string) => {
    setHwItems((prev) => prev.filter((h) => h.id !== hwId));
    await supabase.from("homework").delete().eq("id", hwId);
    onUpdate();
  };

  /* 회원이 깜빡했을 때 트레이너가 대신 체크/해제 */
  const toggleHomework = async (hw: Homework) => {
    setHwItems((prev) =>
      prev.map((h) => (h.id === hw.id ? { ...h, is_completed: !h.is_completed } : h))
    );
    await supabase.from("homework").update({ is_completed: !hw.is_completed }).eq("id", hw.id);
    onUpdate();
  };

  /* 항목 문구 바로 수정 — 카테고리 태그는 그대로 두고 본문만 교체 */
  const editHomeworkText = (hwId: string, newText: string) => {
    setHwItems((prev) =>
      prev.map((h) => {
        if (h.id !== hwId) return h;
        const { category } = parseHomeworkCategory(h.content);
        return { ...h, content: category ? `[${category}] ${newText}` : newText };
      })
    );
  };

  const commitHomeworkText = async (hwId: string) => {
    const hw = hwItems.find((h) => h.id === hwId);
    if (!hw) return;
    await supabase.from("homework").update({ content: hw.content }).eq("id", hwId);
    onUpdate();
  };

  return (
    <div className="px-5 flex flex-col gap-7">
      {/* 종목·이슈 이력 검색 */}
      <section className="flex flex-col gap-3">
        <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 17 }}>
          기록 검색
        </h2>
        <div className="relative">
          <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-4" />
          <input
            type="text"
            value={exerciseQuery}
            onChange={(e) => setExerciseQuery(e.target.value)}
            placeholder="종목명으로 검색 (예: 스쿼트)"
            className="pt-input w-full"
            style={{ paddingLeft: 36 }}
          />
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5" style={{ scrollbarWidth: "none" }}>
          {quickExercises.map((name) => (
            <button
              key={name}
              onClick={() => setExerciseQuery((q) => (q === name ? "" : name))}
              className="tap-haptic px-2.5 py-1 rounded-full font-cond font-bold text-[11px] leading-none shrink-0 transition-colors"
              style={
                exerciseQuery === name
                  ? { background: "rgba(211,255,82,0.1)", color: "var(--volt)", border: "1px solid var(--volt-glow-2)" }
                  : { background: "transparent", color: "var(--ink-3)", border: "1px solid var(--pt-5)" }
              }
            >
              {name}
            </button>
          ))}
          <button
            onClick={() => setIssueOnly((v) => !v)}
            className="tap-haptic flex items-center gap-1 px-2.5 py-1 rounded-full font-cond font-bold text-[11px] leading-none shrink-0 transition-colors"
            style={
              issueOnly
                ? { background: "rgba(255,59,59,0.12)", color: "var(--danger)", border: "1px solid rgba(255,59,59,0.3)" }
                : { background: "transparent", color: "var(--ink-3)", border: "1px solid var(--pt-5)" }
            }
          >
            <AlertTriangle size={11} /> 불편/이슈만
          </button>
        </div>

        {exerciseQuery.trim() && (
          <div className="rounded-2xl overflow-hidden border border-white/[0.06]" style={{ background: "#141414" }}>
            {exerciseMatches.length === 0 ? (
              <p className="text-center py-6 text-ink-3 font-cond text-sm">&ldquo;{exerciseQuery}&rdquo; 기록이 없습니다</p>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {exerciseMatches.map((m, i) => (
                  <div key={i} className="flex items-center gap-3 px-4 py-2.5">
                    <span className="font-cond text-ink-3 text-[11px] tabular-nums shrink-0">
                      {formatShortKoreanDate(m.date)}
                    </span>
                    <span
                      className="px-1.5 py-0.5 rounded-md font-cond font-bold text-[9px] leading-none shrink-0"
                      style={m.source === "pt" ? { background: "rgba(211,255,82,0.12)", color: "var(--volt)" } : { background: "rgba(91,168,255,0.12)", color: "#5BA8FF" }}
                    >
                      {m.source === "pt" ? "PT" : "개인"}
                    </span>
                    <p className="flex-1 min-w-0 text-sm font-cond font-semibold text-ink-0 truncate">{m.exerciseName}</p>
                    <span className="font-mono-num text-ink-2 tabular-nums shrink-0" style={{ fontSize: 12 }}>
                      {m.weight ? `${m.weight}kg × ` : ""}{m.reps ?? 0}회 × {m.sets ?? 0}세트
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {issueOnly && (
          <div className="rounded-2xl overflow-hidden border border-white/[0.06]" style={{ background: "#141414" }}>
            {issueItems.length === 0 ? (
              <p className="text-center py-6 text-ink-3 font-cond text-sm">불편·특이사항 기록이 없습니다</p>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {issueItems.map((it, i) => (
                  <div key={i} className="flex items-start gap-3 px-4 py-2.5">
                    <span className="font-cond text-ink-3 text-[11px] tabular-nums shrink-0 pt-0.5">
                      {formatShortKoreanDate(it.date)}
                    </span>
                    <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                      <span
                        className="w-fit px-1.5 py-0.5 rounded-md font-cond font-bold text-[9px] leading-none"
                        style={it.private ? { background: "rgba(255,255,255,0.06)", color: "var(--ink-2)" } : { background: "rgba(211,255,82,0.12)", color: "var(--volt)" }}
                      >
                        {it.label}
                      </span>
                      <p className="text-xs text-ink-1 leading-relaxed truncate">{it.snippet}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 예정된 수업 — 출석 처리 전까지의 일정 관리 */}
      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 17 }}>
            예정된 수업
          </h2>
          <button
            onClick={() => setShowNewSession((v) => !v)}
            className="tap-haptic flex items-center gap-1 px-3 py-1.5 rounded-full font-cond font-bold text-[11px] leading-none shrink-0"
            style={{ background: "rgba(211,255,82,0.1)", color: "var(--volt)", border: "1px solid var(--volt-glow-2)" }}
          >
            <Plus size={13} strokeWidth={3} />
            {showNewSession ? "취소" : "새 수업"}
          </button>
        </div>

        {showNewSession && (
          <div className="pt-card flex flex-col gap-4 anim-fade-slide" style={{ padding: 20 }}>
            <p className="text-[10px] font-cond text-volt uppercase tracking-wider leading-none">새 수업 등록</p>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-2">
                <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">날짜</label>
                <Input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} />
              </div>
              <div className="flex flex-col gap-2">
                <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">시간</label>
                <Input type="time" value={newTime} onChange={(e) => setNewTime(e.target.value)} />
              </div>
            </div>
            <Input placeholder="수업 제목 (예: 스쿼트 집중의 날)" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
            <button onClick={addSession} disabled={savingSession} className="btn-volt" style={{ minHeight: 48 }}>
              {savingSession ? "추가 중..." : "수업 추가"}
            </button>
          </div>
        )}

        {/* 예정/결석 세션 목록 — 한 줄 압축 행 (완료된 회차는 아래 운동일지에서 다룸) */}
        {upcomingSessions.length === 0 ? (
          <p className="text-ink-3 text-sm font-cond text-center py-4">예정된 수업이 없습니다</p>
        ) : (
        <div className="rounded-2xl overflow-hidden border border-white/[0.06]" style={{ background: "#141414" }}>
          <div className="divide-y divide-white/[0.06]">
            {upcomingSessions.map((s) => (
                <div key={s.id} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="font-cond font-bold text-ink-4 text-[10px] tabular-nums shrink-0">
                    #{s.session_number ?? "–"}
                  </span>
                  <span className="font-cond text-ink-3 text-[11px] tabular-nums shrink-0">
                    {formatShortKoreanDate(s.date)}
                  </span>
                  <p className="flex-1 min-w-0 text-sm font-cond font-semibold text-ink-0 truncate">
                    {s.title || "제목 없음"}
                    <span className={s.id === nextSessionId ? "text-volt font-normal" : "text-ink-3 font-normal"}>
                      {" "}· {s.status === "cancelled" ? "결석" : s.id === nextSessionId ? "다음 수업" : "예정"}
                    </span>
                  </p>

                  {/* 예정 → 출석 완료 아이콘 버튼 / 결석 → 작은 표시 */}
                  {s.status === "scheduled" ? (
                    <button
                      onClick={() => completeSession(s)}
                      disabled={completingId === s.id}
                      title="출석 완료"
                      className="tap-haptic w-7 h-7 rounded-full flex items-center justify-center shrink-0"
                      style={{ background: "rgba(211,255,82,0.12)", color: "var(--volt)" }}
                    >
                      {completingId === s.id
                        ? <Loader2 size={13} className="animate-spin" />
                        : <Check size={14} strokeWidth={3} />}
                    </button>
                  ) : (
                    <XIcon size={14} className="text-ink-4 shrink-0" />
                  )}

                  <button
                    onClick={() => onEditSession(s)}
                    className="tap-haptic w-7 h-7 rounded-lg flex items-center justify-center text-ink-3 hover:text-ink-1 hover:bg-pt-3 shrink-0"
                    title="운동 기록 입력/수정"
                  >
                    <Dumbbell size={13} />
                  </button>
                </div>
            ))}
          </div>
        </div>
        )}
      </section>

      {/* 운동일지 — 완료된 회차, 최신 회차 상단 정렬, 종목별 상세 전체 펼침 */}
      <section className="flex flex-col gap-4">
        <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 17 }}>
          운동일지
        </h2>
        <TrainerWorkoutJournalHub
          sessions={completedSessions}
          recordsBySession={recordsBySession}
          sessionNumberMap={sessionNumberMap}
          onCreateNew={() => setShowNewSession(true)}
          onImportFromLatest={importFromLatest}
          onEditSession={onEditSession}
          onDeleteSession={deleteJournalSession}
        />
      </section>

      {/* 숙제 관리 */}
      <section className="flex flex-col gap-4">
        <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 17 }}>
          이주의 숙제 관리
        </h2>

        {/* 상단 결론 요약 */}
        <div className="pt-card flex items-center justify-between" style={{ padding: 20 }}>
          <div>
            <p className="text-[10px] font-cond text-ink-3 mb-1">이번 주 배정 숙제</p>
            <p className="font-display text-ink-0 leading-none" style={{ fontSize: 18 }}>
              총 <span className="text-volt tabular-nums">{weekItems.length}개</span> 숙제 운영 중
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] font-cond text-ink-3 mb-1">회원 수행 현황</p>
            <p className="font-cond font-bold text-ink-0 text-sm tabular-nums">
              {weekCompleted}/{weekItems.length} 완료
            </p>
          </div>
        </div>

        {/* 새 숙제 추가 폼 */}
        <div className="pt-card flex flex-col gap-3" style={{ padding: 16 }}>
          <div className="flex gap-1.5 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" }}>
            {HOMEWORK_CATEGORIES.map((tag) => {
              const active = newHwTag === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setNewHwTag(tag)}
                  className="tap-haptic px-3 py-1.5 rounded-xl text-xs font-cond font-bold shrink-0 transition-colors"
                  style={
                    active
                      ? { background: "var(--volt)", color: "#000" }
                      : { background: "var(--pt-3)", border: "1px solid var(--pt-5)", color: "var(--ink-2)" }
                  }
                >
                  {tag}
                </button>
              );
            })}
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={newHomework}
              onChange={(e) => setNewHomework(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addHomework()}
              placeholder="이번 주 숙제 내용을 한 줄로 입력하세요"
              className="pt-input flex-1"
            />
            <button
              onClick={addHomework}
              disabled={savingHw}
              className="tap-haptic btn-volt shrink-0"
              style={{ minHeight: 48, padding: "0 16px" }}
            >
              <Plus size={16} strokeWidth={3} />
              추가
            </button>
          </div>
        </div>

        {/* 배정된 이주의 숙제 — 문구 바로 수정 가능 */}
        <div className="flex items-center justify-between px-1">
          <span className="text-[10px] font-cond text-ink-3">항목 문구 바로 수정 가능</span>
        </div>

        {weekItems.length === 0 ? (
          <p className="text-ink-3 text-sm font-cond text-center py-4">
            이번 주 숙제가 없습니다
          </p>
        ) : (
          <div className="pt-card flex flex-col" style={{ padding: 0 }}>
            {weekItems.map((h, idx) => {
              const { category, text } = parseHomeworkCategory(h.content);
              return (
                <div
                  key={h.id}
                  className="flex items-center gap-3 p-4"
                  style={
                    idx < weekItems.length - 1
                      ? { borderBottom: "1px solid rgba(255,255,255,0.06)" }
                      : undefined
                  }
                >
                  <button
                    onClick={() => toggleHomework(h)}
                    title={h.is_completed ? "완료 취소" : "완료로 표시 (회원이 깜빡했을 때 대신 체크)"}
                    className="tap-haptic shrink-0"
                  >
                    {h.is_completed ? (
                      <CheckCircle2 size={16} className="text-volt" />
                    ) : (
                      <Circle size={16} className="text-ink-4" />
                    )}
                  </button>
                  <div className="flex-1 min-w-0 flex flex-col gap-1">
                    {category && (
                      <span
                        className="inline-block w-fit text-[9px] font-cond font-bold uppercase tracking-wider px-1.5 py-0.5 rounded leading-none"
                        style={{ background: "rgba(255,255,255,0.06)", color: "var(--ink-3)" }}
                      >
                        {category}
                      </span>
                    )}
                    <input
                      type="text"
                      value={text}
                      onChange={(e) => editHomeworkText(h.id, e.target.value)}
                      onBlur={() => commitHomeworkText(h.id)}
                      className={`w-full bg-transparent text-sm font-cond font-semibold outline-none focus:bg-pt-2 focus:px-2 focus:py-1 rounded-lg transition-all ${
                        h.is_completed ? "text-ink-3 line-through" : "text-ink-0"
                      }`}
                    />
                  </div>
                  <button
                    onClick={() => removeHomework(h.id)}
                    aria-label="숙제 삭제"
                    className="tap-haptic w-8 h-8 flex items-center justify-center text-ink-3 hover:text-danger shrink-0"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* 지난 주차 수행 기록 (조회 전용) */}
        {pastHwWeeks.length > 0 && (
          <div className="flex flex-col gap-3 mt-2">
            <p className="text-[10px] font-cond text-ink-3 uppercase tracking-wider">지난 주차 수행 기록</p>
            <div className="pt-card flex flex-col" style={{ padding: 0 }}>
              {pastHwWeeks.map((week, idx) => {
                const done = week.items.filter((h) => h.is_completed).length;
                const total = week.items.length;
                const is100 = total > 0 && done === total;
                const isOpen = openPastWeek === week.weekStart;
                return (
                  <div
                    key={week.weekStart}
                    style={
                      idx < pastHwWeeks.length - 1
                        ? { borderBottom: "1px solid rgba(255,255,255,0.06)" }
                        : undefined
                    }
                  >
                    <button
                      type="button"
                      onClick={() => setOpenPastWeek(isOpen ? null : week.weekStart)}
                      className="tap-haptic w-full px-4 py-3.5 flex items-center justify-between text-left"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-cond font-bold text-ink-0">{week.weekLabel}</p>
                        <p className="text-[10px] font-cond text-ink-3 tabular-nums">{week.rangeLabel}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className="text-sm font-cond font-bold tabular-nums"
                          style={{ color: is100 ? "var(--volt)" : "var(--ink-2)" }}
                        >
                          {done}/{total} 완료
                        </span>
                        {isOpen ? (
                          <ChevronUp size={16} className="text-ink-3" />
                        ) : (
                          <ChevronDown size={16} className="text-ink-3" />
                        )}
                      </div>
                    </button>
                    {isOpen && (
                      <div
                        className="px-4 pb-3.5 pt-1 flex flex-col gap-1.5"
                        style={{ background: "rgba(0,0,0,0.3)" }}
                      >
                        {week.items.map((h) => {
                          const { category, text } = parseHomeworkCategory(h.content);
                          return (
                            <div key={h.id} className="flex items-center justify-between gap-3 text-xs py-1.5">
                              <span className={h.is_completed ? "text-ink-1" : "text-ink-4"}>
                                {category && <span className="text-ink-4 mr-1">[{category}]</span>}
                                {text}
                              </span>
                              <span
                                className="font-cond font-bold shrink-0"
                                style={{ color: h.is_completed ? "var(--volt)" : "var(--ink-4)" }}
                              >
                                {h.is_completed ? "완료" : "미완료"}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* 개인 운동 모니터링 피드 — PT 기록은 위 운동일지에서 다루므로 회원 자율 기록만 */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 17 }}>
            개인 운동 모니터링 피드
          </h2>
          <p className="text-[11px] font-cond text-ink-3 leading-none">
            회원이 스스로 기록한 개인 운동을 모아보는 조회 전용 피드예요
          </p>
        </div>

        {personalFeed.length === 0 ? (
          <div className="pt-card text-center py-8">
            <p className="text-ink-3 font-cond text-sm">개인 운동 기록이 없습니다</p>
          </div>
        ) : (
          <div className="rounded-2xl overflow-hidden border border-white/[0.06] divide-y divide-white/[0.06]" style={{ background: "#141414" }}>
            {personalFeed.map((item, i) => (
              <FeedCard
                key={`personal-${item.date}-${i}`}
                type="personal"
                date={item.date}
                title={item.logs[0]?.workout_memo || "개인 운동"}
                subtitle={`${item.logs.length}종목`}
                records={item.logs.map((l) => ({
                  label: l.exercise_name,
                  detail: `${l.sets ?? 0}세트 × ${l.reps ?? 0}회`,
                }))}
                rpe={(() => {
                  const m = item.logs[0]?.memo?.match(/RPE (\d+)/);
                  return m ? parseInt(m[1]) : null;
                })()}
                condScore={item.logs[0]?.condition_score ?? null}
              />
            ))}
          </div>
        )}
      </section>

    </div>
  );
}

/* ════════════════════════════════════════════════════════════════
   TAB 3: STATS — 출석·숙제·컨디션 분석 + 근력 성장 대시보드
   (program_track에 따라 우선순위를 바꿔 보여줌: rehab_senior는 출석·숙제·
   컨디션 요약이 먼저, strength는 근력 대시보드가 먼저)
   ════════════════════════════════════════════════════════════════ */
function StatsTab({
  member, sessions, recordsBySession, personalLogs, qualities, benchmarks,
}: {
  member: Member;
  sessions: Session[];
  recordsBySession: Record<string, ExerciseRecord[]>;
  personalLogs: PersonalLog[];
  qualities: SessionQuality[];
  benchmarks: BenchmarkData[];
}) {
  const isRehabSenior = member.program_track === "rehab_senior";

  const analysisSection = (
    <section className="flex flex-col gap-6">
      <SectionTitle bar="none" en="ATTENDANCE & ANALYSIS" ko="출석 및 활동 분석" />
      <AnalysisInsights
        member={member}
        sessions={sessions}
        recordsBySession={recordsBySession}
        personalLogs={personalLogs}
      />
    </section>
  );

  const strengthSection = sessions.some((s) => s.status === "completed") && (
    <section className="flex flex-col gap-6">
      <SectionTitle bar="none" en="STRENGTH DASHBOARD" ko="회원 근력 성장 전체 현황" />

      {/* ① 밸런스 레이더 */}
      <div
        className="rounded-2xl overflow-hidden"
        style={{ background: "var(--pt-1)", border: "1px solid var(--pt-5)", padding: 16 }}
      >
        <MuscleBalanceRadar
          sessions={sessions}
          recordsBySession={recordsBySession}
          qualities={qualities}
        />
      </div>

      {/* ② 1RM 리포트 카드 (성별별 3대) */}
      {(() => {
        const SBD = member.gender === "female"
          ? ["스쿼트", "데드리프트", "숄더프레스"]
          : ["스쿼트", "데드리프트", "벤치프레스"];
        return (
          <div className="flex flex-col gap-3">
            <p className="text-[10px] font-cond text-ink-3 uppercase tracking-wider leading-none">
              1RM 리포트 (Brzycki 공식)
            </p>
            {SBD.map((name) => (
              <OneRMReportCard
                key={name}
                exerciseName={name}
                sessions={sessions}
                recordsBySession={recordsBySession}
                startDate={member.session_start_date}
              />
            ))}
          </div>
        );
      })()}

      {/* ③ Hero SBD 차트 */}
      <div
        className="rounded-2xl overflow-hidden"
        style={{ background: "var(--pt-1)", border: "1px solid var(--pt-5)" }}
      >
        <HeroSBDChart
          sessions={sessions}
          recordsBySession={recordsBySession}
          benchmarks={benchmarks}
          gender={member.gender}
        />
      </div>

      {/* ④ 보조 종목 캐러셀 */}
      <div
        className="rounded-2xl overflow-hidden"
        style={{ background: "var(--pt-1)", border: "1px solid var(--pt-5)", padding: 16 }}
      >
        <SupportCarousel
          sessions={sessions}
          recordsBySession={recordsBySession}
          excludeNames={
            member.gender === "female"
              ? ["스쿼트", "데드리프트", "숄더프레스"]
              : ["스쿼트", "데드리프트", "벤치프레스"]
          }
        />
      </div>
    </section>
  );

  return (
    <div className="px-5 flex flex-col gap-7">
      {isRehabSenior ? (
        <>
          {analysisSection}
          {strengthSection}
        </>
      ) : (
        <>
          {strengthSection}
          {analysisSection}
        </>
      )}
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════
   TAB 3: MISSION — 트레이너 소견 + 주간 미션
   ════════════════════════════════════════════════════════════════ */
function MissionTab({
  member, homework, onUpdate,
}: {
  member: Member;
  homework: Homework[];
  onUpdate: () => void;
}) {
  const [assessment, setAssessment] = useState(member.trainer_assessment ?? "");
  const [mission, setMission] = useState(member.weekly_mission ?? "");
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [assessmentOpen, setAssessmentOpen] = useState(false);
  const [missionOpen, setMissionOpen] = useState(false);

  // member prop이 바뀌면 폼 값 동기화
  useEffect(() => {
    setAssessment(member.trainer_assessment ?? "");
    setMission(member.weekly_mission ?? "");
  }, [member.trainer_assessment, member.weekly_mission]);

  const save = async () => {
    if (!assessment.trim() && !mission.trim()) return;
    setSaving(true);
    const { error } = await supabase
      .from("members")
      .update({
        trainer_assessment: assessment.trim() || null,
        weekly_mission: mission.trim() || null,
      })
      .eq("id", member.id);
    setSaving(false);
    if (error) { alert(`저장 실패: ${error.message}`); return; }
    setSavedFlash(true);
    setTimeout(() => setSavedFlash(false), 2500);
    onUpdate();
  };

  const thisWeekHomework = homework.filter((h) => h.week_start === getWeekStartISO());
  const completedCount = thisWeekHomework.filter((h) => h.is_completed).length;

  /* 회원이 깜빡했을 때 트레이너가 대신 체크/해제 */
  const toggleHomework = async (hw: Homework) => {
    await supabase.from("homework").update({ is_completed: !hw.is_completed }).eq("id", hw.id);
    onUpdate();
  };

  const savePress = useTactilePress({ tier: "complete", pressScale: 0.975, onPress: save, disabled: saving });

  return (
    <div className="px-5 flex flex-col gap-7">
      {/* 재활 소견 — 접기/펼치기 */}
      <section className="flex flex-col gap-3">
        <button
          onClick={() => setAssessmentOpen((v) => !v)}
          className="tap-haptic flex items-center justify-between gap-3 w-full text-left"
        >
          <SectionTitle bar="volt" en="TRAINER ASSESSMENT" ko="재활 안정성 소견" />
          {assessmentOpen ? <ChevronUp size={16} className="text-ink-3 shrink-0" /> : <ChevronDown size={16} className="text-ink-3 shrink-0" />}
        </button>
        {!assessmentOpen && (
          <p className="text-xs text-ink-3 leading-relaxed truncate pl-5">
            {assessment || "탭해서 작성하기"}
          </p>
        )}
        {assessmentOpen && (
          <div className="flex flex-col gap-3 anim-fade-slide">
            <p className="text-[10px] font-cond text-ink-3 leading-relaxed">
              현재는 회원 화면에 표시되지 않는 내부 기록용 메모입니다
            </p>
            <textarea
              value={assessment}
              onChange={(e) => setAssessment(e.target.value)}
              placeholder="예: 요추 안정성 향상 중. 스쿼트 시 골반 틸팅 감소 확인..."
              className="pt-input"
              style={{ minHeight: 110, resize: "vertical", lineHeight: 1.7, paddingTop: 14 }}
            />
          </div>
        )}
      </section>

      {/* 이번 주 핵심 미션 — 접기/펼치기 */}
      <section className="flex flex-col gap-3">
        <button
          onClick={() => setMissionOpen((v) => !v)}
          className="tap-haptic flex items-center justify-between gap-3 w-full text-left"
        >
          <SectionTitle bar="blue" en="WEEKLY MISSION" ko="이번 주 핵심 미션" />
          {missionOpen ? <ChevronUp size={16} className="text-ink-3 shrink-0" /> : <ChevronDown size={16} className="text-ink-3 shrink-0" />}
        </button>
        {!missionOpen && (
          <p className="text-xs text-ink-3 leading-relaxed truncate pl-5">
            {mission || "탭해서 작성하기"}
          </p>
        )}
        {missionOpen && (
          <div className="anim-fade-slide">
            <textarea
              value={mission}
              onChange={(e) => setMission(e.target.value)}
              placeholder="예: 스쿼트 복압 유지 3초 버티기 + 수면 7시간 이상"
              className="pt-input"
              style={{ minHeight: 80, resize: "vertical", lineHeight: 1.7, paddingTop: 14 }}
            />
          </div>
        )}
      </section>

      {/* 저장 버튼 — 맑은 틴트 그라데이션 + 스프링 프레스 */}
      <button
        {...savePress.handlers}
        className="rounded-2xl flex items-center justify-center gap-2.5 font-display tracking-wider"
        style={{
          ...savePress.tactileStyle,
          minHeight: 60, fontSize: 16,
          background: savedFlash
            ? "linear-gradient(135deg, rgba(74,222,128,0.20) 0%, rgba(74,222,128,0.07) 100%)"
            : "linear-gradient(135deg, rgba(211,255,82,0.15) 0%, rgba(211,255,82,0.05) 100%)",
          border: `1px solid ${savedFlash ? "rgba(74,222,128,0.35)" : "rgba(211,255,82,0.35)"}`,
          color: savedFlash ? "#4ade80" : "var(--volt)",
        }}
      >
        {saving ? (
          <Loader2 size={18} className="animate-spin" />
        ) : savedFlash ? (
          <CheckCircle2 size={18} strokeWidth={2.5} />
        ) : (
          <Save size={18} strokeWidth={2.5} />
        )}
        {saving ? "저장 중..." : savedFlash ? "✓ 저장됨! 회원 앱에 즉시 반영" : "소견 & 미션 저장"}
      </button>

      {/* 숙제 완료 현황 (이번 주) */}
      {thisWeekHomework.length > 0 && (
        <section className="flex flex-col gap-4">
          <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 17 }}>
            이번 주 숙제 완료 현황
          </h2>
          <div className="pt-card flex flex-col gap-3" style={{ padding: 20 }}>
            <div className="flex items-center justify-between">
              <p className="font-display text-volt leading-none" style={{ fontSize: 28 }}>
                {completedCount}
                <span className="text-ink-3 text-base ml-1">/ {thisWeekHomework.length}</span>
              </p>
              <span className="text-xs font-cond text-ink-2">
                {Math.round((completedCount / thisWeekHomework.length) * 100)}% 완료
              </span>
            </div>
            {thisWeekHomework.map((h) => {
              const { category, text } = parseHomeworkCategory(h.content);
              return (
                <div key={h.id} className="flex items-center gap-3 py-2 border-b border-pt-5 last:border-0">
                  <button
                    onClick={() => toggleHomework(h)}
                    title={h.is_completed ? "완료 취소" : "완료로 표시 (회원이 깜빡했을 때 대신 체크)"}
                    className={`tap-haptic w-5 h-5 rounded-full flex items-center justify-center shrink-0 border-2 transition-all ${
                      h.is_completed ? "border-volt bg-volt" : "border-pt-6 bg-transparent"
                    }`}
                  >
                    {h.is_completed && <Check size={11} strokeWidth={3} color="#000" />}
                  </button>
                  <span className={`text-sm font-cond leading-relaxed flex-1 ${h.is_completed ? "text-ink-3 line-through" : "text-ink-0"}`}>
                    {category && <span className="text-ink-4 mr-1">[{category}]</span>}
                    {text}
                  </span>
                  {h.is_completed && <CheckCircle2 size={13} className="text-volt shrink-0" />}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════
   TAB 4: BODY — 인바디 입력 + 이력
   ════════════════════════════════════════════════════════════════ */
function BodyTab({
  memberId, bodyHistory, member, onUpdate,
}: {
  memberId: string;
  bodyHistory: BodyMeasurement[];
  member: Member;
  onUpdate: () => void;
}) {
  const emptyForm = {
    measured_at: getTodayISO(),
    weight_kg: "", skeletal_muscle_kg: "", body_fat_kg: "",
    body_fat_pct: "", whr: "", bmr_kcal: "", note: "",
  };
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const save = async () => {
    setSaving(true);
    const payload = {
      member_id: memberId,
      measured_at: form.measured_at || getTodayISO(),
      weight_kg: form.weight_kg ? Number(form.weight_kg) : null,
      skeletal_muscle_kg: form.skeletal_muscle_kg ? Number(form.skeletal_muscle_kg) : null,
      body_fat_kg: form.body_fat_kg ? Number(form.body_fat_kg) : null,
      body_fat_pct: form.body_fat_pct ? Number(form.body_fat_pct) : null,
      whr: form.whr ? Number(form.whr) : null,
      bmr_kcal: form.bmr_kcal ? Number(form.bmr_kcal) : null,
      note: form.note.trim() || null,
    };
    const { error } = editingId
      ? await supabase.from("body_measurements").update(payload).eq("id", editingId)
      : await supabase.from("body_measurements").insert(payload);
    setSaving(false);
    if (error) { alert(`저장 실패: ${error.message}`); return; }
    setSavedFlash(true);
    setTimeout(() => setSavedFlash(false), 2500);
    setForm(emptyForm);
    setEditingId(null);
    onUpdate();
  };

  const loadForEdit = (b: BodyMeasurement) => {
    setEditingId(b.id);
    setForm({
      measured_at: b.measured_at,
      weight_kg: b.weight_kg?.toString() ?? "",
      skeletal_muscle_kg: b.skeletal_muscle_kg?.toString() ?? "",
      body_fat_kg: b.body_fat_kg?.toString() ?? "",
      body_fat_pct: b.body_fat_pct?.toString() ?? "",
      whr: b.whr?.toString() ?? "",
      bmr_kcal: b.bmr_kcal?.toString() ?? "",
      note: b.note ?? "",
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setForm(emptyForm);
  };

  const deleteMeasurement = async (id: string) => {
    if (!confirm("이 인바디 기록을 삭제할까요?")) return;
    await supabase.from("body_measurements").delete().eq("id", id);
    if (editingId === id) cancelEdit();
    onUpdate();
  };

  /** 트레이너는 body_measurements 전체 접근 권한이 있으므로 직접 insert */
  const saveFromPhoto = async (values: InBodyValues) => {
    const { error } = await supabase.from("body_measurements").insert({
      member_id: memberId,
      measured_at: values.measured_at || getTodayISO(),
      weight_kg: values.weight_kg,
      skeletal_muscle_kg: values.skeletal_muscle_kg,
      body_fat_kg: values.body_fat_kg,
      body_fat_pct: values.body_fat_pct,
      whr: values.whr,
      bmr_kcal: values.bmr_kcal,
      note: "트레이너가 사진으로 기록",
    });
    if (error) return { error: error.message };
    return {};
  };

  const latest = bodyHistory[0] ?? null;
  const ageGroup = getAgeGroup(member.birth_date);
  const gender = member.gender ?? "male";

  // ACSM 기준 (Good 등급 기준값 표시용)
  const ACSM_GOOD = {
    male:   { fat: 22, smm: 35 },
    female: { fat: 28, smm: 23 },
  }[gender];

  return (
    <div className="px-5 flex flex-col gap-7">
      {/* 사진으로 기록하기 */}
      <section className="flex flex-col gap-4">
        <SectionTitle bar="volt" en="PHOTO SCAN" ko="인바디 결과지 사진으로 기록" />
        <InBodyPhotoCapture onSave={saveFromPhoto} onSaved={onUpdate} label="사진으로 기록하기" />
      </section>

      {/* 입력 폼 */}
      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <SectionTitle bar="volt" en="NEW MEASUREMENT" ko={editingId ? "인바디 수치 수정" : "인바디 수치 직접 입력"} />
          {editingId && (
            <button
              onClick={cancelEdit}
              className="tap-haptic flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-cond font-bold text-ink-3 shrink-0"
              style={{ background: "var(--pt-3)" }}
            >
              <XIcon size={11} />
              취소
            </button>
          )}
        </div>
        <div className="pt-card flex flex-col gap-5" style={{ padding: 22 }}>
          <div className="flex flex-col gap-2">
            <label className="text-[9px] font-cond text-ink-3 uppercase tracking-wider leading-none">측정 날짜</label>
            <div className="relative">
              <Input
                type="date"
                value={form.measured_at}
                onChange={(e) => setForm((f) => ({ ...f, measured_at: e.target.value }))}
                style={{ paddingRight: 40 }}
              />
              <CalendarDays size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-ink-3 pointer-events-none" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {([
              ["체중", "weight_kg", "kg"],
              ["골격근량", "skeletal_muscle_kg", "kg"],
              ["체지방량", "body_fat_kg", "kg"],
              ["체지방률", "body_fat_pct", "%"],
              ["WHR (복부지방률)", "whr", ""],
              ["기초대사량 BMR", "bmr_kcal", "kcal"],
            ] as const).map(([label, key, unit]) => (
              <div key={key} className="flex flex-col gap-2">
                <label className="text-[9px] font-cond text-ink-3 uppercase tracking-wider leading-none">
                  {label}{unit && <span className="text-ink-4 ml-1">({unit})</span>}
                </label>
                <input
                  type="number"
                  step="0.1"
                  inputMode="decimal"
                  placeholder="—"
                  value={form[key]}
                  onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                  className="pt-input text-center"
                  style={{ fontSize: 18 }}
                />
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-[9px] font-cond text-ink-3 uppercase tracking-wider leading-none">메모</label>
            <Input placeholder="측정 관련 메모..." value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} />
          </div>

          <button
            onClick={save}
            disabled={saving}
            className="tap-haptic rounded-2xl flex items-center justify-center gap-2.5 font-display tracking-wider"
            style={{
              minHeight: 56, fontSize: 15,
              background: savedFlash ? "linear-gradient(135deg, #4ade80 0%, #22c55e 100%)" : "var(--grad-volt)",
              color: "#000",
              boxShadow: savedFlash ? "0 0 20px rgba(74,222,128,0.4)" : "0 6px 20px var(--volt-glow-2)",
              transition: "background 0.3s",
            }}
          >
            {saving ? <Loader2 size={16} className="animate-spin" /> : savedFlash ? <CheckCircle2 size={16} /> : <Save size={16} />}
            {saving
              ? "저장 중..."
              : savedFlash
              ? "✓ 저장됨! Body 탭에 즉시 반영"
              : editingId
              ? "수정 완료 → ACSM 자동 연산"
              : "인바디 저장 → ACSM 자동 연산"}
          </button>
        </div>
      </section>

      {/* 최신 수치 + ACSM 목표 갭 */}
      {latest && (
        <section className="flex flex-col gap-4">
          <SectionTitle bar="blue" en="CURRENT vs ACSM GOAL" ko="최신 수치 vs ACSM Good 목표" />
          <div className="pt-card flex flex-col gap-4" style={{ padding: 22 }}>
            <p className="text-[10px] font-cond text-ink-3 leading-none">
              최근 측정: {latest.measured_at} ·{" "}
              {gender === "male" ? "남성" : "여성"} {ageGroup} 기준
            </p>

            {latest.body_fat_pct !== null && (
              <GapBar
                label="체지방률"
                current={latest.body_fat_pct}
                target={ACSM_GOOD.fat}
                unit="%"
                lowerIsBetter
              />
            )}
            {latest.skeletal_muscle_kg !== null && (
              <GapBar
                label="골격근량"
                current={latest.skeletal_muscle_kg}
                target={ACSM_GOOD.smm}
                unit="kg"
                lowerIsBetter={false}
              />
            )}
            {latest.whr !== null && (
              <GapBar
                label="WHR"
                current={latest.whr}
                target={gender === "male" ? 0.85 : 0.80}
                unit=""
                lowerIsBetter
              />
            )}
          </div>
        </section>
      )}

      {/* 측정 이력 */}
      {bodyHistory.length > 0 && (
        <section className="flex flex-col gap-4">
          <SectionTitle bar="volt" en="MEASUREMENT HISTORY" ko="인바디 측정 이력" />
          <div className="flex flex-col gap-2.5">
            {bodyHistory.map((b) => (
              <div
                key={b.id}
                className="pt-card flex flex-col gap-3"
                style={{ padding: 18, border: editingId === b.id ? "1px solid var(--volt)" : undefined }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <p className="font-cond font-bold text-ink-0 text-sm leading-none tabular-nums shrink-0">{b.measured_at}</p>
                    {b.note && <p className="text-[10px] font-cond text-ink-3 leading-none italic truncate">{b.note}</p>}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => loadForEdit(b)}
                      aria-label="수정"
                      className="tap-haptic w-7 h-7 rounded-lg flex items-center justify-center text-ink-3"
                      style={{ background: "rgba(255,255,255,0.04)" }}
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      onClick={() => deleteMeasurement(b.id)}
                      aria-label="삭제"
                      className="tap-haptic w-7 h-7 rounded-lg flex items-center justify-center"
                      style={{ background: "rgba(255,59,59,0.08)", color: "var(--danger)" }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-x-5 gap-y-1.5">
                  {b.weight_kg !== null && <Metric label="체중" value={`${b.weight_kg}kg`} />}
                  {b.skeletal_muscle_kg !== null && <Metric label="골격근" value={`${b.skeletal_muscle_kg}kg`} color="var(--volt)" />}
                  {b.body_fat_pct !== null && <Metric label="체지방률" value={`${b.body_fat_pct}%`} color="#ff8c00" />}
                  {b.whr !== null && <Metric label="WHR" value={`${b.whr}`} />}
                  {b.bmr_kcal !== null && <Metric label="BMR" value={`${b.bmr_kcal}kcal`} color="#5BA8FF" />}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════
   공통 서브 컴포넌트
   ════════════════════════════════════════════════════════════════ */

function SectionTitle({ bar, en, ko }: { bar: "volt" | "blue" | "pink" | "none"; en: string; ko: string }) {
  const barEl =
    bar === "volt" ? <span className="section-bar" /> :
    bar === "blue" ? <span className="section-bar-blue" /> :
    bar === "none" ? null :
    <span className="section-bar-pink" />;
  return (
    <div className="flex flex-col gap-1.5">
      <h2 className="section-title" style={{ fontSize: 20 }}>
        {barEl}
        {en}
      </h2>
      <p className="text-[11px] font-cond text-ink-3 leading-none ml-5">{ko}</p>
    </div>
  );
}

function FeedCard({
  type, date, title, subtitle, records, extra, rpe, condScore, privateNote, careNote,
}: {
  type: "pt" | "personal";
  date: string;
  title: string;
  subtitle: string;
  records: { label: string; detail: string; score?: number | null; feedback?: string | null; note?: string | null }[];
  extra?: string | null;
  rpe?: number | null;
  condScore?: number | null;
  privateNote?: string | null;
  careNote?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const isPT = type === "pt";

  return (
    <div>
      {/* 한 줄 요약 행 — 탭하면 세트/메모 펼침 */}
      <button onClick={() => setOpen((v) => !v)} className="tap-haptic w-full flex items-center gap-2.5 px-4 py-2.5 text-left active:bg-white/[0.03] transition-colors">
        <span className="font-cond text-ink-3 text-[11px] tabular-nums shrink-0">
          {formatShortKoreanDate(date)}
        </span>
        <span
          className="px-1.5 py-0.5 rounded-md font-cond font-bold text-[9px] leading-none shrink-0"
          style={
            isPT
              ? { background: "rgba(211,255,82,0.12)", color: "var(--volt)" }
              : { background: "rgba(91,168,255,0.12)", color: "#5BA8FF" }
          }
        >
          {isPT ? "PT" : "개인"}
        </span>
        <p className="flex-1 min-w-0 text-sm font-cond font-semibold text-ink-0 truncate">
          {title}
          <span className="text-ink-3 font-normal"> · {subtitle}</span>
        </p>
        {open ? <ChevronUp size={14} className="text-ink-3 shrink-0" /> : <ChevronDown size={14} className="text-ink-3 shrink-0" />}
      </button>

      {open && (
        <div className="px-4 pb-3 pt-0.5 flex flex-col gap-2 anim-fade-slide">
          {records.map((r, i) => (
            <div key={i} className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-3">
                <span className="font-cond font-bold text-ink-0 text-sm">{r.label}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-ink-2 text-xs font-cond">{r.detail}</span>
                  {r.score != null && (
                    <span
                      className="px-1.5 py-0.5 rounded-md font-cond font-bold text-[10px] tabular-nums leading-none"
                      style={{ background: "rgba(211,255,82,0.12)", color: "var(--volt)" }}
                    >
                      {r.score}점
                    </span>
                  )}
                </div>
              </div>
              {r.feedback && (
                <p className="text-[10px] font-cond text-ink-3 leading-relaxed">피드백: {r.feedback}</p>
              )}
              {r.note && (
                <p className="text-[10px] font-cond text-ink-3 leading-relaxed">특이사항: {r.note}</p>
              )}
            </div>
          ))}
          {(rpe || condScore) && (
            <div className="flex gap-4">
              {rpe && (
                <span className="text-[10px] font-cond text-ink-3">
                  RPE <b className="text-volt">{rpe}</b>
                </span>
              )}
              {condScore && (
                <span className="text-[10px] font-cond text-ink-3">
                  컨디션 <b style={{ color: "#5BA8FF" }}>{condScore}</b>
                </span>
              )}
            </div>
          )}
          {extra && (
            <div className="mt-1 rounded-xl p-3" style={{ background: "rgba(211,255,82,0.06)", border: "1px solid var(--volt-glow-2)" }}>
              <p className="text-[9px] text-volt font-cond font-bold uppercase tracking-wider mb-1.5 leading-none">피드백 (회원 공개)</p>
              <p className="text-xs text-ink-1 leading-relaxed">{extra}</p>
            </div>
          )}
          {careNote && (
            <div className="mt-1 rounded-xl p-3" style={{ background: "rgba(255,255,255,0.03)" }}>
              <p className="text-[9px] text-ink-3 font-cond font-bold uppercase tracking-wider mb-1.5 leading-none">근육 케어 / 이완 내역</p>
              <p className="text-xs text-ink-1 leading-relaxed">{careNote}</p>
            </div>
          )}
          {privateNote && (
            <div className="mt-1 rounded-xl p-3" style={{ background: "rgba(255,255,255,0.03)" }}>
              <p className="text-[9px] text-ink-3 font-cond font-bold uppercase tracking-wider mb-1.5 leading-none">비공개 특이사항 (트레이너 전용)</p>
              <p className="text-xs text-ink-1 leading-relaxed">{privateNote}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function GapBar({
  label, current, target, unit, lowerIsBetter,
}: {
  label: string;
  current: number;
  target: number;
  unit: string;
  lowerIsBetter: boolean;
}) {
  const achieved = lowerIsBetter ? current <= target : current >= target;
  const pct = lowerIsBetter
    ? Math.min(100, Math.max(0, (target / Math.max(current, 0.01)) * 100))
    : Math.min(100, Math.max(0, (current / Math.max(target, 0.01)) * 100));
  const gap = Math.abs(target - current);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-cond text-ink-2 leading-none">{label}</p>
        <div className="flex items-center gap-2">
          <span className="font-display tabular-nums leading-none" style={{ fontSize: 15, color: achieved ? "var(--volt)" : "var(--ink-0)" }}>
            {current}{unit}
          </span>
          <span className="text-[10px] font-cond text-ink-3 leading-none">→ 목표 {target}{unit}</span>
          {!achieved && (
            <span className="text-[10px] font-cond font-bold leading-none" style={{ color: lowerIsBetter ? "#ff8c00" : "var(--volt)" }}>
              {lowerIsBetter ? `↓${gap.toFixed(1)}` : `↑${gap.toFixed(1)}`}{unit}
            </span>
          )}
          {achieved && <CheckCircle2 size={12} className="text-volt" />}
        </div>
      </div>
      <div className="progress-track" style={{ height: 8 }}>
        <div
          className="progress-fill"
          style={{
            width: `${pct}%`,
            background: achieved ? "var(--grad-volt-bar)" : "linear-gradient(90deg, #ff8c00 0%, #ffb347 100%)",
          }}
        />
      </div>
    </div>
  );
}

function Metric({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <span className="text-[9px] font-cond text-ink-3 leading-none">{label}</span>
      <span className="font-display tabular-nums leading-none" style={{ fontSize: 14, color: color ?? "var(--ink-0)" }}>{value}</span>
    </div>
  );
}
