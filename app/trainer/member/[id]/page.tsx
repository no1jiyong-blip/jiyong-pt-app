"use client";

import { useEffect, useState, useCallback, use } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, Plus, Trash2, Save, CheckCircle2, Check,
  Loader2, KeyRound, Pencil, X as XIcon, CalendarDays,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { getCurrentUser } from "@/lib/auth";
import type {
  Member, Session, ExerciseRecord,
  BodyMeasurement, PersonalLog, BenchmarkData, SessionQuality,
} from "@/lib/types";
import { getAgeGroup, getAge } from "@/lib/types";
import { formatShortKoreanDate, getTodayISO, daysUntilISO } from "@/lib/utils";
import type { InBodyValues } from "@/lib/inbody";
import { parseMemo } from "@/lib/workoutMemo";
import { Input } from "@/components/ui/input";
import { ResetMemberPasswordModal } from "@/components/trainer/ResetMemberPasswordModal";
import { SessionEditModal } from "@/components/trainer/SessionEditModal";
import { HeroSBDChart } from "@/components/shared/HeroSBDChart";
import { SupportCarousel } from "@/components/shared/SupportCarousel";
import { MuscleBalanceRadar } from "@/components/shared/MuscleBalanceRadar";
import { OneRMReportCard } from "@/components/shared/OneRMReportCard";
import { AnalysisInsights } from "@/components/shared/AnalysisInsights";
import { InBodyPhotoCapture } from "@/components/shared/InBodyPhotoCapture";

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
  const [member, setMember] = useState<Member | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [recordsBySession, setRecordsBySession] = useState<Record<string, ExerciseRecord[]>>({});
  const [bodyHistory, setBodyHistory] = useState<BodyMeasurement[]>([]);
  const [personalLogs, setPersonalLogs] = useState<PersonalLog[]>([]);
  const [benchmarks, setBenchmarks] = useState<BenchmarkData[]>([]);
  const [qualities, setQualities] = useState<SessionQuality[]>([]);
  const [showSessionEdit, setShowSessionEdit] = useState(false);

  const loadData = useCallback(async () => {
    const [{ data: m }, { data: s }, { data: bm }, { data: pl }] =
      await Promise.all([
        supabase.from("members").select("*").eq("id", id).maybeSingle(),
        supabase.from("sessions").select("*").eq("member_id", id).order("date", { ascending: false }),
        supabase.from("body_measurements").select("*").eq("member_id", id).order("measured_at", { ascending: false }),
        supabase.from("personal_logs").select("*").eq("member_id", id).order("log_date", { ascending: false }),
      ]);

    setMember(m as Member | null);
    const sessList = (s ?? []) as Session[];
    setSessions(sessList);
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
          <div className="flex-1 min-w-0">
            <h1 className="font-display text-2xl text-ink-0 tracking-wider leading-none truncate">
              {member.name}
            </h1>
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

        {/* 세션 관리 → 예정된 수업 → 최근 완료 수업 → 프로필 → 인바디 → 운동 기록 분석 */}
        <div className="mt-6 flex flex-col gap-9">
          <SessionSection
            member={member}
            personalLogs={personalLogs}
            onUpdate={loadData}
            onOpenSessionEdit={() => setShowSessionEdit(true)}
          />
          <UpcomingSessionsSection
            memberId={id}
            member={member}
            sessions={sessions}
            onUpdate={loadData}
          />
          <RecentSessionsSection sessions={sessions} />
          <ProfileSection member={member} onUpdate={loadData} />
          <BodyTab memberId={id} bodyHistory={bodyHistory} member={member} onUpdate={loadData} />
          <StatsTab
            member={member}
            sessions={sessions}
            recordsBySession={recordsBySession}
            personalLogs={personalLogs}
            qualities={qualities}
            benchmarks={benchmarks}
          />
        </div>
      </div>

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
   세션 관리 — 잔여/진행/전체/진행률(혼동 없이 분리 표기), 수강기간, 트랙
   ════════════════════════════════════════════════════════════════ */
function SessionSection({
  member, personalLogs, onUpdate, onOpenSessionEdit,
}: {
  member: Member;
  personalLogs: PersonalLog[];
  onUpdate: () => void;
  onOpenSessionEdit: () => void;
}) {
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
  const progressPct = member.total_sessions > 0
    ? Math.round((member.used_sessions / member.total_sessions) * 100)
    : 0;

  const recentConditionLog = personalLogs.find((l) => l.memo);
  const recentCondition = recentConditionLog ? parseMemo(recentConditionLog.memo) : null;

  return (
    <section className="px-5 flex flex-col gap-4">
      <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 17 }}>
        세션 관리
      </h2>

      <div className="flex flex-col gap-5">
        {/* 잔여 — 가장 크게, 진행/전체/진행률은 각각 명확히 분리 표기 */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-baseline gap-1.5">
              <span className="font-display text-volt tabular-nums leading-none" style={{ fontSize: 30 }}>
                {remaining}
              </span>
              <span className="text-ink-3 font-cond text-sm">회 남음</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={changeProgramTrack}
                disabled={savingTrack}
                className="tap-haptic inline-flex items-center gap-1 px-2 py-1 rounded-md font-cond font-bold text-[10px] leading-none"
                style={
                  programTrack === "rehab_senior"
                    ? { background: "rgba(255,255,255,0.06)", color: "var(--ink-2)" }
                    : { background: "rgba(211,255,82,0.1)", color: "var(--volt)" }
                }
              >
                {programTrack === "rehab_senior" ? "시니어·재활" : "근력·퍼포먼스"}
              </button>
              <button
                onClick={onOpenSessionEdit}
                className="tap-haptic px-3 py-1.5 rounded-lg font-cond font-bold text-[11px] leading-none"
                style={{ background: "var(--pt-3)", color: "var(--ink-1)" }}
              >
                회차 충전·조정
              </button>
            </div>
          </div>

          <div className="flex items-center gap-4 text-[11px] font-cond text-ink-3 leading-none">
            <span>진행 <b className="text-ink-1 tabular-nums">{member.used_sessions}</b>회</span>
            <span>전체 <b className="text-ink-1 tabular-nums">{member.total_sessions}</b>회</span>
            <span>진행률 <b className="text-ink-1 tabular-nums">{progressPct}%</b></span>
          </div>
          <div className="progress-track" style={{ height: 5 }}>
            <div className="progress-fill" style={{ width: `${progressPct}%` }} />
          </div>

          {recentCondition && (recentCondition.feeling || recentCondition.painAreas.length > 0) && (
            <div className="flex items-center gap-3 flex-wrap text-[11px] font-cond text-ink-3 leading-none">
              {recentCondition.feeling && (
                <span>
                  최근 컨디션 <b className="text-ink-1">{FEELING_LABEL[recentCondition.feeling] ?? recentCondition.feeling}</b>
                </span>
              )}
              {recentCondition.painAreas.length > 0 && (
                <span style={{ color: "var(--warn)" }}>불편: {recentCondition.painAreas.join("·")}</span>
              )}
            </div>
          )}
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
      </div>
    </section>
  );
}

/* ════════════════════════════════════════════════════════════════
   예정된 수업 — 새 수업 추가 + 출석 처리 (세부 종목 편집은 운동일지 탭 전담)
   ════════════════════════════════════════════════════════════════ */
function UpcomingSessionsSection({
  memberId, member, sessions, onUpdate,
}: {
  memberId: string;
  member: Member;
  sessions: Session[];
  onUpdate: () => void;
}) {
  const [showNewSession, setShowNewSession] = useState(false);
  const [newDate, setNewDate] = useState(getTodayISO());
  const [newTime, setNewTime] = useState("10:00");
  const [newTitle, setNewTitle] = useState("");
  const [savingSession, setSavingSession] = useState(false);
  const [completingId, setCompletingId] = useState<string | null>(null);

  const upcomingSessions = [...sessions]
    .filter((s) => s.status !== "completed")
    .sort((a, b) => a.date.localeCompare(b.date));
  const todayISO = getTodayISO();
  const nextSessionId =
    sessions
      .filter((s) => s.status === "scheduled" && s.date >= todayISO)
      .sort((a, b) => a.date.localeCompare(b.date))[0]?.id ?? null;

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

  /* 출석 완료 + 세션 차감 동시 처리 */
  const completeSession = async (session: Session) => {
    if (session.status === "completed") return;
    setCompletingId(session.id);
    await supabase.from("sessions").update({ status: "completed" }).eq("id", session.id);
    if (member.used_sessions < member.total_sessions) {
      await supabase
        .from("members")
        .update({ used_sessions: member.used_sessions + 1 })
        .eq("id", member.id);
    }
    setCompletingId(null);
    onUpdate();
  };

  return (
    <section className="px-5 flex flex-col gap-4">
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
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/* ════════════════════════════════════════════════════════════════
   최근 완료 수업 — 회차·날짜·수업명만 심플하게 (세부 운동 기록 편집은 운동일지 탭)
   ════════════════════════════════════════════════════════════════ */
function RecentSessionsSection({ sessions }: { sessions: Session[] }) {
  const recentCompleted = sessions.filter((s) => s.status === "completed").slice(0, 5);
  if (recentCompleted.length === 0) return null;

  return (
    <section className="px-5 flex flex-col gap-4">
      <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 17 }}>
        최근 완료 수업
      </h2>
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
  );
}

/* ════════════════════════════════════════════════════════════════
   회원 프로필 — 생년월일/성별/목표(조회) + 불편·주의 부위/코칭 메모(수정) + 비밀번호 재설정
   ════════════════════════════════════════════════════════════════ */
function ProfileSection({
  member, onUpdate,
}: {
  member: Member;
  onUpdate: () => void;
}) {
  const [notes, setNotes] = useState(member.notes ?? "");
  const [assessment, setAssessment] = useState(member.trainer_assessment ?? "");
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [showResetPassword, setShowResetPassword] = useState(false);

  useEffect(() => {
    setNotes(member.notes ?? "");
    setAssessment(member.trainer_assessment ?? "");
  }, [member.notes, member.trainer_assessment]);

  const save = async () => {
    setSaving(true);
    const { error } = await supabase
      .from("members")
      .update({
        notes: notes.trim() || null,
        trainer_assessment: assessment.trim() || null,
      })
      .eq("id", member.id);
    setSaving(false);
    if (error) { alert(`저장 실패: ${error.message}`); return; }
    setSavedFlash(true);
    setTimeout(() => setSavedFlash(false), 2500);
    onUpdate();
  };

  return (
    <section className="px-5 flex flex-col gap-5">
      <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 17 }}>
        회원 프로필
      </h2>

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

      <div className="flex flex-col gap-2">
        <label className="text-[9px] font-cond text-ink-3 uppercase tracking-wider leading-none">불편·주의 부위</label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="예: 오른쪽 무릎 통증 있음, 과도한 굴곡 주의"
          className="pt-input"
          style={{ minHeight: 70, resize: "vertical", lineHeight: 1.7, paddingTop: 14 }}
        />
      </div>

      <div className="flex flex-col gap-2">
        <label className="text-[9px] font-cond text-ink-3 uppercase tracking-wider leading-none">코칭 메모</label>
        <p className="text-[10px] font-cond text-ink-4 leading-relaxed">
          회원 화면에는 표시되지 않는 내부 기록용 메모입니다
        </p>
        <textarea
          value={assessment}
          onChange={(e) => setAssessment(e.target.value)}
          placeholder="예: 요추 안정성 향상 중. 스쿼트 시 골반 틸팅 감소 확인..."
          className="pt-input"
          style={{ minHeight: 110, resize: "vertical", lineHeight: 1.7, paddingTop: 14 }}
        />
      </div>

      <button
        onClick={save}
        disabled={saving}
        className="tap-haptic rounded-2xl flex items-center justify-center gap-2.5 font-display tracking-wider"
        style={{
          minHeight: 52, fontSize: 15,
          background: savedFlash
            ? "linear-gradient(135deg, rgba(74,222,128,0.20) 0%, rgba(74,222,128,0.07) 100%)"
            : "linear-gradient(135deg, rgba(211,255,82,0.15) 0%, rgba(211,255,82,0.05) 100%)",
          border: `1px solid ${savedFlash ? "rgba(74,222,128,0.35)" : "rgba(211,255,82,0.35)"}`,
          color: savedFlash ? "#4ade80" : "var(--volt)",
        }}
      >
        {saving ? <Loader2 size={16} className="animate-spin" /> : savedFlash ? <CheckCircle2 size={16} /> : <Save size={16} />}
        {saving ? "저장 중..." : savedFlash ? "✓ 저장됨" : "프로필 저장"}
      </button>

      <button
        onClick={() => setShowResetPassword(true)}
        className="tap-haptic flex items-center justify-center gap-1.5 py-2 text-xs font-cond font-semibold text-ink-3 hover:text-ink-1 transition-colors"
      >
        <KeyRound size={12} />
        비밀번호 재설정
      </button>

      {showResetPassword && (
        <ResetMemberPasswordModal
          memberId={member.id}
          memberName={member.name}
          onClose={() => setShowResetPassword(false)}
        />
      )}
    </section>
  );
}

/* ════════════════════════════════════════════════════════════════
   인바디 — 사진 입력 + 수동 입력 + ACSM 목표 갭 + 측정 이력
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
        <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 17 }}>
          인바디 결과지 사진으로 기록
        </h2>
        <InBodyPhotoCapture onSave={saveFromPhoto} onSaved={onUpdate} label="사진으로 기록하기" />
      </section>

      {/* 입력 폼 */}
      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 17 }}>
            {editingId ? "인바디 수치 수정" : "인바디 수치 직접 입력"}
          </h2>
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
          <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 17 }}>
            최신 수치 vs ACSM Good 목표
          </h2>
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
          <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 17 }}>
            인바디 측정 이력
          </h2>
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
   운동 기록 분석 — 출석·활동 분석 + 근력 성장 대시보드
   (program_track에 따라 우선순위를 바꿔 보여줌: rehab_senior는 분석이 먼저,
   strength는 근력 대시보드가 먼저)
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
      <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 17 }}>
        출석 및 활동 분석
      </h2>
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
      <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 17 }}>
        회원 근력 성장 전체 현황
      </h2>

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
   공통 서브 컴포넌트
   ════════════════════════════════════════════════════════════════ */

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
