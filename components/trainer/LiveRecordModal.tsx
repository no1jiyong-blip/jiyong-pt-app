"use client";

import { useState, useEffect } from "react";
import { X, Loader2, ChevronDown, ChevronUp } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { ALL_EXERCISES, type Session, type ExerciseRecord } from "@/lib/types";
import { getTodayISO } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { ExerciseProgramList, type ExerciseSetRow } from "@/components/trainer/ExerciseProgramList";
import { CompactNoteField } from "@/components/trainer/CompactNoteField";

/* "edit": 이미 존재하는 회차를 수정 — 저장 즉시 해당 session row를 업데이트.
   "draft": 아직 DB에 아무 것도 생성하지 않은 새 운동일지 — "저장"을 눌러야만
   그 시점에 sessions insert + used_sessions 차감이 한 번에 일어나고, 모달을 취소하면
   아무런 흔적도 남지 않는다("새 운동일지"/"직전 불러오기" 클릭 시의 안전장치) */
export type LiveRecordModalMode =
  | { type: "edit"; session: Session }
  | { type: "draft"; copyFromSessionId: string | null; nextSessionNumber: number };

interface Props {
  mode: LiveRecordModalMode;
  memberId: string;
  memberName: string;
  memberUsedSessions: number;
  memberTotalSessions: number;
  onClose: () => void;
  onSaved: () => void;
}

// 전역 .pt-input(보더+min-height 56px+포커스 글로우)을 완전히 덮어써 슬림한 rounded-xl 입력란으로 —
// "운동 프로그램 제목"/"다음 수업 포커스" 입력란에서 공용으로 쓴다
const SLIM_INPUT_STYLE: React.CSSProperties = {
  minHeight: 0,
  height: 40,
  borderRadius: 12,
  border: "none",
  background: "var(--pt-4)",
  padding: "0 14px",
  lineHeight: "40px",
  boxShadow: "none",
};

const emptyRow = (): ExerciseSetRow => ({
  id: crypto.randomUUID(),
  name: "",
  weightKg: "",
  reps: "",
  sets: "",
  score: "",
  setSequenceSummary: "",
});

/* 새 운동일지 작성/수정 — 회차·날짜·운동 프로그램 제목, 종목별 상세(중량·횟수·세트·점수),
   세션 전체 공통 피드백(공개)·특이사항(비공개, 테스트 메모 포함), 근육 케어(비공개),
   다음 수업 예정 프로그램만 다룬다. 초기 평가/테스트·트레이너 계획 메모·숙제 배정은
   운동일지 탭/회원 상세의 다른 화면이 전담하므로 이 화면에는 두지 않는다 */
export function LiveRecordModal({ mode, memberId, memberName, memberUsedSessions, memberTotalSessions, onClose, onSaved }: Props) {
  const [rows, setRows] = useState<ExerciseSetRow[]>([]);
  /* 세션 전체 공통 피드백(회원 공개) / 특이사항(트레이너 비공개, 테스트 메모 포함) — 종목마다가 아니라 전체 1개씩 */
  const [feedback, setFeedback] = useState(mode.type === "edit" ? mode.session.feedback ?? "" : "");
  const [privateNote, setPrivateNote] = useState(mode.type === "edit" ? mode.session.private_note ?? "" : "");
  /* 근육 케어(이완/케어) 내역 — 트레이너 전용, 운동일지에서 한눈에 파악 */
  const [careNote, setCareNote] = useState(mode.type === "edit" ? mode.session.care_note ?? "" : "");
  const [title, setTitle] = useState(mode.type === "edit" ? mode.session.title ?? "" : "");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  /* 다음 수업 예정 프로그램 — 저장 시 다음 예정 회차의 제목·예정 종목에 반영 */
  const [nextSessionId, setNextSessionId] = useState<string | null>(null);
  const [nextFocus, setNextFocus] = useState("");
  const [nextExercisesText, setNextExercisesText] = useState("");
  const [showNextProgram, setShowNextProgram] = useState(false);

  const headerSessionNumber = mode.type === "edit" ? mode.session.session_number ?? "?" : mode.nextSessionNumber;
  const headerDate = mode.type === "edit" ? mode.session.date : getTodayISO();
  // effect 재실행 범위를 모드의 실질적인 식별값으로만 한정 — mode 객체 자체는 매 렌더마다 새로 생성돼도 무방
  const modeKey = mode.type === "edit" ? `edit:${mode.session.id}` : `draft:${mode.copyFromSessionId ?? "new"}`;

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
                id: crypto.randomUUID(),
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

      // 다음 수업 예정 프로그램 — 저장 시 반영할 다음 예정 회차 탐색
      const { data: upcomingSessions } = await supabase
        .from("sessions")
        .select("*")
        .eq("member_id", memberId)
        .eq("status", "scheduled")
        .gte("date", getTodayISO())
        .order("date", { ascending: true })
        .limit(5);
      const currentSessionId = mode.type === "edit" ? mode.session.id : null;
      const next = (upcomingSessions as Session[] | null)?.find((s) => s.id !== currentSessionId) ?? null;
      if (next) {
        setNextSessionId(next.id);
        setNextFocus(next.title ?? "");
        const { data: nextRecs } = await supabase
          .from("exercise_records")
          .select("exercise_name")
          .eq("session_id", next.id)
          .order("created_at", { ascending: true });
        setNextExercisesText((nextRecs ?? []).map((r: { exercise_name: string }) => r.exercise_name).join(", "));
      }

      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modeKey, memberId]);

  const save = async () => {
    setSaving(true);

    let sessionId: string;

    if (mode.type === "edit") {
      const { error: sessionUpdateError } = await supabase.from("sessions").update({
        title: title.trim() || null,
        feedback: feedback.trim() || null,
        private_note: privateNote.trim() || null,
        care_note: careNote.trim() || null,
      }).eq("id", mode.session.id);
      if (sessionUpdateError) {
        console.error("[LiveRecordModal] sessions update failed:", sessionUpdateError);
        alert(`세션 정보 저장에 실패했습니다.\n${sessionUpdateError.message}`);
        setSaving(false);
        return;
      }
      sessionId = mode.session.id;
    } else {
      // "저장"을 누른 이 시점에만 완료 회차를 실제로 생성 + 세션 차감 — 취소 시에는 아무 것도 생기지 않음
      const { data: newSession, error: sessionInsertError } = await supabase.from("sessions").insert({
        member_id: memberId,
        date: getTodayISO(),
        status: "completed",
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
      if (memberUsedSessions < memberTotalSessions) {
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

    const validRows = rows.filter((r) => r.name.trim());
    if (validRows.length > 0) {
      const { error: insertRecordsError } = await supabase.from("exercise_records").insert(
        validRows.map((r) => ({
          session_id: sessionId,
          exercise_name: r.name.trim(),
          weight: r.weightKg === "" ? null : r.weightKg,
          reps: r.reps === "" ? null : r.reps,
          sets: r.sets === "" ? null : r.sets,
          score: r.score === "" ? null : r.score,
          // 세트별 흐름 요약("40kg×12회 · 50kg×8회") — 통계용 weight/reps/sets와 별개로 보존
          description: r.setSequenceSummary || null,
        }))
      );
      if (insertRecordsError) {
        console.error("[LiveRecordModal] exercise_records insert failed:", insertRecordsError);
        alert(`종목 저장에 실패했습니다. 세션 메모는 저장됐지만 종목이 비어 있을 수 있습니다.\n${insertRecordsError.message}\n다시 시도해 주세요.`);
        setSaving(false);
        return; // 모달을 닫지 않고 그대로 두어 트레이너가 즉시 재시도할 수 있게 함
      }
    }

    // 다음 수업 예정 프로그램 — 다음 예정 회차의 제목·예정 종목으로 반영(회원 앱 "다음 수업"에 연결)
    if (nextSessionId) {
      const { error: nextTitleError } = await supabase
        .from("sessions").update({ title: nextFocus.trim() || null }).eq("id", nextSessionId);
      if (nextTitleError) {
        console.error("[LiveRecordModal] next session title update failed:", nextTitleError);
      }
      const { error: nextDeleteError } = await supabase.from("exercise_records").delete().eq("session_id", nextSessionId);
      if (nextDeleteError) {
        console.error("[LiveRecordModal] next session exercise_records delete failed:", nextDeleteError);
      }
      const nextNames = nextExercisesText.split(",").map((n) => n.trim()).filter(Boolean);
      if (nextNames.length > 0) {
        const { error: nextInsertError } = await supabase.from("exercise_records").insert(
          nextNames.map((name) => ({
            session_id: nextSessionId,
            exercise_name: name,
            weight: null,
            reps: null,
            sets: null,
          }))
        );
        if (nextInsertError) {
          console.error("[LiveRecordModal] next session exercise_records insert failed:", nextInsertError);
        }
      }
    }

    setSaving(false);
    onSaved();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/85 backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="w-full md:max-w-lg max-h-[92vh] overflow-y-auto bg-pt-3 anim-fade-slide flex flex-col gap-4 p-5 safe-pb"
        style={{ border: "1px solid rgba(255,255,255,0.04)", borderRadius: "24px 24px 0 0" }}
      >
        {/* Drag handle */}
        <div className="md:hidden mx-auto rounded-full" style={{ width: 40, height: 4, backgroundColor: "var(--pt-5)" }} />

        {/* 헤더 — 라벨/타이틀/회차·날짜를 위계별로 분리 */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1 min-w-0">
            <p className="text-[11px] text-ink-3 font-cond font-bold tracking-wider leading-none uppercase">새 운동일지</p>
            <h3 className="font-display text-2xl text-ink-0 tracking-wide leading-none truncate mt-0.5">
              {memberName}
            </h3>
            <p className="font-cond text-xs tabular-nums text-ink-3 leading-none">
              {headerSessionNumber}회차 · {headerDate.replace(/-/g, ".")}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 -m-1.5 text-ink-3 hover:text-ink-0 transition-colors shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {loading ? (
          <div className="py-12 text-center">
            <Loader2 className="animate-spin text-volt mx-auto" size={28} />
          </div>
        ) : (
          <>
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

            {/* 다음 수업 예정 프로그램 — 예정된 다음 수업이 있을 때만 노출 (접기/펼치기) */}
            {nextSessionId && (
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => setShowNextProgram((v) => !v)}
                  className="tap-haptic flex items-center justify-between gap-3 w-full text-left"
                >
                  <FieldLabel label="다음 수업 예정 프로그램" />
                  {showNextProgram ? <ChevronUp size={14} className="text-ink-3 shrink-0" /> : <ChevronDown size={14} className="text-ink-3 shrink-0" />}
                </button>
                {!showNextProgram ? (
                  <p className="text-[11px] font-cond text-ink-4 leading-relaxed truncate">
                    {nextFocus || nextExercisesText ? `${nextFocus || "포커스 미지정"}${nextExercisesText ? ` · ${nextExercisesText}` : ""}` : "탭해서 다음 수업 프로그램을 지정하세요"}
                  </p>
                ) : (
                  <div className="flex flex-col gap-1.5 anim-fade-slide">
                    <Input
                      placeholder="다음 수업 포커스 (예: 하체 집중)"
                      value={nextFocus}
                      onChange={(e) => setNextFocus(e.target.value)}
                      className="pt-input-slim"
                      style={SLIM_INPUT_STYLE}
                    />
                    <CompactNoteField
                      label="예정 종목"
                      placeholder="쉼표로 구분해 입력 (예: 스쿼트, 레그프레스, 런지)"
                      value={nextExercisesText}
                      onChange={setNextExercisesText}
                    />
                    <p className="text-[10px] font-cond text-ink-4 leading-none">
                      저장하면 회원 앱 "다음 수업" 카드에 바로 반영됩니다
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* 저장/취소 — 저장이 주 버튼으로 공간을 차지하고, 취소는 텍스트형 보조 버튼으로 위계를 낮춤 */}
            <div className="flex items-center gap-2 pt-1">
              <button
                onClick={save}
                disabled={saving}
                className="btn-volt font-display tracking-wider flex-1"
                style={{
                  minHeight: 50,
                  fontSize: 15,
                  borderRadius: 12,
                  background: "var(--pt-5)",
                  color: "var(--volt)",
                  border: "1px solid rgba(211,255,82,0.22)",
                  boxShadow: "none",
                }}
              >
                {saving ? "저장 중..." : "저장"}
              </button>
              <button
                onClick={onClose}
                className="font-cond font-bold text-ink-3 hover:text-ink-1 transition-colors shrink-0"
                style={{ minHeight: 50, padding: "0 16px" }}
              >
                취소
              </button>
            </div>
          </>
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
