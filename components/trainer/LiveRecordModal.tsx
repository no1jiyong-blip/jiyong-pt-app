"use client";

import { useState, useEffect, useMemo } from "react";
import { X, Loader2, RotateCcw, Undo2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { ALL_EXERCISES, type Session, type ExerciseRecord } from "@/lib/types";
import { getTodayISO } from "@/lib/utils";
import { isSessionDateTimeInFuture } from "@/lib/memberSession";
import { Input } from "@/components/ui/input";
import { ExerciseProgramList, type ExerciseSetRow } from "@/components/trainer/ExerciseProgramList";
import { CompactNoteField } from "@/components/trainer/CompactNoteField";
import { CompactDatePicker, CompactTimePicker } from "@/components/trainer/CompactDateTimePicker";
import { insertExerciseRecordsWithFallback } from "@/lib/exerciseRecords";
import { modalCtaClass, modalCancelClass } from "@/lib/uiPresets";

/* 세션 진행 단계 3단계 — DB에는 scheduled/completed만 있고 "작성 중(임시저장)"은
   scheduled인데 이미 내용이 입력된 상태를 화면에서만 구분해 보여주는 파생 상태다 */
type SessionPhase = "scheduled" | "draft" | "completed";

const PHASE_META: Record<SessionPhase, { label: string; color: string }> = {
  scheduled: { label: "예정", color: "var(--ink-3)" },
  draft: { label: "작성 중 (임시저장)", color: "var(--info)" },
  completed: { label: "완료", color: "#2FD172" },
};

const FLOW_STEPS = ["프로그램 입력", "저장(재진입 유지)", "수업 완료"];

/* "edit": 이미 존재하는 회차를 수정 — 저장 즉시 해당 session row를 업데이트.
   "draft": 아직 DB에 아무 것도 생성하지 않은 새 운동일지 — "저장"을 눌러야만
   그 시점에 sessions insert + used_sessions 차감이 한 번에 일어나고, 모달을 취소하면
   아무런 흔적도 남지 않는다("새 운동일지"/"직전 불러오기" 클릭 시의 안전장치) */
export type LiveRecordModalMode =
  | { type: "edit"; session: Session }
  | { type: "draft"; copyFromSessionId: string | null; nextSessionNumber: number; initialDate?: string };

interface Props {
  mode: LiveRecordModalMode;
  memberId: string;
  memberName: string;
  memberUsedSessions: number;
  // "새 운동일지(draft)"에서 "직전 루틴 불러오기" 버튼을 띄우기 위한 해당 회원의 전체 세션/기록 —
  // 호출 쪽(TrainerJournalSection)이 이미 들고 있는 데이터를 그대로 넘겨받아 추가 조회 없이 계산한다.
  // edit 모드만 쓰는 호출 쪽(회원 상세 페이지)에서는 생략 가능
  memberSessions?: Session[];
  memberRecordsBySession?: Record<string, ExerciseRecord[]>;
  onClose: () => void;
  onSaved: () => void;
}

// 전역 .pt-input(보더+min-height 56px+포커스 글로우)을 완전히 덮어써 앱 전역 모달
// 인풋(MODAL_INPUT)과 같은 무테 톤의 슬림한 rounded-xl 입력란으로 —
// "운동 프로그램 제목"/"다음 수업 포커스" 입력란에서 공용으로 쓴다
const SLIM_INPUT_STYLE: React.CSSProperties = {
  minHeight: 0,
  height: 40,
  borderRadius: 12,
  border: "none",
  background: "rgba(255,255,255,0.04)",
  padding: "0 14px",
  lineHeight: "40px",
  boxShadow: "none",
};

/* crypto.randomUUID()는 보안 컨텍스트(HTTPS) + 최신 브라우저 지원이 필요해서,
   일부 인앱 웹뷰/구버전 환경에서는 호출 시점에 예외가 던져진다 — "새 운동일지"를
   누르자마자(= emptyRow()가 가장 먼저 실행되는 순간) 페이지 전체가 죽는 원인이었다.
   여기 id는 화면에서 행을 구분하는 임시값일 뿐 저장 시 실제 DB id로 대체되므로,
   충돌 걱정 없이 쓸 수 있는 가벼운 대체 구현으로 교체한다 */
function generateTempId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const emptyRow = (): ExerciseSetRow => ({
  id: generateTempId(),
  name: "",
  weightKg: "",
  reps: "",
  sets: "",
  score: "",
  setSequenceSummary: "",
});

/* 새 운동일지 작성/수정 — 회차·날짜·운동 프로그램 제목, 종목별 상세(중량·횟수·세트·점수),
   세션 전체 공통 피드백(공개)·특이사항(비공개, 테스트 메모 포함), 근육 케어(비공개)만 다룬다.
   초기 평가/테스트·트레이너 계획 메모·숙제 배정은 운동일지 탭/회원 상세의 다른 화면이 전담 */
export function LiveRecordModal({
  mode, memberId, memberName, memberUsedSessions,
  memberSessions = [], memberRecordsBySession = {}, onClose, onSaved,
}: Props) {
  const [rows, setRows] = useState<ExerciseSetRow[]>([]);
  /* 세션 전체 공통 피드백(회원 공개) / 특이사항(트레이너 비공개, 테스트 메모 포함) — 종목마다가 아니라 전체 1개씩 */
  const [feedback, setFeedback] = useState(mode.type === "edit" ? mode.session.feedback ?? "" : "");
  const [privateNote, setPrivateNote] = useState(mode.type === "edit" ? mode.session.private_note ?? "" : "");
  /* 근육 케어(이완/케어) 내역 — 트레이너 전용, 운동일지에서 한눈에 파악 */
  const [careNote, setCareNote] = useState(mode.type === "edit" ? mode.session.care_note ?? "" : "");
  const [title, setTitle] = useState(mode.type === "edit" ? mode.session.title ?? "" : "");
  // 시작 시간 — lib/memberSession의 findNextSessionIdWithTime이 당일 "다음 수업" 판정에
  // 이 값을 쓰므로, edit/draft 모두에서 설정·수정할 수 있게 함
  const [time, setTime] = useState(mode.type === "edit" ? mode.session.time ?? "" : "");
  // 날짜 — draft는 처음부터 직접 지정(개인 운동통계 캘린더에서 날짜를 선택해 들어온 경우
  // initialDate를 그대로 초기값으로 씀), edit도 기존 날짜를 초기값으로 두고 그대로 수정 가능
  const [draftDate, setDraftDate] = useState(
    mode.type === "edit" ? mode.session.date : mode.initialDate ?? getTodayISO()
  );
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  const headerSessionNumber = mode.type === "edit" ? mode.session.session_number ?? "?" : mode.nextSessionNumber;
  const headerDate = draftDate;
  // 날짜(+시작 시간)가 아직 지나지 않았으면 저장해도 completed로 넘기지 않고 scheduled(예정)를
  // 유지함을 미리 알려줌 — 날짜만으로 당일인지가 아니라, 당일이라도 시작 시간이 아직 안
  // 지났으면 미래로 본다(예: 오늘 22:30 수업이면 그 전까지는 저장해도 자동 완료되지 않음)
  const isFutureSession = isSessionDateTimeInFuture(draftDate, time);
  // effect 재실행 범위를 모드의 실질적인 식별값으로만 한정 — mode 객체 자체는 매 렌더마다 새로 생성돼도 무방
  const modeKey = mode.type === "edit" ? `edit:${mode.session.id}` : `draft:${mode.copyFromSessionId ?? "new"}`;

  // 완료 상태가 아닌데 뭔가 이미 입력돼 있으면 "작성 중(임시저장)" — "저장"을 눌러도 완료로
  // 자동 전환되지 않고 그대로 유지되는 단계임을 상단 배지/경로 안내에서 보여주기 위함
  const hasContent = rows.some((r) => r.name.trim()) || !!title.trim() || !!feedback.trim() || !!privateNote.trim() || !!careNote.trim();
  const sessionPhase: SessionPhase =
    mode.type === "edit" && mode.session.status === "completed" ? "completed" : hasContent ? "draft" : "scheduled";
  const flowStepIndex = sessionPhase === "completed" ? 2 : sessionPhase === "draft" ? 1 : 0;

  // 종목 선택 편의 — 회원이 최근/자주 기록한 종목 이름 Top 8. 종목명 입력란 포커스 시
  // 탭 한 번으로 고를 수 있는 칩으로 노출(이미 넘겨받은 데이터로만 계산, 추가 조회 없음)
  const recentExerciseNames = useMemo(() => {
    const freq = new Map<string, number>();
    Object.values(memberRecordsBySession)
      .flat()
      .forEach((r) => freq.set(r.exercise_name, (freq.get(r.exercise_name) ?? 0) + 1));
    return Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name]) => name);
  }, [memberRecordsBySession]);

  // "직전 루틴 불러오기" 대상 — 새 운동일지(draft)에서만, 실제 종목이 기록된 가장 최근 완료 회차.
  // 이미 넘겨받은 데이터로만 계산하므로 추가 조회 없이 바로 판단 가능
  const latestRoutineCandidate = useMemo(() => {
    if (mode.type !== "draft") return null;
    const completedDesc = [...memberSessions]
      .filter((s) => s.status === "completed")
      .sort((a, b) => b.date.localeCompare(a.date) || (b.session_number ?? 0) - (a.session_number ?? 0));
    return completedDesc.find((s) => (memberRecordsBySession[s.id] ?? []).length > 0) ?? null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode.type, memberSessions, memberRecordsBySession]);

  const handleImportLatestRoutine = () => {
    if (!latestRoutineCandidate) return;
    const recs = memberRecordsBySession[latestRoutineCandidate.id] ?? [];
    setRows(
      recs.length > 0
        ? recs.map((r) => ({
            id: generateTempId(),
            name: r.exercise_name,
            weightKg: r.weight ?? "",
            reps: r.reps ?? "",
            sets: r.sets ?? "",
            score: r.score ?? "",
            setSequenceSummary: r.description ?? "",
          }))
        : [emptyRow()]
    );
    setTitle(latestRoutineCandidate.title ?? "");
  };

  useEffect(() => {
    document.body.classList.add("no-scroll");
    return () => document.body.classList.remove("no-scroll");
  }, []);

  useEffect(() => {
    (async () => {
      if (mode.type === "edit") {
        const { data: recs } = await supabase
          .from("exercise_records")
          .select("*")
          .eq("session_id", mode.session.id)
          .order("created_at", { ascending: true });

        setRows(
          (recs ?? []).length > 0
            ? (recs as ExerciseRecord[]).map((r) => ({
                id: r.id,
                name: r.exercise_name,
                weightKg: r.weight ?? "",
                reps: r.reps ?? "",
                sets: r.sets ?? "",
                score: r.score ?? "",
                setSequenceSummary: r.description ?? "",
              }))
            : [emptyRow()]
        );
      } else if (mode.copyFromSessionId) {
        // 직전 회차 불러오기 — 종목명·중량·횟수·세트·점수까지 그대로 복사
        const { data: recs } = await supabase
          .from("exercise_records")
          .select("*")
          .eq("session_id", mode.copyFromSessionId)
          .order("created_at", { ascending: true });
        setRows(
          (recs ?? []).length > 0
            ? (recs as ExerciseRecord[]).map((r) => ({
                id: generateTempId(),
                name: r.exercise_name,
                weightKg: r.weight ?? "",
                reps: r.reps ?? "",
                sets: r.sets ?? "",
                score: r.score ?? "",
                setSequenceSummary: r.description ?? "",
              }))
            : [emptyRow()]
        );
        const { data: srcSession } = await supabase
          .from("sessions")
          .select("title")
          .eq("id", mode.copyFromSessionId)
          .single();
        setTitle((srcSession as { title: string | null } | null)?.title ?? "");
      } else {
        setRows([emptyRow()]);
      }

      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modeKey, memberId]);

  // "저장"과 "수업 완료"를 분리된 명시적 액션으로 — markCompleted가 true일 때만 completed로
  // 전환 + 세션 차감까지 함께 처리하고, false면 내용만 그대로 저장해 작성 중(임시저장) 상태를
  // 유지한 채 재진입해도 입력값이 이어진다. 이미 completed인 회차는 markCompleted 값과
  // 무관하게 상태/차감을 건드리지 않아(아래 willComplete 계산) 중복 차감되지 않는다
  const persistContent = async (markCompleted: boolean) => {
    if (!draftDate) {
      alert("날짜를 선택해 주세요");
      return;
    }
    setSaving(true);

    let sessionId: string;

    if (mode.type === "edit") {
      const wasCompleted = mode.session.status === "completed";
      const willComplete = markCompleted && !wasCompleted;
      const { error: sessionUpdateError } = await supabase.from("sessions").update({
        date: draftDate,
        title: title.trim() || null,
        time: time || null,
        feedback: feedback.trim() || null,
        private_note: privateNote.trim() || null,
        care_note: careNote.trim() || null,
        ...(willComplete ? { status: "completed" } : {}),
      }).eq("id", mode.session.id);
      if (sessionUpdateError) {
        console.error("[LiveRecordModal] sessions update failed:", sessionUpdateError);
        alert(`세션 정보 저장에 실패했습니다.\n${sessionUpdateError.message}`);
        setSaving(false);
        return;
      }
      sessionId = mode.session.id;
      // total_sessions 한도에 딱 맞춰 증가를 멈추면, 한도를 넘겨 먼저 진행한 수업이
      // used_sessions에 반영되지 않은 채 조용히 빠진다 — 이후 재등록으로 total_sessions이
      // 늘어나도 이미 진행한 만큼이 잔여에서 빠지지 않아 실제보다 잔여가 많아 보이게 됨.
      // 그래서 한도와 무관하게 실제 진행 횟수를 그대로 누적하고, 잔여 표시 쪽에서만
      // 0 미만이 되지 않게 막는다(calculateRemainingSessions와 동일한 원칙)
      if (willComplete) {
        const { error: usedSessionsError } = await supabase
          .from("members").update({ used_sessions: memberUsedSessions + 1 }).eq("id", memberId);
        if (usedSessionsError) {
          console.error("[LiveRecordModal] members.used_sessions update failed:", usedSessionsError);
        }
      }
    } else {
      // "저장"을 누른 이 시점에만 회차를 실제로 생성 — 취소 시에는 아무 것도 생기지 않음.
      // markCompleted가 false면 아직 수행 전인 "예정/작성 중" 회차로 남겨 재진입 시 이어서
      // 작성할 수 있게 하고, "수업 완료"를 눌렀을 때만 completed + 세션 차감을 함께 처리한다
      const { data: newSession, error: sessionInsertError } = await supabase.from("sessions").insert({
        member_id: memberId,
        date: draftDate,
        time: time || null,
        status: markCompleted ? "completed" : "scheduled",
        session_number: mode.nextSessionNumber,
        title: title.trim() || null,
        feedback: feedback.trim() || null,
        private_note: privateNote.trim() || null,
        care_note: careNote.trim() || null,
      }).select().single();
      if (sessionInsertError || !newSession) {
        console.error("[LiveRecordModal] sessions insert failed:", sessionInsertError);
        alert(`운동일지 생성에 실패했습니다.\n${sessionInsertError?.message ?? "알 수 없는 오류"}`);
        setSaving(false);
        return;
      }
      sessionId = (newSession as Session).id;
      if (markCompleted) {
        const { error: usedSessionsError } = await supabase
          .from("members").update({ used_sessions: memberUsedSessions + 1 }).eq("id", memberId);
        if (usedSessionsError) {
          console.error("[LiveRecordModal] members.used_sessions update failed:", usedSessionsError);
        }
      }
    }

    // 운동 기록 — 기존 종목을 지우고 다시 쓰므로, 삭제/삽입 둘 다 에러를 확인해야
    // "저장은 됐는데 종목만 비어 있는" 상태가 조용히 발생하지 않는다
    const { error: deleteRecordsError } = await supabase.from("exercise_records").delete().eq("session_id", sessionId);
    if (deleteRecordsError) {
      console.error("[LiveRecordModal] exercise_records delete failed:", deleteRecordsError);
    }

    // score/description 컬럼이 아직 DB에 반영되지 않은 경우(PGRST204) 자동으로 컬럼을
    // 줄여 재시도 — 마이그레이션 적용 전에도 종목 기록 자체는 유실되지 않게 함
    const { error: insertRecordsError } = await insertExerciseRecordsWithFallback(sessionId, rows);
    if (insertRecordsError) {
      console.error("[LiveRecordModal] exercise_records insert failed:", insertRecordsError);
      alert(`종목 저장에 실패했습니다. 세션 메모는 저장됐지만 종목이 비어 있을 수 있습니다.\n${insertRecordsError.message}\n다시 시도해 주세요.`);
      setSaving(false);
      return; // 모달을 닫지 않고 그대로 두어 트레이너가 즉시 재시도할 수 있게 함
    }

    setSaving(false);
    onSaved();
    onClose();
  };

  const handleSaveDraft = () => { void persistContent(false); };

  const handleComplete = () => {
    if (isFutureSession && !confirm("아직 시작 전인 수업인데 완료로 확정할까요?")) return;
    void persistContent(true);
  };

  // 완료 취소 — 오작동 방지를 위해 확인 단계를 거친 뒤에만 completed → scheduled로
  // 되돌리고, 차감됐던 세션 1회를 복구한다
  const handleUncomplete = async () => {
    if (mode.type !== "edit" || mode.session.status !== "completed") return;
    if (!confirm("수업 완료를 취소할까요? 회원의 잔여 세션이 1회 복원됩니다.")) return;
    setSaving(true);
    const { error: statusError } = await supabase.from("sessions").update({ status: "scheduled" }).eq("id", mode.session.id);
    if (statusError) {
      console.error("[LiveRecordModal] sessions status revert failed:", statusError);
      alert(`완료 취소에 실패했습니다.\n${statusError.message}`);
      setSaving(false);
      return;
    }
    const { error: usedSessionsError } = await supabase
      .from("members").update({ used_sessions: Math.max(0, memberUsedSessions - 1) }).eq("id", memberId);
    if (usedSessionsError) {
      console.error("[LiveRecordModal] members.used_sessions revert failed:", usedSessionsError);
    }
    setSaving(false);
    onSaved();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col md:items-center md:justify-center md:bg-black/85 md:backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      {/* 모바일: 100dvh 풀스크린 페이지 / md 이상: 중앙 정렬 카드 모달 */}
      <div className="relative w-full min-w-0 max-w-full md:max-w-lg overflow-x-clip h-[100dvh] md:h-auto md:max-h-[92vh] bg-pt-3 anim-fade-slide flex flex-col rounded-none md:rounded-[24px] border-0 md:border md:border-white/[0.04]">
        {/* 헤더 — shrink-0, 라벨/타이틀/회차·날짜를 위계별로 분리, 항상 보임 */}
        <div className="shrink-0 flex flex-col gap-3 p-5 pb-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1 min-w-0">
              <p className="text-[11px] font-cond font-bold tracking-wider leading-none uppercase text-ink-3">
                {mode.type === "edit" ? "운동일지" : "새 운동일지"}
              </p>
              <div className="flex items-center gap-2 mt-0.5">
                <h3 className="font-display text-2xl text-ink-0 tracking-wide leading-none truncate">
                  {memberName}
                </h3>
                <span
                  className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-cond font-bold leading-none whitespace-nowrap"
                  style={{ background: "rgba(255,255,255,0.08)", color: PHASE_META[sessionPhase].color }}
                >
                  {PHASE_META[sessionPhase].label}
                </span>
              </div>
              <p className="font-cond text-xs tabular-nums text-ink-3 leading-none mt-0.5">
                {headerSessionNumber}회차 · {headerDate.replace(/-/g, ".")}
                {time ? ` · ${time}` : ""}
              </p>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 -m-1.5 text-ink-3 hover:text-ink-0 transition-colors shrink-0"
            >
              <X size={18} />
            </button>
          </div>

          {/* 경로 안내 — 프로그램 입력 → 저장(재진입 유지) → 수업 완료 1줄. 완료 후에도
              모달을 열어 내용을 고칠 수 있다는 걸 보여주기 위해 완료 단계에서도 계속 표시 */}
          <div className="flex items-center gap-1 flex-wrap">
            {FLOW_STEPS.map((step, i) => (
              <span key={step} className="flex items-center gap-1">
                {i > 0 && <span className="text-[10px]" style={{ color: "var(--ink-4)" }}>→</span>}
                <span
                  className="text-[10px] font-cond font-bold leading-none"
                  style={{ color: i === flowStepIndex ? "var(--ink-0)" : i < flowStepIndex ? "var(--ink-2)" : "var(--ink-4)" }}
                >
                  {step}
                </span>
              </span>
            ))}
          </div>
        </div>

        {/* 본문 — flex-1 overflow-y-auto로 스크롤, 헤더/하단 CTA는 고정. 하단 CTA와 겹치지 않게 여유 패딩 */}
        <div className="flex-1 overflow-y-auto px-5 pb-28 flex flex-col gap-4">
          {loading ? (
            <div className="py-12 text-center">
              <Loader2 className="animate-spin text-volt mx-auto" size={28} />
            </div>
          ) : (
            <>
              {/* 날짜·시작 시간 — 둘 다 edit/draft 공통으로 설정·수정 가능. "다음 수업" 판정이
                  당일 수업의 시작 시간을 반영하므로 시간을 비워두면 그 판정이 날짜 단위로만 동작함.
                  네이티브 date/time 인풋 대신 스케줄/일정 변경 모달과 동일한 컴팩트 칩+팝오버 피커 사용 */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="min-w-0">
                  <Field label="날짜">
                    <CompactDatePicker date={draftDate} onChange={setDraftDate} />
                  </Field>
                </div>
                <div className="min-w-0">
                  <Field label="시작 시간">
                    <CompactTimePicker time={time || "10:00"} onChange={setTime} />
                  </Field>
                </div>
              </div>

              {/* 직전 루틴 불러오기 — 새 운동일지 작성 시 가장 최근 완료 회차의 종목·중량·
                  횟수·세트·점수·제목을 한 번에 복사. 실제 기록이 있는 완료 회차가 있을 때만 노출 */}
              {mode.type === "draft" && latestRoutineCandidate && (
                <button
                  type="button"
                  onClick={handleImportLatestRoutine}
                  className="tap-haptic flex items-center justify-center gap-1.5 rounded-xl text-xs font-cond font-bold"
                  style={{ minHeight: 40, background: "var(--pt-4)", color: "var(--ink-1)" }}
                >
                  <RotateCcw size={13} style={{ color: "var(--volt)" }} />
                  직전({latestRoutineCandidate.session_number ?? "?"}회차) 루틴 불러오기
                </button>
              )}

              {/* 운동 프로그램 제목 */}
              <Field label="운동 프로그램 제목">
                <Input
                  placeholder="예: 가슴 운동의 날"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="pt-input-slim"
                  style={SLIM_INPUT_STYLE}
                />
              </Field>

              {/* 운동 프로그램 — 종목별 상세(중량·횟수·세트·점수) */}
              <ExerciseProgramList
                exercises={rows}
                exerciseOptions={ALL_EXERCISES}
                recentExerciseNames={recentExerciseNames}
                onAdd={() => setRows((p) => [...p, emptyRow()])}
                onChangeRow={(id, next) => setRows((p) => p.map((r) => (r.id === id ? next : r)))}
                onRemoveRow={(id) => setRows((p) => p.filter((r) => r.id !== id))}
              />

              {/* 세션 공통 메모 3종 — 라벨 색은 모두 동일(--ink-2)하게 통일하고,
                  공개/비공개 구분은 placeholder 문구로만 전달 */}
              <div className="flex flex-col gap-2">
                <CompactNoteField
                  label="피드백"
                  placeholder="공개 · 이번 수업 피드백"
                  value={feedback}
                  onChange={setFeedback}
                />
                <CompactNoteField
                  label="특이사항"
                  placeholder="비공개 · 특이사항 및 테스트 메모"
                  value={privateNote}
                  onChange={setPrivateNote}
                />
                <CompactNoteField
                  label="근육 케어"
                  placeholder="비공개 · 예: 좌측 승모근 이완, 고관절 가동성"
                  value={careNote}
                  onChange={setCareNote}
                />
              </div>
            </>
          )}
        </div>

        {/* 하단 CTA — shrink-0로 항상 바닥에 고정, 상단 X 닫기가 있으므로 취소 버튼은 없음.
            safe-area-inset-bottom이 0인 기기에서도 최소 여백이 보장되도록 더해서 계산
            (기존 .safe-pb는 padding-bottom을 통째로 inset 값으로 "교체"해 버려서
            홈 인디케이터가 없는/작은 기기에서는 여백이 아예 사라지는 문제가 있었음) */}
        {!loading && (
          <div
            className="shrink-0 px-5 pt-3 flex flex-col gap-2"
            style={{
              borderTop: "1px solid rgba(255,255,255,0.05)",
              paddingBottom: "calc(16px + env(safe-area-inset-bottom))",
            }}
          >
            {sessionPhase === "completed" ? (
              <>
                {/* 이미 완료된 회차 — "수정 저장"을 메인으로 둬 재확정 의도를 명확히 하고,
                    완료 취소는 아래 별도 확인 단계(window.confirm)를 거치는 보조 동작으로 분리 */}
                <button onClick={() => persistContent(true)} disabled={saving} className={modalCtaClass(saving, "w-full")}>
                  {saving ? "저장 중..." : "수정 저장"}
                </button>
                <button
                  onClick={handleUncomplete}
                  disabled={saving}
                  className="tap-haptic flex items-center justify-center gap-1.5 py-1 text-xs font-cond font-semibold text-ink-3 hover:text-ink-1 transition-colors disabled:opacity-40"
                >
                  <Undo2 size={13} />
                  완료 취소
                </button>
              </>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={handleSaveDraft}
                  disabled={saving}
                  className={modalCancelClass("!bg-white/[0.08] text-white w-full")}
                >
                  {saving ? "저장 중..." : "저장"}
                </button>
                <button onClick={handleComplete} disabled={saving} className={modalCtaClass(saving, "w-full")}>
                  {saving ? "처리 중..." : "수업 완료"}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function FieldLabel({ label, color }: { label: string; color?: string }) {
  return (
    <p
      className="text-[10px] font-cond font-bold tracking-wider uppercase leading-none"
      style={{ color: color ?? "var(--ink-2)" }}
    >
      {label}
    </p>
  );
}

function Field({
  label, color, hint, children,
}: {
  label: string;
  color?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-col gap-1">
        <FieldLabel label={label} color={color} />
        {hint && (
          <p className="text-[10px] font-cond text-ink-4 leading-none">{hint}</p>
        )}
      </div>
      {children}
    </div>
  );
}
