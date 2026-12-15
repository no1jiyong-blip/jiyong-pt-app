"use client";

import { useEffect, useState, useCallback, use } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, Plus, Save, CheckCircle2, Check,
  Loader2, KeyRound, X as XIcon, ChevronLeft, ChevronRight,
  Pencil, Trash2,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { getCurrentUser } from "@/lib/auth";
import type { Member, Session, ExerciseRecord, PersonalLog, RegistrationEvent } from "@/lib/types";
import { getAge } from "@/lib/types";
import { formatKoreanDate, getTodayISO, daysUntilISO, addDaysISO } from "@/lib/utils";
import { parseMemo } from "@/lib/workoutMemo";
import { Input } from "@/components/ui/input";
import { ResetMemberPasswordModal } from "@/components/trainer/ResetMemberPasswordModal";
import { SessionEditModal } from "@/components/trainer/SessionEditModal";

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
  const [personalLogs, setPersonalLogs] = useState<PersonalLog[]>([]);
  const [registrationEvents, setRegistrationEvents] = useState<RegistrationEvent[]>([]);
  const [showSessionEdit, setShowSessionEdit] = useState(false);

  const loadData = useCallback(async () => {
    const [{ data: m }, { data: s }, { data: pl }, { data: re }] =
      await Promise.all([
        supabase.from("members").select("*").eq("id", id).maybeSingle(),
        supabase.from("sessions").select("*").eq("member_id", id).order("date", { ascending: false }),
        supabase.from("personal_logs").select("*").eq("member_id", id).order("log_date", { ascending: false }),
        supabase.from("registration_events").select("*").eq("member_id", id).order("event_date", { ascending: false }),
      ]);

    setMember(m as Member | null);
    const sessList = (s ?? []) as Session[];
    setSessions(sessList);
    setPersonalLogs((pl ?? []) as PersonalLog[]);
    setRegistrationEvents((re ?? []) as RegistrationEvent[]);

    if (sessList.length > 0) {
      const ids = sessList.map((x) => x.id);
      const { data: recs } = await supabase.from("exercise_records").select("*").in("session_id", ids);
      const grouped: Record<string, ExerciseRecord[]> = {};
      (recs ?? []).forEach((r: ExerciseRecord) => {
        if (!grouped[r.session_id]) grouped[r.session_id] = [];
        grouped[r.session_id].push(r);
      });
      setRecordsBySession(grouped);
    } else {
      setRecordsBySession({});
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

  // 진행/잔여는 member.used_sessions(수동 조정 가능한 저장값)가 아니라 실제
  // sessions 레코드(완료 처리된 건수)로 통일 계산 — 세션 관리와 캘린더 출석
  // 요약이 서로 다른 모수를 참조해 숫자가 어긋나는 문제를 구조적으로 막는다.
  const completedSessionsCount = sessions.filter((s) => s.status === "completed").length;
  const remaining = Math.max(member.total_sessions - completedSessionsCount, 0);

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
          {/* 잔여 세션 배지 — 탭하면 세션 수정 모달. 평소엔 절제된 중립 톤,
              임박(3회 이하)일 때만 경고색으로 눈에 띄게 */}
          <button
            onClick={() => setShowSessionEdit(true)}
            className="tap-haptic flex flex-col items-center gap-0.5 shrink-0 px-3 py-2 rounded-xl"
            style={{
              background: remaining <= 3 ? "rgba(255,59,59,0.10)" : "var(--pt-3)",
              border: `1px solid ${remaining <= 3 ? "rgba(255,59,59,0.4)" : "var(--pt-5)"}`,
            }}
          >
            <p
              className="font-display leading-none tabular-nums"
              style={{
                fontSize: 22,
                color: remaining <= 3 ? "var(--danger)" : "var(--ink-0)",
              }}
            >
              {remaining}
            </p>
            <p className="text-[9px] font-cond text-ink-3 leading-none">잔여</p>
          </button>
        </header>

        {/* CRM(등록·결제 이력) → 세션 관리 → 캘린더(출석 요약·기록) → 회원 정보·CS */}
        <div className="mt-6 flex flex-col gap-9">
          <RegistrationHistorySection
            memberId={id}
            member={member}
            registrationEvents={registrationEvents}
            onUpdate={loadData}
          />
          <SessionSection
            member={member}
            completedSessionsCount={completedSessionsCount}
            personalLogs={personalLogs}
            onUpdate={loadData}
            onOpenSessionEdit={() => setShowSessionEdit(true)}
          />
          <MemberCalendarSection
            memberId={id}
            member={member}
            completedSessionsCount={completedSessionsCount}
            sessions={sessions}
            recordsBySession={recordsBySession}
            onUpdate={loadData}
          />
          <ProfileSection member={member} onUpdate={loadData} />
        </div>
      </div>

      {showSessionEdit && (
        <SessionEditModal
          // used_sessions을 실제 완료 건수로 보정해 전달 — 여기서 저장만 눌러도
          // 저장된 값이 실제 수업 이력 기준으로 자동 보정(자가 치유)된다
          member={{ ...member, used_sessions: completedSessionsCount }}
          onClose={() => setShowSessionEdit(false)}
          onSaved={loadData}
        />
      )}
    </main>
  );
}

/* ════════════════════════════════════════════════════════════════
   CRM — 등록·결제 이력: 결제일/등록 회차/수강기간/신규·재등록 구분/메모를
   이력으로 보고, 새 등록·재등록을 추가하면 총 등록 회차·수강기간에도 반영
   ════════════════════════════════════════════════════════════════ */
function RegistrationHistorySection({
  memberId, member, registrationEvents, onUpdate,
}: {
  memberId: string;
  member: Member;
  registrationEvents: RegistrationEvent[];
  onUpdate: () => void;
}) {
  const [showAdd, setShowAdd] = useState(false);
  const [editingEvent, setEditingEvent] = useState<RegistrationEvent | null>(null);
  const [paymentDate, setPaymentDate] = useState(getTodayISO());
  const [sessionsAdded, setSessionsAdded] = useState("10");
  const [kind, setKind] = useState<"new" | "renewal">(registrationEvents.length === 0 ? "new" : "renewal");
  const [periodStart, setPeriodStart] = useState(member.start_date ?? "");
  const [periodEnd, setPeriodEnd] = useState(member.membership_end_date ?? "");
  const [memo, setMemo] = useState("");
  const [reflectsTotal, setReflectsTotal] = useState(true);
  const [saving, setSaving] = useState(false);

  const sorted = [...registrationEvents].sort((a, b) => b.event_date.localeCompare(a.event_date));

  const resetForm = () => {
    setEditingEvent(null);
    setPaymentDate(getTodayISO());
    setSessionsAdded("10");
    setKind("renewal");
    setPeriodStart(member.start_date ?? "");
    setPeriodEnd(member.membership_end_date ?? "");
    setMemo("");
    setReflectsTotal(true);
  };

  const openAdd = () => {
    resetForm();
    setShowAdd((v) => !v);
  };

  const openEdit = (ev: RegistrationEvent) => {
    setEditingEvent(ev);
    setPaymentDate(ev.event_date);
    setSessionsAdded(String(ev.sessions_added));
    setKind(ev.registration_type);
    setPeriodStart(ev.period_start ?? "");
    setPeriodEnd(ev.period_end ?? "");
    setMemo(ev.memo ?? "");
    setReflectsTotal(ev.reflects_total);
    setShowAdd(true);
  };

  const addRegistration = async () => {
    const added = Number(sessionsAdded);
    if (!added || added <= 0) { alert("추가 회차를 입력해 주세요."); return; }
    setSaving(true);

    const { error: evError } = await supabase.from("registration_events").insert({
      member_id: memberId,
      event_date: paymentDate,
      sessions_added: added,
      registration_type: kind,
      period_start: periodStart || null,
      period_end: periodEnd || null,
      memo: memo.trim() || null,
      reflects_total: reflectsTotal,
    });
    if (evError) {
      setSaving(false);
      alert(`저장 실패: ${evError.message}`);
      return;
    }

    // 체크를 끄면(과거 이력 보완용) 현재 회원 데이터는 건드리지 않고 기록만 남긴다
    if (reflectsTotal) {
      const memberUpdate: { total_sessions: number; start_date?: string; membership_end_date?: string } = {
        total_sessions: member.total_sessions + added,
      };
      if (periodStart) memberUpdate.start_date = periodStart;
      if (periodEnd) memberUpdate.membership_end_date = periodEnd;
      const { error: memberError } = await supabase.from("members").update(memberUpdate).eq("id", memberId);
      if (memberError) {
        setSaving(false);
        alert(`회원 정보 반영 실패: ${memberError.message}`);
        return;
      }
    }

    setSaving(false);
    setShowAdd(false);
    resetForm();
    onUpdate();
  };

  // 이력 수정 — 회차 반영분이 있던 행이면 "이전 반영분 vs 새 반영분" 차이만큼만
  // total_sessions을 조정해 중복 반영 없이 정확히 맞춘다. 수강기간은 과거 이력을
  // 고치는 동작이 현재 회원 정보를 덮어쓰지 않도록 수정 시에는 반영하지 않는다
  const saveEdit = async () => {
    if (!editingEvent) return;
    const added = Number(sessionsAdded);
    if (!added || added <= 0) { alert("추가 회차를 입력해 주세요."); return; }
    setSaving(true);

    const { error: evError } = await supabase
      .from("registration_events")
      .update({
        event_date: paymentDate,
        sessions_added: added,
        registration_type: kind,
        period_start: periodStart || null,
        period_end: periodEnd || null,
        memo: memo.trim() || null,
        reflects_total: reflectsTotal,
      })
      .eq("id", editingEvent.id);
    if (evError) {
      setSaving(false);
      alert(`수정 실패: ${evError.message}`);
      return;
    }

    const before = editingEvent.reflects_total ? editingEvent.sessions_added : 0;
    const after = reflectsTotal ? added : 0;
    const delta = after - before;
    if (delta !== 0) {
      const { error: memberError } = await supabase
        .from("members")
        .update({ total_sessions: Math.max(0, member.total_sessions + delta) })
        .eq("id", memberId);
      if (memberError) {
        setSaving(false);
        alert(`회원 정보 반영 실패: ${memberError.message}`);
        return;
      }
    }

    setSaving(false);
    setShowAdd(false);
    resetForm();
    onUpdate();
  };

  const deleteRegistration = async (ev: RegistrationEvent) => {
    const confirmMsg = ev.reflects_total
      ? `이 등록 이력을 삭제할까요?\n총 등록 회차에서도 ${ev.sessions_added}회가 함께 차감됩니다.`
      : "이 등록 이력을 삭제할까요?";
    if (!confirm(confirmMsg)) return;

    const { error: evError } = await supabase.from("registration_events").delete().eq("id", ev.id);
    if (evError) { alert(`삭제 실패: ${evError.message}`); return; }

    if (ev.reflects_total) {
      await supabase
        .from("members")
        .update({ total_sessions: Math.max(0, member.total_sessions - ev.sessions_added) })
        .eq("id", memberId);
    }
    onUpdate();
  };

  return (
    <section className="px-5 flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 17 }}>
          등록 · 결제 이력
        </h2>
        <button
          onClick={openAdd}
          className="tap-haptic flex items-center gap-1 px-3 py-1.5 rounded-full font-cond font-bold text-[11px] leading-none shrink-0"
          style={{ background: "rgba(211,255,82,0.1)", color: "var(--volt)", border: "1px solid var(--volt-glow-2)" }}
        >
          <Plus size={13} strokeWidth={3} />
          {showAdd ? "취소" : "새 등록 추가"}
        </button>
      </div>

      {showAdd && (
        <div className="pt-card flex flex-col gap-4 anim-fade-slide" style={{ padding: 20 }}>
          <p className="text-[10px] font-cond text-volt uppercase tracking-wider leading-none">
            {editingEvent ? "등록 이력 수정" : "새 등록 이력"}
          </p>

          <div className="flex gap-2">
            {(["new", "renewal"] as const).map((k) => (
              <button
                key={k}
                onClick={() => setKind(k)}
                className="tap-haptic flex-1 py-2 rounded-xl font-cond font-bold text-xs"
                style={
                  kind === k
                    ? { background: "var(--volt)", color: "#000" }
                    : { background: "var(--pt-3)", border: "1px solid var(--pt-5)", color: "var(--ink-2)" }
                }
              >
                {k === "new" ? "신규 등록" : "재등록"}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-2 min-w-0 overflow-hidden">
              <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">결제일</label>
              <Input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full"
                style={{ colorScheme: "dark" }}
              />
            </div>
            <div className="flex flex-col gap-2 min-w-0">
              <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">추가 회차</label>
              <input
                type="number"
                inputMode="numeric"
                value={sessionsAdded}
                onChange={(e) => setSessionsAdded(e.target.value)}
                className="pt-input text-center"
                style={{ fontSize: 18 }}
              />
            </div>
          </div>

          <label className="tap-haptic flex items-start gap-2.5 text-xs font-cond text-ink-2 leading-relaxed">
            <input
              type="checkbox"
              checked={reflectsTotal}
              onChange={(e) => setReflectsTotal(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[var(--volt)] shrink-0"
            />
            <span>
              총 등록 회차에 반영{editingEvent ? "" : "·수강기간도 함께 갱신"}
              <span className="block text-[10px] text-ink-4 mt-0.5">
                {editingEvent
                  ? "해제하면 이 이력은 과거 기록용으로만 남고 총 등록 회차에서 빠집니다"
                  : "새 결제 건이면 체크, 이미 반영된 과거 이력을 보완 기록만 할 땐 해제하세요"}
              </span>
            </span>
          </label>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-2 min-w-0 overflow-hidden">
              <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">수강 시작일</label>
              <Input
                type="date"
                value={periodStart}
                onChange={(e) => setPeriodStart(e.target.value)}
                className="w-full"
                style={{ colorScheme: "dark" }}
              />
            </div>
            <div className="flex flex-col gap-2 min-w-0 overflow-hidden">
              <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">수강 만료일</label>
              <Input
                type="date"
                value={periodEnd}
                onChange={(e) => setPeriodEnd(e.target.value)}
                className="w-full"
                style={{ colorScheme: "dark" }}
              />
            </div>
          </div>
          {editingEvent && (
            <p className="text-[10px] font-cond text-ink-4 leading-relaxed -mt-2">
              수정 시 수강기간은 현재 회원 정보에 자동 반영되지 않습니다 — 필요하면 세션 관리에서 직접 저장해 주세요.
            </p>
          )}

          <Input
            placeholder="메모 (선택, 예: 12개월 패키지 10% 할인)"
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
          />

          <button
            onClick={editingEvent ? saveEdit : addRegistration}
            disabled={saving}
            className="btn-volt"
            style={{ minHeight: 48 }}
          >
            {saving ? "저장 중..." : editingEvent ? "수정 완료" : "등록 이력 추가"}
          </button>
        </div>
      )}

      {sorted.length === 0 ? (
        <p className="text-ink-3 text-sm font-cond text-center py-4">등록·결제 이력이 없습니다</p>
      ) : (
        <div className="rounded-2xl overflow-hidden border border-white/[0.06]" style={{ background: "#141414" }}>
          <div className="divide-y divide-white/[0.06]">
            {sorted.map((ev) => (
              <div key={ev.id} className="flex items-start gap-3 px-4 py-3">
                <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-cond font-bold text-ink-0 text-sm tabular-nums shrink-0">{ev.event_date}</span>
                    <span
                      className="px-1.5 py-0.5 rounded-md font-cond font-bold text-[9px] leading-none shrink-0"
                      style={
                        ev.registration_type === "new"
                          ? { background: "rgba(68,136,255,0.14)", color: "#4488ff" }
                          : { background: "rgba(211,255,82,0.12)", color: "var(--volt)" }
                      }
                    >
                      {ev.registration_type === "new" ? "신규" : "재등록"}
                    </span>
                    <span className="font-cond text-ink-1 text-sm tabular-nums">+{ev.sessions_added}회</span>
                    {!ev.reflects_total && (
                      <span className="px-1.5 py-0.5 rounded-md font-cond font-bold text-[9px] leading-none shrink-0" style={{ background: "rgba(255,255,255,0.06)", color: "var(--ink-3)" }}>
                        이력만
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-cond text-ink-3 leading-none">
                    수강기간 {ev.period_start || "—"} ~ {ev.period_end || "—"}
                  </p>
                  {ev.memo && <p className="text-[11px] font-cond text-ink-4 italic leading-relaxed">{ev.memo}</p>}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => openEdit(ev)}
                    aria-label="수정"
                    className="tap-haptic w-7 h-7 rounded-lg flex items-center justify-center text-ink-3"
                    style={{ background: "rgba(255,255,255,0.04)" }}
                  >
                    <Pencil size={12} />
                  </button>
                  <button
                    onClick={() => deleteRegistration(ev)}
                    aria-label="삭제"
                    className="tap-haptic w-7 h-7 rounded-lg flex items-center justify-center"
                    style={{ background: "rgba(255,59,59,0.08)", color: "var(--danger)" }}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/* ════════════════════════════════════════════════════════════════
   세션 관리 — 잔여/진행/전체/진행률(음수·100% 초과 없이 안전하게 분리 표기),
   수강기간, 트랙
   ════════════════════════════════════════════════════════════════ */
function SessionSection({
  member, completedSessionsCount, personalLogs, onUpdate, onOpenSessionEdit,
}: {
  member: Member;
  completedSessionsCount: number;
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

  // 진행 = 실제 완료 세션 수(completedSessionsCount, 캘린더 출석 요약과 동일한
  // 값을 그대로 전달받아 사용 — 두 섹션의 숫자가 서로 어긋나지 않는다).
  // 잔여/진행률은 0~100 범위로 클램프해 음수·100% 초과 표기가 나지 않도록 방어.
  const remaining = Math.max(member.total_sessions - completedSessionsCount, 0);
  const progressPct = member.total_sessions > 0
    ? Math.min(100, Math.max(0, Math.round((completedSessionsCount / member.total_sessions) * 100)))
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
              <span className="font-display text-ink-0 tabular-nums leading-none" style={{ fontSize: 30 }}>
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
            <span>진행 <b className="text-ink-1 tabular-nums">{completedSessionsCount}</b>회</span>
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
            {/* min-w-0 + overflow-hidden 필수 — 일부 모바일 웹뷰에서 네이티브
                date input이 width:100% 지정을 무시하고 자체 폭으로 렌더링돼
                카드 밖으로 돌출되는 경우가 있어, 래퍼에서 폭을 강제로 자른다 */}
            <div className="flex flex-col gap-1 min-w-0 overflow-hidden">
              <label className="text-[9px] font-cond text-ink-4 uppercase leading-none">시작일</label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full"
                style={{ colorScheme: "dark", boxSizing: "border-box" }}
              />
            </div>
            <div className="flex flex-col gap-1 min-w-0 overflow-hidden">
              <label className="text-[9px] font-cond text-ink-4 uppercase leading-none">만료일</label>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full"
                style={{ colorScheme: "dark", boxSizing: "border-box" }}
              />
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
   캘린더 — 월별 출석/결석/취소/기록 현황 + 날짜 선택 시 상세 확인·관리
   ════════════════════════════════════════════════════════════════ */
type DayStatus = "logged" | "unlogged" | "cancelled" | "scheduled";

const STATUS_COLOR: Record<DayStatus, string> = {
  logged: "var(--volt)",
  unlogged: "var(--warn)",
  cancelled: "var(--danger)",
  scheduled: "var(--ink-4)",
};

const STATUS_LEGEND: { key: DayStatus; label: string }[] = [
  { key: "logged", label: "기록완료" },
  { key: "unlogged", label: "기록 없음" },
  { key: "cancelled", label: "결석·취소" },
  { key: "scheduled", label: "예정" },
];

function MemberCalendarSection({
  memberId, member, completedSessionsCount, sessions, recordsBySession, onUpdate,
}: {
  memberId: string;
  member: Member;
  completedSessionsCount: number;
  sessions: Session[];
  recordsBySession: Record<string, ExerciseRecord[]>;
  onUpdate: () => void;
}) {
  const today = getTodayISO();
  const [current, setCurrent] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(today);
  const [showAdd, setShowAdd] = useState(false);
  const [newTime, setNewTime] = useState("10:00");
  const [newTitle, setNewTitle] = useState("");
  const [savingSession, setSavingSession] = useState(false);
  const [completingId, setCompletingId] = useState<string | null>(null);

  const year = current.getFullYear();
  const month = current.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array(firstDay).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  const pad = (n: number) => String(n).padStart(2, "0");
  const toISO = (day: number) => `${year}-${pad(month + 1)}-${pad(day)}`;

  const sessionsByDate = new Map<string, Session[]>();
  sessions.forEach((s) => {
    if (!sessionsByDate.has(s.date)) sessionsByDate.set(s.date, []);
    sessionsByDate.get(s.date)!.push(s);
  });

  const nextUpcomingId =
    [...sessions]
      .filter((s) => s.status === "scheduled" && s.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date))[0]?.id ?? null;

  const dayStatus = (list: Session[] | undefined): DayStatus | null => {
    if (!list || list.length === 0) return null;
    const completed = list.filter((s) => s.status === "completed");
    if (completed.length > 0) {
      const hasRecords = completed.some((s) => (recordsBySession[s.id]?.length ?? 0) > 0);
      return hasRecords ? "logged" : "unlogged";
    }
    if (list.some((s) => s.status === "cancelled")) return "cancelled";
    return "scheduled";
  };

  const selectedList = (sessionsByDate.get(selectedDate) ?? [])
    .slice()
    .sort((a, b) => (a.time ?? "").localeCompare(b.time ?? ""));

  const isCurrentMonth = year === new Date().getFullYear() && month === new Date().getMonth();

  // 개인 출석 요약 — 완료는 세션 관리와 동일한 completedSessionsCount를 그대로
  // 사용해 두 섹션의 숫자가 항상 같은 모수로 일치하게 한다
  const cancelledCount = sessions.filter((s) => s.status === "cancelled").length;
  const decidedCount = completedSessionsCount + cancelledCount;
  const attendanceRate = decidedCount > 0 ? Math.round((completedSessionsCount / decidedCount) * 100) : null;
  const fourWeeksAgo = addDaysISO(today, -27);
  const recentCompletedCount = sessions.filter((s) => s.status === "completed" && s.date >= fourWeeksAgo).length;
  const weeklyPace = Math.round((recentCompletedCount / 4) * 10) / 10;

  const addSession = async () => {
    setSavingSession(true);
    const { data: existing } = await supabase
      .from("sessions").select("session_number").eq("member_id", memberId)
      .order("session_number", { ascending: false }).limit(1);
    const nextNum = existing && existing.length > 0 ? (existing[0].session_number ?? 0) + 1 : 1;
    await supabase.from("sessions").insert({
      member_id: memberId, date: selectedDate, time: newTime,
      title: newTitle.trim() || null, status: "scheduled", session_number: nextNum,
    });
    setSavingSession(false);
    setShowAdd(false);
    setNewTitle("");
    onUpdate();
  };

  /* 출석 완료 + 세션 차감 동시 처리 — used_sessions는 저장된 값에 +1 하는 대신
     "실제 완료 건수 + 1"로 다시 계산해 넣는다. 과거에 어떤 이유로든 저장값이
     실제 완료 건수와 어긋나 있었더라도, 출석 처리를 할 때마다 정답으로 되돌아온다 */
  const completeSession = async (session: Session) => {
    if (session.status === "completed") return;
    setCompletingId(session.id);
    await supabase.from("sessions").update({ status: "completed" }).eq("id", session.id);
    if (completedSessionsCount < member.total_sessions) {
      await supabase
        .from("members")
        .update({ used_sessions: completedSessionsCount + 1 })
        .eq("id", member.id);
    }
    setCompletingId(null);
    onUpdate();
  };

  return (
    <section className="px-5 flex flex-col gap-4">
      <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 17 }}>
        캘린더 · 출석 &amp; 운동 기록
      </h2>

      {/* 개인 출석 요약 — 캘린더 상단에서 핵심 출석 통계를 먼저 확인.
          완료/결석·취소를 한 칸에 욱여넣지 않고 각자 라벨을 둬 혼동을 없앤다 */}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl flex items-center justify-between px-3.5 py-3" style={{ background: "#141414", border: "1px solid rgba(255,255,255,0.06)" }}>
          <span className="text-[11px] font-cond text-ink-3">출석률</span>
          <span className="font-display text-ink-0 tabular-nums leading-none" style={{ fontSize: 18 }}>
            {attendanceRate === null ? "—" : `${attendanceRate}%`}
          </span>
        </div>
        <div className="rounded-xl flex items-center justify-between px-3.5 py-3" style={{ background: "#141414", border: "1px solid rgba(255,255,255,0.06)" }}>
          <span className="text-[11px] font-cond text-ink-3">주간 방문 페이스</span>
          <span className="font-display text-ink-0 tabular-nums leading-none" style={{ fontSize: 18 }}>
            주 {weeklyPace}회
          </span>
        </div>
        <div className="rounded-xl flex items-center justify-between px-3.5 py-3" style={{ background: "#141414", border: "1px solid rgba(255,255,255,0.06)" }}>
          <span className="text-[11px] font-cond text-ink-3">완료</span>
          <span className="font-display text-ink-0 tabular-nums leading-none" style={{ fontSize: 18 }}>
            {completedSessionsCount}회
          </span>
        </div>
        <div className="rounded-xl flex items-center justify-between px-3.5 py-3" style={{ background: "#141414", border: "1px solid rgba(255,255,255,0.06)" }}>
          <span className="text-[11px] font-cond text-ink-3">결석·취소</span>
          <span className="font-display text-ink-0 tabular-nums leading-none" style={{ fontSize: 18 }}>
            {cancelledCount}회
          </span>
        </div>
      </div>

      <div className="rounded-2xl border border-white/[0.06] flex flex-col" style={{ background: "#141414" }}>
        <div className="p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <button
              onClick={() => setCurrent(new Date(year, month - 1, 1))}
              className="w-9 h-9 rounded-full bg-pt-2 flex items-center justify-center text-ink-1 hover:bg-pt-4"
            >
              <ChevronLeft size={16} />
            </button>
            <div className="flex items-center gap-2">
              <h3 className="font-display text-lg text-ink-0 tracking-wider leading-none">
                {year}년 {month + 1}월
              </h3>
              {!isCurrentMonth && (
                <button
                  onClick={() => { setCurrent(new Date()); setSelectedDate(today); }}
                  className="tap-haptic px-2 py-1 rounded-full font-cond font-bold text-[10px] leading-none"
                  style={{ background: "rgba(211,255,82,0.1)", color: "var(--volt)", border: "1px solid var(--volt-glow-2)" }}
                >
                  오늘
                </button>
              )}
            </div>
            <button
              onClick={() => setCurrent(new Date(year, month + 1, 1))}
              className="w-9 h-9 rounded-full bg-pt-2 flex items-center justify-center text-ink-1 hover:bg-pt-4"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1">
            {["일", "월", "화", "수", "목", "금", "토"].map((d, i) => (
              <div
                key={d}
                className="text-center text-[10px] font-cond font-bold py-1 leading-none"
                style={{ color: i === 0 ? "#ff5577" : i === 6 ? "#4488ff" : "var(--ink-2)" }}
              >
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {cells.map((day, i) => {
              if (!day) return <div key={`e-${i}`} className="h-10" />;
              const iso = toISO(day);
              const list = sessionsByDate.get(iso);
              const status = dayStatus(list);
              const isToday = iso === today;
              const isSelected = iso === selectedDate;
              const isNext = list?.some((s) => s.id === nextUpcomingId) ?? false;

              return (
                <button
                  key={iso}
                  onClick={() => { setSelectedDate(iso); setShowAdd(false); }}
                  className="h-10 rounded-full font-cond font-bold text-sm transition-all relative leading-none"
                  style={{
                    // 선택 상태는 다른 선택 칩들과 같은 중립 대비(흰 배경 + 검정 글자)로
                    // 통일 — 볼트 그라데이션+글로우는 너무 밝아 과한 강조였다
                    background: isSelected ? "var(--ink-0)" : "transparent",
                    boxShadow: !isSelected && isNext ? "0 0 0 1px var(--volt-glow-2) inset" : "none",
                    color: isSelected ? "var(--pt-0)" : isToday ? "var(--volt)" : "var(--ink-1)",
                  }}
                >
                  {day}
                  {status && !isSelected && (
                    <span
                      className="absolute bottom-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: STATUS_COLOR[status] }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 flex-wrap text-[10px] font-cond text-ink-3 leading-none pt-1">
            {STATUS_LEGEND.map(({ key, label }) => (
              <span key={key} className="flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: STATUS_COLOR[key] }} />
                {label}
              </span>
            ))}
          </div>
        </div>

        {/* 선택된 날짜 상세 — 출결 상태 + 운동 기록 요약 확인, 수업 추가·출석 처리 */}
        <div className="px-5 py-4 flex flex-col gap-3" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
          <div className="flex items-center justify-between gap-3">
            <p className="font-cond font-bold text-ink-0 text-sm leading-tight">{formatKoreanDate(selectedDate)}</p>
            {selectedList.length === 0 && (
              <button
                onClick={() => setShowAdd((v) => !v)}
                className="tap-haptic flex items-center gap-1 px-2.5 py-1.5 rounded-full font-cond font-bold text-[11px] leading-none shrink-0"
                style={{ background: "rgba(211,255,82,0.1)", color: "var(--volt)", border: "1px solid var(--volt-glow-2)" }}
              >
                <Plus size={12} strokeWidth={3} />
                {showAdd ? "취소" : "수업 추가"}
              </button>
            )}
          </div>

          {showAdd && (
            <div className="pt-card flex flex-col gap-3 anim-fade-slide" style={{ padding: 16 }}>
              <div className="flex flex-col gap-2 min-w-0 overflow-hidden">
                <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">시간</label>
                <Input
                  type="time"
                  value={newTime}
                  onChange={(e) => setNewTime(e.target.value)}
                  className="w-full"
                  style={{ colorScheme: "dark" }}
                />
              </div>
              <Input placeholder="수업 제목 (선택)" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
              <button onClick={addSession} disabled={savingSession} className="btn-volt" style={{ minHeight: 44 }}>
                {savingSession ? "추가 중..." : "수업 추가"}
              </button>
            </div>
          )}

          {selectedList.length === 0 && !showAdd && (
            <p className="text-ink-3 text-sm font-cond text-center py-3">예정된 수업이 없습니다</p>
          )}

          {selectedList.map((s) => {
            const records = recordsBySession[s.id] ?? [];
            return (
              <div key={s.id} className="flex flex-col gap-2 rounded-xl p-3" style={{ background: "rgba(255,255,255,0.03)" }}>
                <div className="flex items-center gap-2.5">
                  {s.time && (
                    <span className="font-cond text-ink-3 text-[11px] tabular-nums shrink-0">{s.time}</span>
                  )}
                  <p className="flex-1 min-w-0 text-sm font-cond font-semibold text-ink-0 truncate">
                    {s.title || "제목 없음"}
                  </p>
                  <span
                    className="px-1.5 py-0.5 rounded-md font-cond font-bold text-[9px] leading-none shrink-0"
                    style={
                      s.status === "completed"
                        ? { background: "rgba(211,255,82,0.12)", color: "var(--volt)" }
                        : s.status === "cancelled"
                        ? { background: "rgba(255,59,59,0.12)", color: "var(--danger)" }
                        : { background: "rgba(255,255,255,0.06)", color: "var(--ink-2)" }
                    }
                  >
                    {s.status === "completed" ? "완료" : s.status === "cancelled" ? "결석·취소" : "예정"}
                  </span>
                  {s.status === "scheduled" ? (
                    <button
                      onClick={() => completeSession(s)}
                      disabled={completingId === s.id}
                      title="출석 완료"
                      className="tap-haptic w-7 h-7 rounded-full flex items-center justify-center shrink-0"
                      style={{ background: "rgba(211,255,82,0.12)", color: "var(--volt)" }}
                    >
                      {completingId === s.id
                        ? <Loader2 size={12} className="animate-spin" />
                        : <Check size={13} strokeWidth={3} />}
                    </button>
                  ) : s.status === "cancelled" ? (
                    <XIcon size={14} className="text-ink-4 shrink-0" />
                  ) : null}
                </div>

                {s.status === "completed" && (
                  records.length > 0 ? (
                    <div className="flex flex-col gap-1 pl-1">
                      {records.map((r) => (
                        <div key={r.id} className="flex items-center justify-between gap-3 text-xs">
                          <span className="font-cond font-semibold text-ink-1 truncate">{r.exercise_name}</span>
                          <span className="font-mono-num text-ink-3 tabular-nums shrink-0" style={{ fontSize: 11 }}>
                            {r.weight ? `${r.weight}kg × ` : ""}{r.reps ?? 0}회 × {r.sets ?? 0}세트
                          </span>
                        </div>
                      ))}
                      {s.feedback && (
                        <p className="text-[10px] font-cond text-ink-3 leading-relaxed mt-1">피드백: {s.feedback}</p>
                      )}
                    </div>
                  ) : (
                    <p className="text-[11px] font-cond pl-1" style={{ color: "var(--warn)" }}>
                      운동 기록이 아직 없습니다
                    </p>
                  )
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* ════════════════════════════════════════════════════════════════
   회원 정보 · CS — 생년월일/성별/목표(조회) + 불편·주의 부위/코칭·CS 메모(수정)
   + 비밀번호 재설정
   ════════════════════════════════════════════════════════════════ */
function ProfileSection({
  member, onUpdate,
}: {
  member: Member;
  onUpdate: () => void;
}) {
  const [phone, setPhone] = useState(member.phone ?? "");
  const [notes, setNotes] = useState(member.notes ?? "");
  const [assessment, setAssessment] = useState(member.trainer_assessment ?? "");
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [showResetPassword, setShowResetPassword] = useState(false);

  useEffect(() => {
    setPhone(member.phone ?? "");
    setNotes(member.notes ?? "");
    setAssessment(member.trainer_assessment ?? "");
  }, [member.phone, member.notes, member.trainer_assessment]);

  const save = async () => {
    setSaving(true);
    const { error } = await supabase
      .from("members")
      .update({
        phone: phone.trim() || null,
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
        회원 정보 · CS
      </h2>

      <div className="flex flex-col gap-2.5">
        {[
          ["생년월일", getAge(member.birth_date) ? `${member.birth_date} (만 ${getAge(member.birth_date)}세)` : member.birth_date ?? "—"],
          ["성별", member.gender === "male" ? "남성" : member.gender === "female" ? "여성" : "—"],
          ["목표", member.goal ?? "—"],
          ["트랙", member.program_track === "rehab_senior" ? "시니어·재활" : "근력·퍼포먼스"],
        ].map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-3 text-sm">
            <span className="text-ink-3 font-cond shrink-0">{label}</span>
            <span className="font-cond font-semibold text-ink-0 text-right truncate">{value}</span>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        <label className="text-[9px] font-cond text-ink-3 uppercase tracking-wider leading-none">연락처</label>
        <Input
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="010-0000-0000"
        />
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
        <label className="text-[9px] font-cond text-ink-3 uppercase tracking-wider leading-none">코칭 · CS 메모</label>
        <p className="text-[10px] font-cond text-ink-4 leading-relaxed">
          상담·CS 응대 내용과 코칭 소견을 기록하는 공간입니다. 회원 화면에는 표시되지 않습니다.
        </p>
        <textarea
          value={assessment}
          onChange={(e) => setAssessment(e.target.value)}
          placeholder="예: 요추 안정성 향상 중. 재등록 상담 시 가격 문의 있었음..."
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
        {saving ? "저장 중..." : savedFlash ? "✓ 저장됨" : "정보 저장"}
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
