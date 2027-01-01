"use client";

import { useEffect, useState, useCallback, useRef, use } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, Save, CheckCircle2, Check,
  Loader2, KeyRound, X as XIcon, ChevronLeft, ChevronRight,
  Trash2, Pause, Copy, Camera, ImagePlus, NotebookPen, MoreHorizontal,
  Phone, MessageCircle, AlertTriangle,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { getCurrentUser } from "@/lib/auth";
import type {
  Member, Session, ExerciseRecord, PersonalLog, RegistrationEvent,
  MemberAdjustmentLog, MemberStatusImage,
} from "@/lib/types";
import { getAge } from "@/lib/types";
import { formatKoreanDate, getTodayISO, daysUntilISO, addDaysISO } from "@/lib/utils";
import { parseMemo } from "@/lib/workoutMemo";
import { calculateRemainingSessions } from "@/lib/sessionQuota";
import { buildKakaoMessage, recordCopiedNotification, type KakaoNotifyType } from "@/lib/kakaoNotify";
import { uploadMemberStatusImage, getMemberStatusImageUrl, deleteMemberStatusImage } from "@/lib/statusImageStorage";
import { toKoreanErrorMessage } from "@/lib/errorMessages";
import { PAYMENT_METHOD_LABEL, SETTLEMENT_STATUS_LABEL } from "@/lib/registrationLabels";
import { MODAL_INPUT, modalCtaClass, modalCancelClass, modalDangerCtaClass, modalSegmentClass } from "@/lib/uiPresets";
import { Input } from "@/components/ui/input";
import { ResetMemberPasswordModal } from "@/components/trainer/ResetMemberPasswordModal";
import { SessionEditModal } from "@/components/trainer/SessionEditModal";
import { DateField } from "@/components/trainer/DateField";

const FEELING_LABEL: Record<string, string> = {
  full: "제대로 함",
  light: "가볍게 풀음",
  barely: "겨우 해냄",
};

type Segment = "calendar" | "crm" | "info";
const SEGMENTS: { key: Segment; label: string }[] = [
  { key: "calendar", label: "캘린더·출석" },
  { key: "crm", label: "등록·정산" },
  { key: "info", label: "정보·CS" },
];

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
  const [adjustmentLogs, setAdjustmentLogs] = useState<MemberAdjustmentLog[]>([]);
  const [statusImages, setStatusImages] = useState<MemberStatusImage[]>([]);
  const [showSessionEdit, setShowSessionEdit] = useState(false);
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [segment, setSegment] = useState<Segment>("calendar");

  const loadData = useCallback(async () => {
    const [{ data: m }, { data: s }, { data: pl }, { data: re }, { data: al }, { data: si }] =
      await Promise.all([
        supabase.from("members").select("*").eq("id", id).maybeSingle(),
        supabase.from("sessions").select("*").eq("member_id", id).order("date", { ascending: false }),
        supabase.from("personal_logs").select("*").eq("member_id", id).order("log_date", { ascending: false }),
        supabase.from("registration_events").select("*").eq("member_id", id).order("event_date", { ascending: false }),
        supabase.from("member_adjustment_logs").select("*").eq("member_id", id).order("log_date", { ascending: false }),
        supabase.from("member_status_images").select("*").eq("member_id", id).order("captured_at", { ascending: false }),
      ]);

    setMember(m as Member | null);
    const sessList = (s ?? []) as Session[];
    setSessions(sessList);
    setPersonalLogs((pl ?? []) as PersonalLog[]);
    setRegistrationEvents((re ?? []) as RegistrationEvent[]);
    setAdjustmentLogs((al ?? []) as MemberAdjustmentLog[]);
    setStatusImages((si ?? []) as MemberStatusImage[]);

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
  // sessions 레코드로 통일 계산 — 세그먼트가 나뉘어도 상단 헤더·등록·정산·
  // 캘린더 전부 같은 숫자를 참조하게 한다. lib/sessionQuota.ts의 기준(완료·
  // 결석 둘 다 회차를 소진한 것으로 본다)과 일치시켜, 스케줄 탭(RosterCard)이
  // 쓰는 것과 동일한 "소진 횟수" 정의를 이 페이지에서도 그대로 따른다.
  const { usedCount: consumedCount } = calculateRemainingSessions(member.total_sessions, sessions);
  const completedCount = sessions.filter((s) => s.status === "completed").length;
  const remaining = Math.max(member.total_sessions - consumedCount, 0);

  return (
    <main className="min-h-screen bg-pt-0 pb-24">
      <MemberHeader
        member={member}
        remaining={remaining}
        segment={segment}
        onChangeSegment={setSegment}
        onBack={() => router.back()}
        onOpenSessionEdit={() => setShowSessionEdit(true)}
        onUpdate={loadData}
      />

      <div className="pt-container">
        <div className="mt-5 flex flex-col gap-9">
          {segment === "calendar" && (
            <MemberCalendarSection
              memberId={id}
              member={member}
              completedCount={completedCount}
              consumedCount={consumedCount}
              sessions={sessions}
              recordsBySession={recordsBySession}
              onUpdate={loadData}
            />
          )}

          {segment === "crm" && (
            <>
              <RegistrationHistorySection
                memberId={id}
                member={member}
                consumedCount={consumedCount}
                registrationEvents={registrationEvents}
                onUpdate={loadData}
              />
              <AdjustmentLogSection
                memberId={id}
                member={member}
                logs={adjustmentLogs}
                onUpdate={loadData}
              />
            </>
          )}

          {segment === "info" && (
            <>
              <ProfileSection member={member} personalLogs={personalLogs} onUpdate={loadData} />
              <StatusImageSection memberId={id} images={statusImages} onUpdate={loadData} />

              <section className="px-5">
                <button
                  onClick={() => setShowResetPassword(true)}
                  className="tap-haptic w-full flex items-center justify-center gap-1.5 py-3 text-xs font-cond font-semibold text-ink-3 hover:text-ink-1 transition-colors"
                >
                  <KeyRound size={12} />
                  비밀번호 재설정
                </button>
              </section>
            </>
          )}
        </div>
      </div>

      {showSessionEdit && (
        <SessionEditModal
          // used_sessions을 실제 소진 건수(완료+결석)로 보정해 전달 — 여기서
          // 저장만 눌러도 저장된 값이 실제 수업 이력 기준으로 자동 보정(자가 치유)된다
          member={{ ...member, used_sessions: consumedCount }}
          onClose={() => setShowSessionEdit(false)}
          onSaved={loadData}
        />
      )}

      {showResetPassword && (
        <ResetMemberPasswordModal
          memberId={member.id}
          memberName={member.name}
          onClose={() => setShowResetPassword(false)}
        />
      )}
    </main>
  );
}

/* ════════════════════════════════════════════════════════════════
   상단 고정 헤더 — 이름/트랙, 잔여+회차 충전·조정, 수강기간(읽기 전용,
   비어 있으면 "미설정"), 3개 세그먼트 탭. 스크롤해도 항상 보인다.
   ════════════════════════════════════════════════════════════════ */
function MemberHeader({
  member, remaining, segment, onChangeSegment, onBack, onOpenSessionEdit, onUpdate,
}: {
  member: Member;
  remaining: number;
  segment: Segment;
  onChangeSegment: (s: Segment) => void;
  onBack: () => void;
  onOpenSessionEdit: () => void;
  onUpdate: () => void;
}) {
  const [savingTrack, setSavingTrack] = useState(false);

  const toggleTrack = async () => {
    if (savingTrack) return;
    const next: Member["program_track"] = member.program_track === "rehab_senior" ? "strength" : "rehab_senior";
    setSavingTrack(true);
    try {
      const { error } = await supabase.from("members").update({ program_track: next }).eq("id", member.id);
      if (error) { alert(`변경 실패: ${toKoreanErrorMessage(error)}`); return; }
      onUpdate();
    } finally {
      setSavingTrack(false);
    }
  };

  const dLeft = member.membership_end_date ? daysUntilISO(member.membership_end_date) : null;
  const expiryLabel =
    dLeft === null ? null
    : dLeft < 0 ? `만료 ${Math.abs(dLeft)}일 지남`
    : dLeft === 0 ? "오늘 만료"
    : `D-${dLeft}`;
  const expiryImminent = dLeft !== null && dLeft <= 7;

  return (
    <header
      className="sticky top-0 z-30"
      style={{ background: "rgba(5,5,5,0.92)", backdropFilter: "blur(16px)", borderBottom: "1px solid rgba(255,255,255,0.06)" }}
    >
      <div className="pt-container">
        <div className="px-5 pt-10 pb-2 flex items-center gap-3 safe-pt">
          <button
            onClick={onBack}
            className="tap-haptic w-10 h-10 rounded-full bg-pt-3 flex items-center justify-center text-ink-1 hover:bg-pt-4 shrink-0"
          >
            <ArrowLeft size={17} />
          </button>
          <div className="flex-1 min-w-0 flex items-center gap-2">
            <h1 className="font-display text-xl text-ink-0 tracking-wider leading-none truncate">
              {member.name}
            </h1>
            <button
              onClick={toggleTrack}
              disabled={savingTrack}
              className="tap-haptic shrink-0 px-2 py-1 rounded-md font-cond font-bold text-[10px] leading-none"
              style={
                member.program_track === "rehab_senior"
                  ? { background: "rgba(255,255,255,0.06)", color: "var(--ink-2)" }
                  : { background: "rgba(211,255,82,0.1)", color: "var(--volt)" }
              }
            >
              {member.program_track === "rehab_senior" ? "시니어·재활" : "근력"}
            </button>
          </div>
          <button
            onClick={onOpenSessionEdit}
            className="tap-haptic flex items-center gap-2 pl-3 pr-2.5 py-1.5 rounded-full shrink-0"
            style={{
              background: remaining <= 3 ? "rgba(255,59,59,0.10)" : "var(--pt-3)",
              border: `1px solid ${remaining <= 3 ? "rgba(255,59,59,0.4)" : "var(--pt-5)"}`,
            }}
          >
            {remaining === 0 && <AlertTriangle size={12} className="text-danger shrink-0" />}
            <span
              className="font-cond font-bold text-sm tabular-nums leading-none"
              style={{ color: remaining <= 3 ? "var(--danger)" : "var(--ink-0)" }}
            >
              {remaining === 0 ? "재등록 필요" : `${remaining}회 남음`}
            </span>
            <span className="text-[10px] font-cond text-ink-3 leading-none">충전·조정</span>
          </button>
        </div>

        <div className="px-5 pb-3 flex items-center justify-between gap-3">
          <p className="text-[11px] font-cond text-ink-3 tabular-nums leading-none">
            {member.start_date ?? "미정"} ~ {member.membership_end_date ?? "미정"}
          </p>
          {expiryLabel && (
            <span
              className="font-cond font-bold text-[11px] leading-none shrink-0"
              style={{ color: expiryImminent ? "var(--danger)" : "var(--ink-3)" }}
            >
              {expiryLabel}
            </span>
          )}
        </div>

        <div className="px-5 pb-3">
          <div className="flex p-1 gap-1 rounded-xl" style={{ background: "var(--pt-2)" }}>
            {SEGMENTS.map((s) => (
              <button
                key={s.key}
                onClick={() => onChangeSegment(s.key)}
                className="tap-haptic flex-1 py-2 rounded-lg font-cond font-bold text-xs leading-none transition-colors"
                style={segment === s.key ? { background: "var(--ink-0)", color: "var(--pt-0)" } : { color: "var(--ink-3)" }}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </header>
  );
}

const RENEWAL_STATUS_LABEL: Record<Member["renewal_status"], string> = {
  not_contacted: "안내 전", in_discussion: "상담 중", confirmed: "확정", on_hold: "홀딩",
};

/* ════════════════════════════════════════════════════════════════
   [등록·정산] CRM — 등록·결제 이력: 결제일/등록 회차/수강기간/신규·재등록
   구분/결제 금액·수단/정산 상태/메모를 이력으로 보고, 새 등록·재등록을
   추가하면 총 등록 회차·수강기간에도 반영
   ════════════════════════════════════════════════════════════════ */
function RegistrationHistorySection({
  memberId, member, consumedCount, registrationEvents, onUpdate,
}: {
  memberId: string;
  member: Member;
  consumedCount: number;
  registrationEvents: RegistrationEvent[];
  onUpdate: () => void;
}) {
  const router = useRouter();
  const [showAdd, setShowAdd] = useState(false);
  const [editingEvent, setEditingEvent] = useState<RegistrationEvent | null>(null);
  const [deletingEvent, setDeletingEvent] = useState<RegistrationEvent | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [actionMenuEvent, setActionMenuEvent] = useState<RegistrationEvent | null>(null);
  const [paymentDate, setPaymentDate] = useState(getTodayISO());
  const [sessionsAdded, setSessionsAdded] = useState("10");
  const [kind, setKind] = useState<"new" | "renewal">(registrationEvents.length === 0 ? "new" : "renewal");
  const [periodStart, setPeriodStart] = useState(member.start_date ?? "");
  const [periodEnd, setPeriodEnd] = useState(member.membership_end_date ?? "");
  const [amount, setAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<NonNullable<RegistrationEvent["payment_method"]>>("card");
  const [settlementStatus, setSettlementStatus] = useState<RegistrationEvent["settlement_status"]>("paid");
  const [memo, setMemo] = useState("");
  const [reflectsTotal, setReflectsTotal] = useState(true);
  const [saving, setSaving] = useState(false);

  const sorted = [...registrationEvents].sort(
    (a, b) => b.event_date.localeCompare(a.event_date) || b.created_at.localeCompare(a.created_at)
  );
  // "누적 등록 N건" 같은 모호한 합산 대신, 이 회원에게 실제로 몇 번째 등록인지
  // 보여주기 위한 차수 — 결제일(동일하면 생성 순서) 오름차순으로 매긴 순번
  const ordinalById = new Map<string, number>();
  [...registrationEvents]
    .sort((a, b) => a.event_date.localeCompare(b.event_date) || a.created_at.localeCompare(b.created_at))
    .forEach((ev, i) => ordinalById.set(ev.id, i + 1));
  const totalPaidAmount = sorted
    .filter((ev) => ev.settlement_status === "paid")
    .reduce((sum, ev) => sum + (ev.amount ?? 0), 0);
  const unpaidAmount = sorted
    .filter((ev) => ev.settlement_status === "unpaid")
    .reduce((sum, ev) => sum + (ev.amount ?? 0), 0);

  const formatPeriod = (start: string | null, end: string | null) => {
    if (!start && !end) return "기간 미정";
    return `${start || "미정"} ~ ${end || "미정"}`;
  };

  // 결제일 내림차순으로 이미 정렬된 sorted를 월(YYYY-MM) 단위로 묶어
  // "2026년 12월"처럼 그룹 헤더를 붙일 수 있게 한다
  const monthGroups: { month: string; events: RegistrationEvent[] }[] = [];
  for (const ev of sorted) {
    const month = ev.event_date.slice(0, 7);
    const last = monthGroups[monthGroups.length - 1];
    if (last && last.month === month) last.events.push(ev);
    else monthGroups.push({ month, events: [ev] });
  }
  const formatMonthLabel = (ym: string) => {
    const [y, m] = ym.split("-");
    return `${y}년 ${Number(m)}월`;
  };

  const remaining = Math.max(member.total_sessions - consumedCount, 0);
  const progressPct = member.total_sessions > 0
    ? Math.min(100, Math.max(0, Math.round((consumedCount / member.total_sessions) * 100)))
    : 0;

  // 저장 요청 전에 항목별로 검사해 어떤 입력이 문제인지 바로 알려준다 —
  // DB에 보내고 나서야 스키마 오류로 실패하는 것과 구분하기 위함
  const validateForm = (): string | null => {
    if (!paymentDate) return "결제일을 선택해 주세요.";
    const added = Number(sessionsAdded);
    if (!added || added <= 0) return "추가 회차를 1회 이상 입력해 주세요.";
    const amountNum = amount.trim() === "" ? null : Number(amount);
    if (amountNum === null || Number.isNaN(amountNum) || amountNum < 0) return "결제 금액을 입력해 주세요.";
    if (periodStart && periodEnd && periodEnd < periodStart) return "수강 만료일은 시작일 이후로 선택해 주세요.";
    return null;
  };

  const resetForm = () => {
    setEditingEvent(null);
    setPaymentDate(getTodayISO());
    setSessionsAdded("10");
    setKind("renewal");
    setPeriodStart(member.start_date ?? "");
    setPeriodEnd(member.membership_end_date ?? "");
    setAmount("");
    setPaymentMethod("card");
    setSettlementStatus("paid");
    setMemo("");
    setReflectsTotal(true);
  };

  const openAdd = () => {
    resetForm();
    setShowAdd((v) => !v);
  };

  // 등록 이력이 아예 없는 회원(기존 세션만 있던 레거시 데이터)을 위해, 현재
  // total_sessions/수강기간 그대로 "초기 등록 기록"을 미리 채워 준다.
  // reflectsTotal은 끈 채로 열어서 — 이미 반영돼 있는 숫자를 또 더하지 않는다.
  const openInitialBackfill = () => {
    setEditingEvent(null);
    setPaymentDate(member.start_date || getTodayISO());
    setSessionsAdded(String(member.total_sessions || 1));
    setKind("new");
    setPeriodStart(member.start_date ?? "");
    setPeriodEnd(member.membership_end_date ?? "");
    setAmount("");
    setPaymentMethod("card");
    setSettlementStatus("paid");
    setMemo("기존 세션 기준 초기 등록 기록 보완");
    setReflectsTotal(false);
    setShowAdd(true);
  };

  const openEdit = (ev: RegistrationEvent) => {
    setEditingEvent(ev);
    setPaymentDate(ev.event_date);
    setSessionsAdded(String(ev.sessions_added));
    setKind(ev.registration_type);
    setPeriodStart(ev.period_start ?? "");
    setPeriodEnd(ev.period_end ?? "");
    setAmount(ev.amount !== null ? String(ev.amount) : "");
    setPaymentMethod(ev.payment_method ?? "card");
    setSettlementStatus(ev.settlement_status);
    setMemo(ev.memo ?? "");
    setReflectsTotal(ev.reflects_total);
    setShowAdd(true);
  };

  const addRegistration = async () => {
    const validationError = validateForm();
    if (validationError) { alert(validationError); return; }
    const added = Number(sessionsAdded);
    setSaving(true);
    try {
      const { error: evError } = await supabase.from("registration_events").insert({
        member_id: memberId,
        event_date: paymentDate,
        sessions_added: added,
        registration_type: kind,
        period_start: periodStart || null,
        period_end: periodEnd || null,
        amount: amount ? Number(amount) : null,
        payment_method: paymentMethod,
        settlement_status: settlementStatus,
        memo: memo.trim() || null,
        reflects_total: reflectsTotal,
      });
      if (evError) {
        alert(`저장 실패: ${toKoreanErrorMessage(evError)}`);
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
          alert(`회원 정보 반영 실패: ${toKoreanErrorMessage(memberError)}`);
          return;
        }
      }

      setShowAdd(false);
      resetForm();
      onUpdate();
    } finally {
      setSaving(false);
    }
  };

  // 이력 수정 — 회차 반영분이 있던 행이면 "이전 반영분 vs 새 반영분" 차이만큼만
  // total_sessions을 조정해 중복 반영 없이 정확히 맞춘다. 수강기간은 과거 이력을
  // 고치는 동작이 현재 회원 정보를 덮어쓰지 않도록 수정 시에는 반영하지 않는다
  const saveEdit = async () => {
    if (!editingEvent) return;
    const validationError = validateForm();
    if (validationError) { alert(validationError); return; }
    const added = Number(sessionsAdded);
    setSaving(true);
    try {
      const { error: evError } = await supabase
        .from("registration_events")
        .update({
          event_date: paymentDate,
          sessions_added: added,
          registration_type: kind,
          period_start: periodStart || null,
          period_end: periodEnd || null,
          amount: amount ? Number(amount) : null,
          payment_method: paymentMethod,
          settlement_status: settlementStatus,
          memo: memo.trim() || null,
          reflects_total: reflectsTotal,
        })
        .eq("id", editingEvent.id);
      if (evError) {
        alert(`수정 실패: ${toKoreanErrorMessage(evError)}`);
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
          alert(`회원 정보 반영 실패: ${toKoreanErrorMessage(memberError)}`);
          return;
        }
      }

      setShowAdd(false);
      resetForm();
      onUpdate();
    } finally {
      setSaving(false);
    }
  };

  // 실수로 결제 이력을 지워버리는 사고를 막기 위해 네이티브 confirm 대신
  // 전용 모달로 한 번 더 확인한다 — 환불/취소 처리가 필요하면 삭제 대신
  // 정산 상태를 "환불"로 바꾸는 쪽을 권장 문구로 안내한다
  const confirmDelete = async () => {
    if (!deletingEvent) return;
    setDeleting(true);
    try {
      const { error: evError } = await supabase.from("registration_events").delete().eq("id", deletingEvent.id);
      if (evError) { alert(`삭제 실패: ${toKoreanErrorMessage(evError)}`); return; }

      if (deletingEvent.reflects_total) {
        await supabase
          .from("members")
          .update({ total_sessions: Math.max(0, member.total_sessions - deletingEvent.sessions_added) })
          .eq("id", memberId);
      }
      setDeletingEvent(null);
      onUpdate();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="px-5 flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 17 }}>
          등록 · 결제 이력
        </h2>
        <button
          onClick={openAdd}
          className="tap-haptic px-3 py-1.5 rounded-lg font-cond font-semibold text-[11px] leading-none shrink-0 border border-white/[0.1] text-ink-2 hover:text-ink-0 hover:border-white/[0.18] transition-colors"
        >
          {showAdd ? "취소" : "재등록"}
        </button>
      </div>

      {/* 다른 회원을 바로 이어서 등록·정산하고 싶을 때 트레이너 메인의
          "통합 등록·정산" 화면으로 — 박스 없는 순수 텍스트 링크로, 여기서는
          이 회원 이력만 보고 연속 처리가 필요하면 그쪽으로 넘어가 동선을 분리한다 */}
      <button
        onClick={() => router.push(`/trainer?tab=members&view=registration&member=${memberId}`)}
        className="tap-haptic self-start font-cond text-[11px] leading-none text-ink-3 hover:text-ink-1 -mt-1"
      >
        월간 정산에서 보기 →
      </button>

      {/* 세션 현황 + 총 결제 금액을 하나의 요약 카드로 통합 — 위 블록은 진행
          바(consumedCount는 헤더·스케줄 탭과 동일한 완료+결석 소진 기준),
          아래 한 줄은 결제 금액·등록 차수를 "총 결제 600,000원 · 1차 등록"처럼
          간략히만 보여준다(상세 내역은 아래 결제 이력 카드에서 확인) */}
      <div className="rounded-2xl flex flex-col border border-white/[0.06]" style={{ background: "#141414" }}>
        <div className="flex flex-col gap-2.5 px-4 py-3.5">
          <div className="flex items-center justify-between gap-3">
            <span className="font-cond text-ink-3 text-[11px] leading-none">
              <span title="완료 + 결석 처리된 회차를 합친 누적 수치입니다">진행</span>{" "}
              <b className="text-ink-0 tabular-nums">{consumedCount}</b> / <b className="text-ink-0 tabular-nums">{member.total_sessions}</b>회
            </span>
            <span
              className="font-cond font-bold tabular-nums leading-none"
              style={{ fontSize: 15, color: remaining === 0 ? "var(--danger)" : "#fff" }}
            >
              잔여 {remaining}회
            </span>
          </div>
          <div className="progress-track" style={{ height: 7 }}>
            <div
              className="progress-fill"
              style={{
                width: `${progressPct}%`,
                background: "linear-gradient(180deg, #2FD172 0%, #169C53 100%)",
                boxShadow: "none",
              }}
            />
          </div>
          <div className="text-[10px] font-cond text-ink-4 leading-none">
            진행률 {progressPct}%
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-white/[0.08]">
          <span className="text-[12px] font-cond font-semibold text-ink-1 tabular-nums">
            총 결제 {totalPaidAmount.toLocaleString()}원{registrationEvents.length > 0 ? ` · ${registrationEvents.length}차 등록` : ""}
          </span>
          {unpaidAmount > 0 && (
            <span className="text-[10px] font-cond shrink-0" style={{ color: "var(--warn)" }}>
              미수 {unpaidAmount.toLocaleString()}원
            </span>
          )}
        </div>
      </div>

      {remaining === 0 && (
        <div className="rounded-xl flex items-center gap-2 px-3.5 py-2.5" style={{ background: "rgba(255,59,59,0.08)", border: "1px solid rgba(255,59,59,0.3)" }}>
          <AlertTriangle size={14} className="text-danger shrink-0" />
          <p className="text-xs font-cond text-danger leading-relaxed">잔여 회차가 모두 소진됐습니다 — 재등록 안내가 필요합니다.</p>
        </div>
      )}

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
                className={modalSegmentClass(kind === k, "tap-haptic flex-1 py-2 rounded-xl font-cond font-bold text-xs")}
              >
                {k === "new" ? "신규 등록" : "재등록"}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-2 min-w-0">
              <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">결제일</label>
              <DateField value={paymentDate} onChange={setPaymentDate} placeholder="결제일 선택" className={MODAL_INPUT} />
            </div>
            <div className="flex flex-col gap-2 min-w-0">
              <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">추가 회차</label>
              <input
                type="number"
                inputMode="numeric"
                value={sessionsAdded}
                onChange={(e) => setSessionsAdded(e.target.value)}
                className={`pt-input text-center ${MODAL_INPUT}`}
                style={{ fontSize: 18 }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-2 min-w-0">
              <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">결제 금액</label>
              <input
                type="number"
                inputMode="numeric"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="예: 600000"
                className={`pt-input text-center ${MODAL_INPUT}`}
                style={{ fontSize: 16 }}
              />
            </div>
            <div className="flex flex-col gap-2 min-w-0">
              <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">결제 수단</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as NonNullable<RegistrationEvent["payment_method"]>)}
                className={`pt-input ${MODAL_INPUT}`}
                style={{ colorScheme: "dark" }}
              >
                {(Object.keys(PAYMENT_METHOD_LABEL) as (keyof typeof PAYMENT_METHOD_LABEL)[]).map((key) => (
                  <option key={key} value={key}>{PAYMENT_METHOD_LABEL[key]}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">정산 상태</label>
            <div className="flex gap-2">
              {(Object.keys(SETTLEMENT_STATUS_LABEL) as RegistrationEvent["settlement_status"][]).map((s) => (
                <button
                  key={s}
                  onClick={() => setSettlementStatus(s)}
                  className={modalSegmentClass(settlementStatus === s, "tap-haptic flex-1 py-2 rounded-xl font-cond font-bold text-xs")}
                >
                  {SETTLEMENT_STATUS_LABEL[s]}
                </button>
              ))}
            </div>
          </div>

          <label className="tap-haptic flex items-start gap-2.5 text-xs font-cond text-ink-2 leading-relaxed">
            <input
              type="checkbox"
              checked={reflectsTotal}
              onChange={(e) => setReflectsTotal(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-white shrink-0"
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
            <div className="flex flex-col gap-2 min-w-0">
              <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">수강 시작일</label>
              <DateField value={periodStart} onChange={setPeriodStart} placeholder="시작일 선택" />
            </div>
            <div className="flex flex-col gap-2 min-w-0">
              <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">수강 만료일</label>
              <DateField value={periodEnd} onChange={setPeriodEnd} placeholder="만료일 선택" />
            </div>
          </div>
          {editingEvent && (
            <p className="text-[10px] font-cond text-ink-4 leading-relaxed -mt-2">
              수정 시 수강기간은 현재 회원 정보에 자동 반영되지 않습니다 — 필요하면 아래 "홀딩·기간 변경"에서 직접 고쳐 주세요.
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
            className={modalCtaClass(saving, "w-full")}
          >
            {saving ? "저장 중..." : editingEvent ? "수정 완료" : "등록 이력 추가"}
          </button>
        </div>
      )}

      {/* 결제 이력 — 위 요약 카드에 총액·차수가 이미 보이므로 여기서는
          바로 단일 컨테이너 + divide-y로 이어지는 리스트만 보여준다 */}
      <div className="rounded-2xl overflow-hidden border border-white/[0.06]" style={{ background: "#141414" }}>
        {sorted.length === 0 ? (
          <div className="flex flex-col items-center gap-3 text-center px-4 py-6">
            <p className="text-ink-3 text-sm font-cond">등록·결제 이력이 없습니다</p>
            {member.total_sessions > 0 && !showAdd && (
              <button
                onClick={openInitialBackfill}
                className="tap-haptic px-4 py-2 rounded-xl font-cond font-bold text-xs"
                style={{ background: "rgba(255,255,255,0.06)", color: "var(--ink-1)" }}
              >
                현재 등록 정보로 초기 등록 기록 생성
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
          {monthGroups.map((group) => (
            <div key={group.month}>
              <div className="px-4 pt-4 pb-2">
                <span className="text-[10px] font-cond font-bold text-ink-4 uppercase tracking-wider">
                  {formatMonthLabel(group.month)}
                </span>
              </div>
              <div className="divide-y divide-white/[0.06]">
                {group.events.map((ev) => (
                  <div key={ev.id} className="flex flex-col gap-2 px-4 py-3.5 min-w-0">
                    {/* 1행 — N차 등록·회차(좌) ↔ 결제 금액(우, 가장 강조) — 금액이
                        길어져도 중간에 쏠리지 않도록 items-start + 좌측 flex-1 */}
                    <div className="flex items-start justify-between gap-3 min-w-0">
                      <div className="flex items-baseline gap-1.5 min-w-0 flex-1">
                        <span className="font-cond font-semibold text-sm text-white truncate">
                          {ordinalById.get(ev.id)}차 등록
                        </span>
                        <span className="font-cond font-semibold text-sm tabular-nums shrink-0 text-neutral-300">
                          {ev.sessions_added}회
                        </span>
                        {!ev.reflects_total && (
                          <span className="text-[10px] font-cond text-ink-4 shrink-0">(이력만)</span>
                        )}
                      </div>
                      <span className="font-display tabular-nums leading-none shrink-0 whitespace-nowrap text-right text-ink-0" style={{ fontSize: 19 }}>
                        {ev.amount !== null ? `${ev.amount.toLocaleString()}원` : "금액 미입력"}
                      </span>
                    </div>

                    {/* 2행 — 결제일·수단·정산상태(좌) ↔ 수강기간·더보기(우), 한 톤으로
                        통일(미수/환불만 경고색 유지)하고 ···는 세로 중앙 정렬로 고정 */}
                    <div className="flex items-center justify-between gap-3 min-w-0 text-[11px] font-cond text-neutral-400">
                      <div className="flex items-center gap-1 min-w-0 flex-1">
                        <span className="shrink-0 tabular-nums">
                          {ev.event_date.slice(5).replace("-", "/")}
                        </span>
                        <span className="shrink-0">·</span>
                        <span className="truncate">{ev.payment_method ? PAYMENT_METHOD_LABEL[ev.payment_method] : "결제수단 미입력"}</span>
                        <span className="shrink-0">·</span>
                        <span
                          className="shrink-0"
                          style={ev.settlement_status !== "paid" ? { color: ev.settlement_status === "unpaid" ? "var(--warn)" : "var(--danger)" } : undefined}
                        >
                          {SETTLEMENT_STATUS_LABEL[ev.settlement_status]}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="tabular-nums whitespace-nowrap">
                          {formatPeriod(ev.period_start, ev.period_end)}
                        </span>
                        <button
                          onClick={() => setActionMenuEvent(ev)}
                          aria-label="더 보기"
                          className="tap-haptic text-neutral-400 hover:text-ink-1 -mr-1 flex items-center"
                        >
                          <MoreHorizontal size={16} />
                        </button>
                      </div>
                    </div>

                    {ev.memo && <p className="text-[11px] font-cond text-ink-4 italic leading-relaxed">{ev.memo}</p>}
                  </div>
                ))}
              </div>
            </div>
          ))}
          </div>
        )}
      </div>

      {/* 카드마다 늘 보이던 "수정/삭제" 줄 대신, "⋯"를 눌렀을 때만 뜨는
          짧은 액션 시트 — 평소엔 카드 밀도를 낮게 유지한다 */}
      {actionMenuEvent && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70"
          onClick={(e) => e.target === e.currentTarget && setActionMenuEvent(null)}
        >
          <div
            className="w-full md:max-w-sm bg-pt-3 anim-fade-slide flex flex-col gap-1 p-2 safe-pb box-border"
            style={{ borderRadius: "24px 24px 0 0" }}
          >
            <button
              onClick={() => { openEdit(actionMenuEvent); setActionMenuEvent(null); }}
              className="tap-haptic w-full text-left px-4 py-3.5 rounded-xl font-cond font-semibold text-sm text-ink-1 active:bg-white/[0.04]"
            >
              수정
            </button>
            <button
              onClick={() => { setDeletingEvent(actionMenuEvent); setActionMenuEvent(null); }}
              className="tap-haptic w-full text-left px-4 py-3.5 rounded-xl font-cond font-semibold text-sm active:bg-white/[0.04]"
              style={{ color: "var(--danger)" }}
            >
              삭제
            </button>
            <button
              onClick={() => setActionMenuEvent(null)}
              className="tap-haptic w-full text-center px-4 py-3.5 rounded-xl font-cond font-semibold text-sm text-ink-3 mt-1"
              style={{ background: "rgba(255,255,255,0.04)" }}
            >
              닫기
            </button>
          </div>
        </div>
      )}

      {deletingEvent && (
        <div
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/85 backdrop-blur-sm"
          onClick={(e) => e.target === e.currentTarget && !deleting && setDeletingEvent(null)}
        >
          <div
            className="w-full md:max-w-sm bg-pt-3 anim-fade-slide flex flex-col gap-4 p-6 safe-pb box-border"
            style={{ border: "1px solid rgba(255,59,59,0.3)", borderRadius: "24px 24px 0 0" }}
          >
            <div className="flex items-center gap-2">
              <AlertTriangle size={18} className="text-danger shrink-0" />
              <h3 className="font-cond font-bold text-ink-0 text-base leading-none">이 등록 이력을 삭제할까요?</h3>
            </div>
            <div className="rounded-xl flex flex-col gap-1.5 px-3.5 py-3" style={{ background: "rgba(255,255,255,0.03)" }}>
              <p className="text-xs font-cond text-ink-2 leading-relaxed">
                {deletingEvent.event_date} · {deletingEvent.registration_type === "new" ? "신규" : "재등록"} · +{deletingEvent.sessions_added}회
                {deletingEvent.amount !== null && ` · ${deletingEvent.amount.toLocaleString()}원`}
              </p>
              {deletingEvent.reflects_total && (
                <p className="text-xs font-cond leading-relaxed" style={{ color: "var(--danger)" }}>
                  삭제하면 총 등록 회차에서도 {deletingEvent.sessions_added}회가 함께 차감됩니다.
                </p>
              )}
            </div>
            <p className="text-[11px] font-cond text-ink-4 leading-relaxed">
              결제가 취소·환불된 경우라면 이력을 지우기보다 "수정"에서 정산 상태를 <b className="text-ink-2">환불</b>로 바꿔 기록을 남겨두는 걸 권장합니다. 삭제는 입력 실수 등으로 이력 자체가 잘못됐을 때만 사용하세요.
            </p>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button onClick={() => setDeletingEvent(null)} disabled={deleting} className={modalCancelClass()}>
                취소
              </button>
              <button onClick={confirmDelete} disabled={deleting} className={modalDangerCtaClass(deleting)}>
                {deleting ? "삭제 중..." : "삭제"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

const ADJUSTMENT_KIND_LABEL: Record<MemberAdjustmentLog["kind"], string> = {
  hold: "홀딩",
  session_adjust: "회차 조정",
};

/* ════════════════════════════════════════════════════════════════
   [등록·정산] 홀딩 · 회차 조정 이력 — "회차 충전·조정"(헤더→SessionEditModal)
   에서의 수동 조정과, 여기서 모달로 등록하는 홀딩/기간 변경을 변경일·유형·
   변경값·사유로 기록해 조회만 하는 감사 로그
   ════════════════════════════════════════════════════════════════ */
function AdjustmentLogSection({
  memberId, member, logs, onUpdate,
}: {
  memberId: string;
  member: Member;
  logs: MemberAdjustmentLog[];
  onUpdate: () => void;
}) {
  const [showHold, setShowHold] = useState(false);
  const sorted = [...logs].sort((a, b) => b.log_date.localeCompare(a.log_date));

  return (
    <section className="px-5 flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 17 }}>
          홀딩 · 회차 조정 이력
        </h2>
        <button
          onClick={() => setShowHold(true)}
          className="tap-haptic flex items-center gap-1 px-3 py-1.5 rounded-full font-cond font-bold text-[11px] leading-none shrink-0"
          style={{ background: "rgba(255,255,255,0.06)", color: "var(--ink-1)" }}
        >
          <Pause size={12} />
          홀딩·기간 변경
        </button>
      </div>

      {sorted.length === 0 ? (
        <p className="text-ink-4 text-xs font-cond text-left leading-relaxed px-1 py-2">
          아직 홀딩·조정 이력이 없어요. 휴회·기간 연장이나 회차를 조정하면 여기 자동으로 기록됩니다.
        </p>
      ) : (
        <div className="rounded-2xl overflow-hidden border border-white/[0.06]" style={{ background: "#141414" }}>
          <div className="divide-y divide-white/[0.06]">
            {sorted.map((log) => (
              <div key={log.id} className="flex flex-col gap-1 px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="font-cond font-bold text-ink-0 text-sm tabular-nums shrink-0">{log.log_date}</span>
                  <span
                    className="px-1.5 py-0.5 rounded-md font-cond font-bold text-[9px] leading-none shrink-0"
                    style={{ background: "rgba(255,255,255,0.06)", color: "var(--ink-2)" }}
                  >
                    {ADJUSTMENT_KIND_LABEL[log.kind]}
                  </span>
                </div>
                <p className="text-xs font-cond text-ink-1 leading-relaxed">{log.change_value}</p>
                {log.reason && <p className="text-[11px] font-cond text-ink-4 italic leading-relaxed">사유: {log.reason}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {showHold && (
        <HoldModal
          memberId={memberId}
          member={member}
          onClose={() => setShowHold(false)}
          onSaved={onUpdate}
        />
      )}
    </section>
  );
}

/* 홀딩(만료일을 N일 연장) 또는 수강기간 직접 수정을 한 바텀시트에서 처리.
   둘 중 하나만 쓰면 되고, 저장하면 member_adjustment_logs에 기록이 남는다 */
function HoldModal({
  memberId, member, onClose, onSaved,
}: {
  memberId: string;
  member: Member;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [mode, setMode] = useState<"extend" | "direct">("extend");
  const [extendDays, setExtendDays] = useState("7");
  const [directStart, setDirectStart] = useState(member.start_date ?? "");
  const [directEnd, setDirectEnd] = useState(member.membership_end_date ?? "");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      if (mode === "extend") {
        const days = Number(extendDays);
        if (!days || days <= 0) { alert("연장할 일수를 입력해 주세요."); return; }
        const oldEnd = member.membership_end_date;
        const newEnd = addDaysISO(oldEnd ?? getTodayISO(), days);

        const { error } = await supabase.from("members").update({ membership_end_date: newEnd }).eq("id", memberId);
        if (error) { alert(`저장 실패: ${toKoreanErrorMessage(error)}`); return; }

        await supabase.from("member_adjustment_logs").insert({
          member_id: memberId,
          kind: "hold",
          change_value: `만료일 ${oldEnd ?? "미설정"} → ${newEnd} (+${days}일 홀딩)`,
          reason: reason.trim() || null,
        });
      } else {
        const startChanged = directStart !== (member.start_date ?? "");
        const endChanged = directEnd !== (member.membership_end_date ?? "");
        if (!startChanged && !endChanged) { alert("바뀐 날짜가 없습니다."); return; }

        const { error } = await supabase
          .from("members")
          .update({ start_date: directStart || null, membership_end_date: directEnd || null })
          .eq("id", memberId);
        if (error) { alert(`저장 실패: ${toKoreanErrorMessage(error)}`); return; }

        const parts: string[] = [];
        if (startChanged) parts.push(`시작일 ${member.start_date ?? "미설정"} → ${directStart || "미설정"}`);
        if (endChanged) parts.push(`만료일 ${member.membership_end_date ?? "미설정"} → ${directEnd || "미설정"}`);
        await supabase.from("member_adjustment_logs").insert({
          member_id: memberId,
          kind: "hold",
          change_value: parts.join(", "),
          reason: reason.trim() || null,
        });
      }

      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/85 backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full md:max-w-md bg-pt-3 anim-fade-slide flex flex-col gap-5 p-7 safe-pb rounded-3xl">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-display text-2xl text-ink-0 tracking-wider leading-none">홀딩 · 기간 변경</h3>
          <button
            onClick={onClose}
            className="tap-haptic w-9 h-9 rounded-full flex items-center justify-center text-ink-3 hover:text-ink-0 hover:bg-pt-4"
          >
            <XIcon size={16} />
          </button>
        </div>

        <div className="flex items-center gap-1.5 rounded-xl p-1 bg-white/[0.04]">
          {([
            { key: "extend" as const, label: "연장 일수로" },
            { key: "direct" as const, label: "날짜 직접 입력" },
          ]).map((m) => (
            <button
              key={m.key}
              onClick={() => setMode(m.key)}
              className={modalSegmentClass(mode === m.key, "tap-haptic flex-1 rounded-lg py-2 font-cond font-bold text-xs")}
            >
              {m.label}
            </button>
          ))}
        </div>

        {mode === "extend" ? (
          <div className="flex flex-col gap-2">
            <p className="text-[10px] font-cond text-ink-3 leading-relaxed">
              현재 만료일({member.membership_end_date ?? "미설정"})에서 입력한 일수만큼 뒤로 연장합니다.
            </p>
            <label className="text-[10px] font-cond text-ink-3 uppercase tracking-wider leading-none">연장 일수</label>
            <input
              type="number"
              inputMode="numeric"
              value={extendDays}
              onChange={(e) => setExtendDays(e.target.value)}
              className={`pt-input text-center font-display ${MODAL_INPUT}`}
              style={{ fontSize: 24 }}
            />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-2 min-w-0">
              <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">시작일</label>
              <DateField value={directStart} onChange={setDirectStart} placeholder="시작일 선택" className={MODAL_INPUT} />
            </div>
            <div className="flex flex-col gap-2 min-w-0">
              <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">만료일</label>
              <DateField value={directEnd} onChange={setDirectEnd} placeholder="만료일 선택" className={MODAL_INPUT} />
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2">
          <label className="text-[10px] font-cond text-ink-3 uppercase tracking-wider leading-none">사유</label>
          <Input
            placeholder="예: 부상으로 2주 홀딩, 시작일 입력 실수 정정"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className={MODAL_INPUT}
          />
        </div>

        <button onClick={save} disabled={saving} className={modalCtaClass(saving)}>
          <Save size={14} />
          {saving ? "저장 중..." : "저장"}
        </button>
      </div>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════
   [캘린더·출석] 월별 출석/결석/취소/기록 현황 + 날짜 선택 시 상세 확인·관리
   + 선택 날짜 카드 안의 카톡 알림(1단계) 토글·미리보기·복사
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
  memberId, member, completedCount, consumedCount, sessions, recordsBySession, onUpdate,
}: {
  memberId: string;
  member: Member;
  completedCount: number;
  consumedCount: number;
  sessions: Session[];
  recordsBySession: Record<string, ExerciseRecord[]>;
  onUpdate: () => void;
}) {
  const router = useRouter();
  const today = getTodayISO();
  const [current, setCurrent] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(today);
  const [statsScope, setStatsScope] = useState<"month" | "cumulative">("month");

  const [dayBefore, setDayBefore] = useState(member.notify_day_before);
  const [sameDayComplete, setSameDayComplete] = useState(member.notify_same_day_complete);
  const [copiedType, setCopiedType] = useState<KakaoNotifyType | null>(null);
  const [lastNotifiedAt, setLastNotifiedAt] = useState<Partial<Record<KakaoNotifyType, string>>>({});
  const [copyToast, setCopyToast] = useState<string | null>(null);

  useEffect(() => {
    setDayBefore(member.notify_day_before);
    setSameDayComplete(member.notify_same_day_complete);
  }, [member.notify_day_before, member.notify_same_day_complete]);

  // 템플릿별 "마지막 복사/안내 시각" — 회원 상세를 다시 열어도 이어서 보이도록
  // notification_logs에서 타입별 최신 기록 시각을 조회해 둔다
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("notification_logs")
        .select("notify_type, created_at")
        .eq("member_id", memberId)
        .order("created_at", { ascending: false });
      if (cancelled || !data) return;
      const latest: Partial<Record<KakaoNotifyType, string>> = {};
      for (const row of data as { notify_type: KakaoNotifyType; created_at: string }[]) {
        if (!latest[row.notify_type]) latest[row.notify_type] = row.created_at;
      }
      setLastNotifiedAt(latest);
    })();
    return () => { cancelled = true; };
  }, [memberId]);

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

  const nextUpcomingSession =
    [...sessions]
      .filter((s) => s.status === "scheduled" && s.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? ""))[0] ?? null;
  const nextUpcomingId = nextUpcomingSession?.id ?? null;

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
  const selectedSession = selectedList[0] ?? null;

  const isCurrentMonth = year === new Date().getFullYear() && month === new Date().getMonth();

  // 개인 출석 요약 — "완료"는 completedCount(완료만), 분모/소진 계산은
  // consumedCount(완료+결석)로 — 다른 세그먼트와 항상 같은 모수로 일치시킨다.
  // 전부 "지금까지 누적" 기준이고, 아래 "주간 방문 페이스"만 최근 4주 기준이다
  const cancelledCount = sessions.filter((s) => s.status === "cancelled").length;
  const attendanceRate = consumedCount > 0 ? Math.round((completedCount / consumedCount) * 100) : null;
  const fourWeeksAgo = addDaysISO(today, -27);
  const recentCompletedCount = sessions.filter((s) => s.status === "completed" && s.date >= fourWeeksAgo).length;
  const weeklyPace = (recentCompletedCount / 4).toFixed(1);

  // "이번 달" 집계 — 캘린더에서 현재 선택된 연/월(위의 year/month) 기준으로
  // 완료/결석·취소/출석률/페이스를 다시 계산한다. 세션이 아예 없는 달도
  // "0%"/"0회"로 명확히 보여주고(누적의 "—"와 달리 공백으로 두지 않는다),
  // 페이스는 실제 현재 달이면 "오늘까지 경과일", 과거/미래 달이면 "그 달 전체 일수"로 나눈다
  const monthKey = `${year}-${pad(month + 1)}`;
  const monthCompletedCount = sessions.filter((s) => s.status === "completed" && s.date.startsWith(monthKey)).length;
  const monthCancelledCount = sessions.filter((s) => s.status === "cancelled" && s.date.startsWith(monthKey)).length;
  const monthConsumed = monthCompletedCount + monthCancelledCount;
  const monthAttendanceRate = monthConsumed > 0 ? Math.round((monthCompletedCount / monthConsumed) * 100) : 0;
  const daysElapsedInMonth = isCurrentMonth ? new Date().getDate() : daysInMonth;
  const monthWeeklyPace = (monthCompletedCount / (daysElapsedInMonth / 7)).toFixed(1);

  // 운동일지 탭에서 이 회차를 바로 이어서 기록할 수 있도록 딥링크 —
  // /trainer가 마운트 시 쿼리를 읽어 해당 회원·세션으로 바로 진입한다
  const goToJournal = (sessionId: string) => {
    router.push(`/trainer?tab=journal&member=${memberId}&session=${sessionId}`);
  };

  // 출결 상태 변경·수업 추가는 이 화면에서 직접 하지 않고 스케줄 탭으로
  // 안내만 한다 — 캘린더·출석 탭은 조회 중심으로 단순화
  const goToSchedule = (dateISO: string) => {
    router.push(`/trainer?tab=schedule&date=${dateISO}`);
  };

  const toggleNotify = async (key: "notify_day_before" | "notify_same_day_complete", next: boolean) => {
    if (key === "notify_day_before") setDayBefore(next); else setSameDayComplete(next);
    const { error } = await supabase.from("members").update({ [key]: next }).eq("id", member.id);
    if (error) {
      alert(`저장 실패: ${toKoreanErrorMessage(error)}`);
      if (key === "notify_day_before") setDayBefore(!next); else setSameDayComplete(!next);
      return;
    }
    onUpdate();
  };

  const remaining = Math.max(member.total_sessions - consumedCount, 0);
  // 선택한 날짜에 예정/완료 수업이 있을 때만 실제 문구로 미리보기를 만든다 —
  // 수업이 없는 날짜에서는 메시지 자체를 만들지 않고 빈 상태를 보여준다
  const dayBeforeMessage = selectedSession
    ? buildKakaoMessage("day_before", {
        memberName: member.name,
        sessionDate: selectedDate,
        sessionTime: selectedSession.time,
        sessionNumber: selectedSession.session_number,
        remainingSessions: null,
      })
    : null;
  const sameDayMessage = selectedSession
    ? buildKakaoMessage("same_day_complete", {
        memberName: member.name,
        sessionDate: selectedDate,
        sessionTime: selectedSession.time,
        sessionNumber: selectedSession.session_number,
        remainingSessions: remaining,
        nextSessionDate: nextUpcomingSession?.date ?? null,
        nextSessionTime: nextUpcomingSession?.time ?? null,
      })
    : null;

  const formatLastNotified = (iso: string) => {
    const d = new Date(iso);
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
  };

  const copyMessage = async (type: KakaoNotifyType, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      const now = new Date().toISOString();
      setCopiedType(type);
      setLastNotifiedAt((prev) => ({ ...prev, [type]: now }));
      setCopyToast("문구를 복사했어요. 카카오톡에 붙여넣어 전달해 주세요.");
      setTimeout(() => setCopiedType((v) => (v === type ? null : v)), 1800);
      setTimeout(() => setCopyToast((v) => (v === "문구를 복사했어요. 카카오톡에 붙여넣어 전달해 주세요." ? null : v)), 2600);
      await recordCopiedNotification(memberId, type, text);
    } catch {
      alert("복사에 실패했습니다. 직접 선택해 복사해 주세요.");
    }
  };

  return (
    <section className="px-5 flex flex-col gap-4">
      <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 17 }}>
        캘린더 · 출석 &amp; 운동 기록
      </h2>

      {/* 개인 출석 요약 — 캘린더 상단에서 핵심 출석 통계를 먼저 확인.
          완료/결석·취소를 한 칸에 욱여넣지 않고 각자 라벨을 둬 혼동을 없앤다.
          "이번 달/누적" 토글로 전체 4칸이 한 번에 전환된다 */}
      <div className="flex items-center gap-1.5 self-start">
        {([
          ["month", "이번 달"],
          ["cumulative", "누적"],
        ] as [typeof statsScope, string][]).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setStatsScope(key)}
            className={modalSegmentClass(statsScope === key, "tap-haptic px-3 py-1.5 rounded-lg font-cond font-bold text-[11px] leading-none transition-colors")}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl flex items-center justify-between px-3.5 py-3" style={{ background: "#141414", border: "1px solid rgba(255,255,255,0.06)" }}>
          <span className="text-[11px] font-cond text-ink-3">출석률</span>
          <span className="font-display text-ink-0 tabular-nums leading-none" style={{ fontSize: 18 }}>
            {statsScope === "month"
              ? `${monthAttendanceRate}%`
              : attendanceRate === null ? "—" : `${attendanceRate}%`}
          </span>
        </div>
        <div className="rounded-xl flex items-center justify-between px-3.5 py-3" style={{ background: "#141414", border: "1px solid rgba(255,255,255,0.06)" }}>
          <span className="text-[11px] font-cond text-ink-3">
            {statsScope === "month" ? "페이스" : "주간 페이스 (최근 4주)"}
          </span>
          <span className="font-display text-ink-0 tabular-nums leading-none" style={{ fontSize: 18 }}>
            주 {statsScope === "month" ? monthWeeklyPace : weeklyPace}회
          </span>
        </div>
        <div className="rounded-xl flex items-center justify-between px-3.5 py-3" style={{ background: "#141414", border: "1px solid rgba(255,255,255,0.06)" }}>
          <span className="text-[11px] font-cond text-ink-3">완료</span>
          <span className="font-display text-ink-0 tabular-nums leading-none" style={{ fontSize: 18 }}>
            {statsScope === "month" ? monthCompletedCount : completedCount}회
          </span>
        </div>
        <div className="rounded-xl flex items-center justify-between px-3.5 py-3" style={{ background: "#141414", border: "1px solid rgba(255,255,255,0.06)" }}>
          <span className="text-[11px] font-cond text-ink-3">결석·취소</span>
          <span className="font-display text-ink-0 tabular-nums leading-none" style={{ fontSize: 18 }}>
            {statsScope === "month" ? monthCancelledCount : cancelledCount}회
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
                  onClick={() => setSelectedDate(iso)}
                  className="w-9 h-9 rounded-full mx-auto flex items-center justify-center font-cond font-bold text-sm transition-all relative leading-none"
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

        {/* 선택된 날짜 상세 — 조회 전용. 출결 변경·수업 추가는 스케줄 탭에서,
            운동 기록 작성·수정은 운동일지 탭에서 처리하고 여기서는 바로가기만 제공한다 */}
        <div className="px-5 py-4 flex flex-col gap-3" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
          <div className="flex items-center justify-between gap-3">
            <p className="font-cond font-bold text-ink-0 text-sm leading-tight">{formatKoreanDate(selectedDate)}</p>
            <button
              onClick={() => goToSchedule(selectedDate)}
              className="tap-haptic shrink-0 font-cond font-bold text-[11px] leading-none text-ink-3 hover:text-ink-1 underline underline-offset-2"
            >
              스케줄에서 관리
            </button>
          </div>

          {selectedList.length === 0 ? (
            <p className="text-ink-3 text-sm font-cond text-center py-3">등록된 수업이 없습니다</p>
          ) : (
            selectedList.map((s) => {
              const records = recordsBySession[s.id] ?? [];
              return (
                <div key={s.id} className="flex flex-col gap-2 rounded-xl p-3" style={{ background: "rgba(255,255,255,0.03)" }}>
                  <div className="flex items-center gap-2.5">
                    <span className="font-cond text-ink-3 text-[11px] tabular-nums shrink-0">{s.time || "시간 미정"}</span>
                    <p className="flex-1 min-w-0 text-sm font-cond font-semibold text-ink-0 truncate">
                      {s.title || "PT 수업"}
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
                  </div>

                  <div className="flex flex-col gap-1 pl-1">
                    <span className="text-[9px] font-cond font-bold text-ink-4 uppercase tracking-wider leading-none">개인운동 기록</span>
                    {s.status === "completed" && records.length > 0 ? (
                      <div className="flex flex-col gap-1">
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
                      <p className="text-[11px] font-cond text-ink-4">기록 없음</p>
                    )}
                  </div>

                  <div className="flex items-center gap-4 pt-2" style={{ borderTop: "1px solid rgba(255,255,255,0.05)" }}>
                    <button
                      onClick={() => goToSchedule(s.date)}
                      className="tap-haptic font-cond font-bold text-[10px] leading-none text-ink-3 hover:text-ink-1 underline underline-offset-2"
                    >
                      스케줄에서 수정
                    </button>
                    {s.status === "completed" && (
                      <button
                        onClick={() => goToJournal(s.id)}
                        className="tap-haptic flex items-center gap-1 font-cond font-bold text-[10px] leading-none"
                        style={{ color: "var(--volt)" }}
                      >
                        <NotebookPen size={10} />
                        {records.length > 0 ? "일지 수정" : "일지 작성"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}

          <p className="text-[10px] font-cond text-ink-4 text-center leading-relaxed pt-1">
            출결·취소 변경은 스케줄 탭에서 진행됩니다.
          </p>
        </div>
      </div>

      {/* 카톡 알림(1단계) — 캘린더 카드와 분리된 별도 카드로 둬서 하단이 눌려
          잘려 보이지 않게 하고, 모든 패딩을 독립적으로 확보한다.
          토글은 회원 전체 설정, 문구는 선택한 날짜 기준으로 미리보기 */}
      <div className="rounded-2xl flex flex-col gap-3" style={{ background: "#141414", border: "1px solid rgba(255,255,255,0.06)", padding: 20 }}>
        <div className="flex flex-col gap-0.5">
          <h3 className="font-cond font-bold text-ink-0 text-sm leading-none">카톡 알림</h3>
          <p className="text-[10px] font-cond text-ink-4 leading-relaxed">
            {formatKoreanDate(selectedDate)} 기준 미리보기
          </p>
        </div>
        {([
          { key: "notify_day_before" as const, label: "하루 전 수업 알림", on: dayBefore, type: "day_before" as const, message: dayBeforeMessage },
          { key: "notify_same_day_complete" as const, label: "출석 완료 안내", on: sameDayComplete, type: "same_day_complete" as const, message: sameDayMessage },
        ]).map((row) => (
          <div key={row.key} className="rounded-xl flex flex-col gap-2 p-3" style={{ background: "rgba(255,255,255,0.03)" }}>
            <div className="flex items-center justify-between gap-3">
              <span className="font-cond font-semibold text-ink-1 text-xs">{row.label}</span>
              <button
                onClick={() => toggleNotify(row.key, !row.on)}
                className="tap-haptic relative shrink-0"
                style={{ width: 40, height: 23, borderRadius: 999, background: row.on ? "var(--volt)" : "var(--pt-5)", transition: "background 0.15s" }}
              >
                <span
                  className="absolute top-1 rounded-full bg-white"
                  style={{ width: 15, height: 15, left: row.on ? 21 : 4, transition: "left 0.15s" }}
                />
              </button>
            </div>
            {row.message ? (
              <>
                <p className="text-[11px] font-cond text-ink-3 leading-relaxed whitespace-pre-line">{row.message}</p>
                <div className="flex items-center justify-between gap-2">
                  <button
                    onClick={() => copyMessage(row.type, row.message as string)}
                    className="tap-haptic flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-cond font-bold text-[10px] leading-none"
                    style={{ background: "rgba(255,255,255,0.06)", color: "var(--ink-1)" }}
                  >
                    <Copy size={10} />
                    {copiedType === row.type ? "복사됨!" : "문구 복사"}
                  </button>
                  {lastNotifiedAt[row.type] && (
                    <span className="text-[9px] font-cond text-ink-4 tabular-nums leading-none">
                      마지막 복사 {formatLastNotified(lastNotifiedAt[row.type]!)}
                    </span>
                  )}
                </div>
              </>
            ) : (
              <p className="text-[11px] font-cond text-ink-4 leading-relaxed py-1">
                이 날짜엔 예정·완료된 수업이 없어 미리보기를 표시할 수 없습니다.
              </p>
            )}
          </div>
        ))}
        <p className="text-[9px] font-cond text-ink-4 leading-relaxed">
          ⚠ 자동 발송이 아닙니다 — 위 토글은 설정만 저장하고, "문구 복사"로 복사한 내용을 카카오톡에서 직접 붙여넣어 보내야 합니다.
          실제 알림톡 API 연동 후에는 이 화면 변경 없이 자동 발송으로 전환됩니다.
        </p>
      </div>

      {copyToast && (
        <div
          className="fixed left-1/2 z-50 flex w-[calc(100%-32px)] max-w-md -translate-x-1/2 items-center gap-2.5 rounded-2xl px-4 py-3.5 anim-fade-slide"
          style={{
            bottom: "calc(124px + env(safe-area-inset-bottom))",
            background: "#19191F",
            border: "1px solid rgba(255,255,255,0.08)",
            boxShadow: "0 12px 32px rgba(0,0,0,0.4)",
          }}
        >
          <Check size={16} style={{ color: "var(--volt)" }} className="shrink-0" />
          <span className="font-cond text-sm text-ink-0">{copyToast}</span>
        </div>
      )}
    </section>
  );
}

/* ════════════════════════════════════════════════════════════════
   [정보·CS] 생년월일/성별/트랙(조회) + 연락처(전화·문자·복사) +
   운동 목표 및 방향성(단기/장기) + 불편·주의 부위 + 코칭·CS 메모
   ════════════════════════════════════════════════════════════════ */
function ProfileSection({
  member, personalLogs, onUpdate,
}: {
  member: Member;
  personalLogs: PersonalLog[];
  onUpdate: () => void;
}) {
  const [phone, setPhone] = useState(member.phone ?? "");
  const [goalShort, setGoalShort] = useState(member.goal_direction ?? "");
  const [goalLong, setGoalLong] = useState(member.goal_direction_long ?? "");
  const [notes, setNotes] = useState(member.notes ?? "");
  const [assessment, setAssessment] = useState(member.trainer_assessment ?? "");
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [phoneCopied, setPhoneCopied] = useState(false);

  // 기본 정보(생년월일/성별/목표/트랙)는 평소엔 조회 전용으로 보여주다가
  // "수정"을 누르면 편집 모드로 전환 — 재등록 상담 상태까지 포함해 전부
  // 아래 공통 "정보 저장" 버튼 한 번으로 일괄 저장한다(개별 자동저장 없음)
  const [editingBasic, setEditingBasic] = useState(false);
  const [birthDate, setBirthDate] = useState(member.birth_date ?? "");
  const [gender, setGender] = useState<"male" | "female" | "">(member.gender ?? "");
  const [goal, setGoal] = useState(member.goal ?? "");
  const [programTrack, setProgramTrack] = useState<Member["program_track"]>(member.program_track);
  const [renewalStatus, setRenewalStatus] = useState<Member["renewal_status"]>(member.renewal_status);

  useEffect(() => {
    setPhone(member.phone ?? "");
    setGoalShort(member.goal_direction ?? "");
    setGoalLong(member.goal_direction_long ?? "");
    setNotes(member.notes ?? "");
    setAssessment(member.trainer_assessment ?? "");
    setBirthDate(member.birth_date ?? "");
    setGender(member.gender ?? "");
    setGoal(member.goal ?? "");
    setProgramTrack(member.program_track);
    setRenewalStatus(member.renewal_status);
  }, [
    member.phone, member.goal_direction, member.goal_direction_long, member.notes, member.trainer_assessment,
    member.birth_date, member.gender, member.goal, member.program_track, member.renewal_status,
  ]);

  const toggleEditingBasic = () => {
    if (editingBasic) {
      setBirthDate(member.birth_date ?? "");
      setGender(member.gender ?? "");
      setGoal(member.goal ?? "");
      setProgramTrack(member.program_track);
    }
    setEditingBasic((v) => !v);
  };

  const save = async () => {
    setSaving(true);
    try {
      const { error } = await supabase
        .from("members")
        .update({
          phone: phone.trim() || null,
          goal_direction: goalShort.trim() || null,
          goal_direction_long: goalLong.trim() || null,
          notes: notes.trim() || null,
          trainer_assessment: assessment.trim() || null,
          birth_date: birthDate || null,
          gender: gender || null,
          goal: goal.trim() || null,
          program_track: programTrack,
          renewal_status: renewalStatus,
        })
        .eq("id", member.id);
      if (error) { alert(`저장 실패: ${toKoreanErrorMessage(error)}`); return; }
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 2500);
      setEditingBasic(false);
      onUpdate();
    } finally {
      setSaving(false);
    }
  };

  const copyPhone = async () => {
    if (!phone.trim()) return;
    try {
      await navigator.clipboard.writeText(phone.trim());
      setPhoneCopied(true);
      setTimeout(() => setPhoneCopied(false), 1500);
    } catch {
      alert("복사에 실패했습니다.");
    }
  };

  // CS 참고용 — 회원이 스스로 남긴 최근 컨디션/불편 메모
  const recentConditionLog = personalLogs.find((l) => l.memo);
  const recentCondition = recentConditionLog ? parseMemo(recentConditionLog.memo) : null;

  return (
    <section className="px-5 flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 17 }}>
          회원 정보 · CS
        </h2>
        <button
          onClick={toggleEditingBasic}
          className="tap-haptic px-3 py-1.5 rounded-lg font-cond font-semibold text-[11px] leading-none shrink-0 border border-white/[0.1] text-ink-2 hover:text-ink-0 hover:border-white/[0.18] transition-colors"
        >
          {editingBasic ? "취소" : "수정"}
        </button>
      </div>

      {editingBasic ? (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label className="text-[9px] font-cond text-ink-3 uppercase tracking-wider leading-none">생년월일</label>
              <Input
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className={MODAL_INPUT}
                style={{ colorScheme: "dark" }}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-[9px] font-cond text-ink-3 uppercase tracking-wider leading-none">성별</label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as "male" | "female" | "")}
                className={`pt-input w-full ${MODAL_INPUT}`}
              >
                <option value="">선택안함</option>
                <option value="male">남성</option>
                <option value="female">여성</option>
              </select>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-[9px] font-cond text-ink-3 uppercase tracking-wider leading-none">목표</label>
            <Input
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="예: 체지방 감량, 허리 통증 개선"
              className={MODAL_INPUT}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-[9px] font-cond text-ink-3 uppercase tracking-wider leading-none">트랙</label>
            <div className="flex items-center gap-1.5">
              {([
                ["rehab_senior", "시니어·재활"],
                ["strength", "근력·퍼포먼스"],
              ] as [Member["program_track"], string][]).map(([key, label]) => {
                const active = programTrack === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setProgramTrack(key)}
                    className={modalSegmentClass(active, "tap-haptic flex-1 rounded-xl py-2.5 font-cond font-bold text-sm transition-colors")}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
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
      )}

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <label className="text-[9px] font-cond text-ink-3 uppercase tracking-wider leading-none">연락처</label>
          {phone.trim() && (
            <div className="flex items-center gap-1.5">
              <a
                href={`tel:${phone.trim()}`}
                className="tap-haptic w-7 h-7 rounded-lg flex items-center justify-center"
                style={{ background: "rgba(211,255,82,0.1)", color: "var(--volt)" }}
              >
                <Phone size={12} />
              </a>
              <a
                href={`sms:${phone.trim()}`}
                className="tap-haptic w-7 h-7 rounded-lg flex items-center justify-center"
                style={{ background: "rgba(68,136,255,0.1)", color: "#4488ff" }}
              >
                <MessageCircle size={12} />
              </a>
              <button
                onClick={copyPhone}
                className="tap-haptic w-7 h-7 rounded-lg flex items-center justify-center text-ink-3"
                style={{ background: "rgba(255,255,255,0.06)" }}
              >
                <Copy size={12} />
              </button>
              {phoneCopied && <span className="text-[9px] font-cond text-volt">복사됨</span>}
            </div>
          )}
        </div>
        <Input
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="010-0000-0000"
        />
      </div>

      {/* 재등록 상담 상태 — 세션/수강기간의 "홀딩"과는 별개로, CS 대화가 어느
          단계인지만 표시. 선택은 로컬 상태만 바꾸고, 저장은 아래 공통
          "정보 저장" 버튼으로 다른 필드와 함께 일괄 처리된다 */}
      <div className="flex flex-col gap-2">
        <label className="text-[9px] font-cond text-ink-3 uppercase tracking-wider leading-none">재등록 상담 상태</label>
        <div className="grid grid-cols-4 gap-1.5">
          {(Object.keys(RENEWAL_STATUS_LABEL) as Member["renewal_status"][]).map((s) => {
            const active = renewalStatus === s;
            return (
              <button
                key={s}
                onClick={() => setRenewalStatus(s)}
                disabled={saving}
                className="tap-haptic py-2 rounded-lg font-cond font-bold text-[11px] leading-none"
                style={
                  active
                    ? s === "confirmed"
                      ? { background: "var(--volt)", color: "#000" }
                      : s === "on_hold"
                      ? { background: "rgba(68,136,255,0.16)", color: "#4488ff" }
                      : { background: "var(--ink-0)", color: "var(--pt-0)" }
                    : { background: "var(--pt-3)", border: "1px solid var(--pt-5)", color: "var(--ink-2)" }
                }
              >
                {RENEWAL_STATUS_LABEL[s]}
              </button>
            );
          })}
        </div>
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

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <label className="text-[9px] font-cond text-ink-3 uppercase tracking-wider leading-none">운동 목표 및 방향성</label>
          <p className="text-[10px] font-cond text-ink-4 leading-relaxed">
            한 줄 목표와 별개로, 단기·장기 프로그램 설계 방향을 자유롭게 적어두는 공간입니다.
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-[9px] font-cond text-ink-4 uppercase leading-none">단기 목표</label>
          <textarea
            value={goalShort}
            onChange={(e) => setGoalShort(e.target.value)}
            placeholder="예: 8주 내 스쿼트 자세 안정화, 무릎 통증 없이 60kg"
            className="pt-input"
            style={{ minHeight: 70, resize: "vertical", lineHeight: 1.7, paddingTop: 14 }}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-[9px] font-cond text-ink-4 uppercase leading-none">장기 목표</label>
          <textarea
            value={goalLong}
            onChange={(e) => setGoalLong(e.target.value)}
            placeholder="예: 1년 내 체지방 20% 이하, 3대 300kg 달성"
            className="pt-input"
            style={{ minHeight: 70, resize: "vertical", lineHeight: 1.7, paddingTop: 14 }}
          />
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <label className="flex items-center gap-1.5 text-[9px] font-cond uppercase tracking-wider leading-none" style={{ color: "var(--warn)" }}>
          <AlertTriangle size={11} />
          불편·주의 부위
        </label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="예: 오른쪽 무릎 통증 있음, 과도한 굴곡 주의"
          className="pt-input"
          style={{
            minHeight: 70, resize: "vertical", lineHeight: 1.7, paddingTop: 14,
            background: notes.trim() ? "rgba(255,140,0,0.06)" : undefined,
            border: notes.trim() ? "1px solid rgba(255,140,0,0.3)" : undefined,
          }}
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

      <button onClick={save} disabled={saving} className={modalCtaClass(saving)}>
        {saving ? <Loader2 size={16} className="animate-spin" /> : savedFlash ? <CheckCircle2 size={16} /> : <Save size={16} />}
        {saving ? "저장 중..." : savedFlash ? "✓ 저장됨" : "정보 저장"}
      </button>
    </section>
  );
}

/* ════════════════════════════════════════════════════════════════
   [정보·CS] 상태 이미지 (트레이너 전용) — 회원 화면에는 이 데이터를 쓰는
   코드 자체가 없어 노출 경로가 없다. 파일은 비공개 Storage 버킷에 저장되고
   화면에는 매번 새로 발급받는 임시 서명 URL로만 보여준다.
   ════════════════════════════════════════════════════════════════ */
function StatusImageSection({
  memberId, images, onUpdate,
}: {
  memberId: string;
  images: MemberStatusImage[];
  onUpdate: () => void;
}) {
  // 앨범 선택/직접 촬영을 각각 별도 input으로 둔다 — 하나의 input에
  // capture 속성을 넣으면(특히 iOS에서) 앨범 선택지가 사라지고 카메라만
  // 바로 열리는 문제가 있어, 두 input을 분리해 각 버튼에 연결한다
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const replaceGalleryInputRef = useRef<HTMLInputElement>(null);
  const replaceCameraInputRef = useRef<HTMLInputElement>(null);
  // 앨범/촬영 버튼이 하나의 로딩 상태를 공유하면 누르지 않은 버튼까지 스피너가
  // 돌아 혼동을 준다 — 실제로 누른 쪽(source)만 개별로 로딩을 표시한다
  const [uploadSource, setUploadSource] = useState<"gallery" | "camera" | null>(null);
  const [replaceSource, setReplaceSource] = useState<"gallery" | "camera" | null>(null);
  const [settingPrimary, setSettingPrimary] = useState(false);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [openImage, setOpenImage] = useState<MemberStatusImage | null>(null);
  const [editDate, setEditDate] = useState("");
  const [editMemo, setEditMemo] = useState("");
  const [savingDetail, setSavingDetail] = useState(false);

  const sorted = [...images].sort((a, b) => b.captured_at.localeCompare(a.captured_at));

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const entries = await Promise.all(
        sorted.map(async (img) => [img.id, await getMemberStatusImageUrl(img.storage_path)] as const)
      );
      if (cancelled) return;
      const map: Record<string, string> = {};
      entries.forEach(([imgId, url]) => { if (url) map[imgId] = url; });
      setUrls(map);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [images]);

  // openImage는 열었을 당시의 스냅샷이라, 대표 지정/교체 등으로 데이터가
  // 바뀌면 images prop이 갱신된 뒤 같은 id의 최신 값으로 다시 맞춰 준다
  useEffect(() => {
    if (!openImage) return;
    const updated = images.find((img) => img.id === openImage.id);
    if (updated) setOpenImage(updated);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [images]);

  const handleFile = async (file: File, source: "gallery" | "camera") => {
    setUploadSource(source);
    try {
      const result = await uploadMemberStatusImage(memberId, file);
      if ("error" in result) {
        alert(`업로드 실패: ${toKoreanErrorMessage(result.error)}`);
        return;
      }
      // 첫 장이면 자동으로 대표 지정 — 대표 없는 상태를 피한다
      const { error } = await supabase.from("member_status_images").insert({
        member_id: memberId,
        storage_path: result.path,
        captured_at: getTodayISO(),
        is_primary: images.length === 0,
      });
      if (error) { alert(`저장 실패: ${toKoreanErrorMessage(error)}`); return; }
      onUpdate();
    } finally {
      setUploadSource(null);
    }
  };

  const openDetail = (img: MemberStatusImage) => {
    setOpenImage(img);
    setEditDate(img.captured_at);
    setEditMemo(img.memo ?? "");
  };

  const saveDetail = async () => {
    if (!openImage) return;
    setSavingDetail(true);
    try {
      const { error } = await supabase
        .from("member_status_images")
        .update({ captured_at: editDate, memo: editMemo.trim() || null })
        .eq("id", openImage.id);
      if (error) { alert(`저장 실패: ${toKoreanErrorMessage(error)}`); return; }
      setOpenImage(null);
      onUpdate();
    } finally {
      setSavingDetail(false);
    }
  };

  const deleteImage = async () => {
    if (!openImage) return;
    if (!confirm("이 이미지를 삭제할까요?")) return;
    try {
      await deleteMemberStatusImage(openImage.storage_path);
      const { error } = await supabase.from("member_status_images").delete().eq("id", openImage.id);
      if (error) { alert(`삭제 실패: ${toKoreanErrorMessage(error)}`); return; }
      setOpenImage(null);
      onUpdate();
    } catch (e) {
      alert(`삭제 실패: ${toKoreanErrorMessage(e)}`);
    }
  };

  // 대표 지정 — 회원당 1장만 유지되도록 지정 전에 기존 대표를 먼저 해제
  const togglePrimary = async () => {
    if (!openImage) return;
    setSettingPrimary(true);
    try {
      if (!openImage.is_primary) {
        await supabase.from("member_status_images").update({ is_primary: false }).eq("member_id", memberId).eq("is_primary", true);
        const { error } = await supabase.from("member_status_images").update({ is_primary: true }).eq("id", openImage.id);
        if (error) { alert(`저장 실패: ${toKoreanErrorMessage(error)}`); return; }
      } else {
        const { error } = await supabase.from("member_status_images").update({ is_primary: false }).eq("id", openImage.id);
        if (error) { alert(`저장 실패: ${toKoreanErrorMessage(error)}`); return; }
      }
      onUpdate();
    } finally {
      setSettingPrimary(false);
    }
  };

  // 교체 — 같은 카드(날짜·메모·대표 여부)는 유지한 채 사진 파일만 바꾼다
  const handleReplace = async (file: File, source: "gallery" | "camera") => {
    if (!openImage) return;
    setReplaceSource(source);
    try {
      const result = await uploadMemberStatusImage(memberId, file);
      if ("error" in result) { alert(`업로드 실패: ${toKoreanErrorMessage(result.error)}`); return; }
      const oldPath = openImage.storage_path;
      const { error } = await supabase.from("member_status_images").update({ storage_path: result.path }).eq("id", openImage.id);
      if (error) { alert(`저장 실패: ${toKoreanErrorMessage(error)}`); return; }
      await deleteMemberStatusImage(oldPath);
      onUpdate();
    } finally {
      setReplaceSource(null);
    }
  };

  return (
    <section className="px-5 flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 17 }}>
          상태 이미지
        </h2>
        <p className="text-[10px] font-cond text-ink-4 leading-relaxed">
          트레이너 전용 — 회원 화면에는 노출되지 않습니다. 대표로 지정한 1장은 운동일지 탭 상단에도 작게 보입니다.
        </p>
      </div>

      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFile(file, "gallery");
          e.target.value = "";
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFile(file, "camera");
          e.target.value = "";
        }}
      />

      {/* 업로드 칸 — 앨범 선택/직접 촬영을 분리된 버튼으로 명확히 구분.
          회원을 처음 등록했을 때는 아래 썸네일 그리드 없이 이 두 버튼만 보인다.
          로딩 스피너는 실제로 누른 버튼에만 뜨도록 uploadSource로 개별 표시 */}
      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={() => galleryInputRef.current?.click()}
          disabled={uploadSource !== null}
          className="tap-haptic flex items-center justify-center gap-1.5 py-3 rounded-xl font-cond font-bold text-xs"
          style={{ border: "1.5px dashed var(--pt-6)", background: "rgba(255,255,255,0.02)", color: "var(--ink-2)" }}
        >
          {uploadSource === "gallery" ? <Loader2 size={15} className="animate-spin" /> : <ImagePlus size={15} />}
          앨범에서 선택
        </button>
        <button
          onClick={() => cameraInputRef.current?.click()}
          disabled={uploadSource !== null}
          className="tap-haptic flex items-center justify-center gap-1.5 py-3 rounded-xl font-cond font-bold text-xs"
          style={{ border: "1.5px dashed var(--pt-6)", background: "rgba(255,255,255,0.02)", color: "var(--ink-2)" }}
        >
          {uploadSource === "camera" ? <Loader2 size={15} className="animate-spin" /> : <Camera size={15} />}
          직접 촬영
        </button>
      </div>

      {sorted.length > 0 && (
      <div className="grid grid-cols-3 gap-2">
        {sorted.map((img) => (
          <button
            key={img.id}
            onClick={() => openDetail(img)}
            className="tap-haptic relative aspect-square rounded-xl overflow-hidden"
            style={{ background: "var(--pt-3)" }}
          >
            {urls[img.id] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={urls[img.id]} alt="" className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <Loader2 size={16} className="animate-spin text-ink-4" />
              </div>
            )}
            {img.is_primary && (
              <span
                className="absolute top-1 left-1 px-1.5 py-0.5 rounded-md font-cond font-bold text-[8px] leading-none"
                style={{ background: "var(--volt)", color: "#000" }}
              >
                대표
              </span>
            )}
            <span
              className="absolute bottom-0 inset-x-0 px-1.5 py-1 text-[9px] font-cond font-bold text-white tabular-nums"
              style={{ background: "linear-gradient(0deg, rgba(0,0,0,0.65), transparent)" }}
            >
              {img.captured_at}
            </span>
          </button>
        ))}
      </div>
      )}

      {openImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-sm p-4"
          onClick={(e) => e.target === e.currentTarget && setOpenImage(null)}
        >
          <div
            className="w-full max-w-sm bg-pt-3 rounded-3xl flex flex-col gap-4 p-5 overflow-y-auto"
            style={{ border: "1px solid rgba(255,255,255,0.08)", maxHeight: "90vh" }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <p className="font-display text-lg text-ink-0">상태 이미지</p>
                {openImage.is_primary && (
                  <span className="px-1.5 py-0.5 rounded-md font-cond font-bold text-[9px] leading-none" style={{ background: "var(--volt)", color: "#000" }}>
                    대표
                  </span>
                )}
              </div>
              <button
                onClick={() => setOpenImage(null)}
                className="tap-haptic w-8 h-8 rounded-full flex items-center justify-center text-ink-3 hover:text-ink-0"
              >
                <XIcon size={16} />
              </button>
            </div>

            {urls[openImage.id] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={urls[openImage.id]}
                alt=""
                className="w-full rounded-2xl object-contain"
                style={{ maxHeight: 360, background: "var(--pt-1)" }}
              />
            ) : (
              <div className="w-full h-40 flex items-center justify-center">
                <Loader2 className="animate-spin text-ink-4" />
              </div>
            )}

            <input
              ref={replaceGalleryInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleReplace(file, "gallery");
                e.target.value = "";
              }}
            />
            <input
              ref={replaceCameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleReplace(file, "camera");
                e.target.value = "";
              }}
            />
            <div className="flex gap-2">
              <button
                onClick={() => replaceGalleryInputRef.current?.click()}
                disabled={replaceSource !== null}
                className="tap-haptic flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl font-cond font-bold text-xs"
                style={{ background: "rgba(255,255,255,0.06)", color: "var(--ink-1)" }}
              >
                {replaceSource === "gallery" ? <Loader2 size={13} className="animate-spin" /> : <ImagePlus size={13} />}
                {replaceSource === "gallery" ? "교체 중..." : "앨범으로 교체"}
              </button>
              <button
                onClick={() => replaceCameraInputRef.current?.click()}
                disabled={replaceSource !== null}
                className="tap-haptic w-11 flex items-center justify-center shrink-0 rounded-xl"
                style={{ background: "rgba(255,255,255,0.06)", color: "var(--ink-1)" }}
                title="촬영으로 교체"
              >
                {replaceSource === "camera" ? <Loader2 size={13} className="animate-spin" /> : <Camera size={14} />}
              </button>
            </div>
            <button
              onClick={togglePrimary}
              disabled={settingPrimary}
              className={modalSegmentClass(openImage.is_primary, "tap-haptic py-2 rounded-xl font-cond font-bold text-xs")}
            >
              {settingPrimary ? "변경 중..." : openImage.is_primary ? "대표 해제" : "대표로 지정"}
            </button>

            <div className="flex flex-col gap-2">
              <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">촬영일</label>
              <DateField value={editDate} onChange={setEditDate} />
            </div>
            <div className="flex flex-col gap-2">
              <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">메모</label>
              <Input
                placeholder="예: 어깨 좌우 비대칭 확인"
                value={editMemo}
                onChange={(e) => setEditMemo(e.target.value)}
              />
            </div>

            <div className="flex gap-2">
              <button onClick={saveDetail} disabled={savingDetail} className="btn-volt flex-1" style={{ minHeight: 44 }}>
                {savingDetail ? "저장 중..." : "저장"}
              </button>
              <button
                onClick={deleteImage}
                className="tap-haptic flex items-center justify-center gap-1.5 px-4 rounded-xl font-cond font-bold text-xs shrink-0"
                style={{ background: "rgba(255,59,59,0.1)", color: "var(--danger)" }}
              >
                <Trash2 size={13} />
                삭제
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
