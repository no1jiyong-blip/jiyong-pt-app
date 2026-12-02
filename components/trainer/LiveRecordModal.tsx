"use client";

import { useState, useEffect } from "react";
import { X, Loader2, ChevronDown, ChevronUp } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { ALL_EXERCISES, type Session, type ExerciseRecord } from "@/lib/types";
import { getTodayISO } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { ExerciseProgramList, type ExerciseSetRow } from "@/components/trainer/ExerciseProgramList";
import { CompactNoteField } from "@/components/trainer/CompactNoteField";

interface Props {
  session: Session;
  memberId: string;
  memberName: string;
  onClose: () => void;
  onSaved: () => void;
}

const emptyRow = (): ExerciseSetRow => ({
  id: crypto.randomUUID(),
  name: "",
  weightKg: "",
  reps: "",
  sets: "",
  score: "",
});

/* 새 운동일지 작성/수정 — 회차·날짜·운동 프로그램 제목, 종목별 상세(중량·횟수·세트·점수),
   세션 전체 공통 피드백(공개)·특이사항(비공개, 테스트 메모 포함), 근육 케어(비공개),
   다음 수업 예정 프로그램만 다룬다. 초기 평가/테스트·트레이너 계획 메모·숙제 배정은
   운동일지 탭/회원 상세의 다른 화면이 전담하므로 이 화면에는 두지 않는다 */
export function LiveRecordModal({ session, memberId, memberName, onClose, onSaved }: Props) {
  const [rows, setRows] = useState<ExerciseSetRow[]>([]);
  /* 세션 전체 공통 피드백(회원 공개) / 특이사항(트레이너 비공개, 테스트 메모 포함) — 종목마다가 아니라 전체 1개씩 */
  const [feedback, setFeedback] = useState(session.feedback ?? "");
  const [privateNote, setPrivateNote] = useState(session.private_note ?? "");
  /* 근육 케어(이완/케어) 내역 — 트레이너 전용, 운동일지에서 한눈에 파악 */
  const [careNote, setCareNote] = useState(session.care_note ?? "");
  const [title, setTitle] = useState(session.title ?? "");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  /* 다음 수업 예정 프로그램 — 저장 시 다음 예정 회차의 제목·예정 종목에 반영 */
  const [nextSessionId, setNextSessionId] = useState<string | null>(null);
  const [nextFocus, setNextFocus] = useState("");
  const [nextExercisesText, setNextExercisesText] = useState("");
  const [showNextProgram, setShowNextProgram] = useState(false);

  useEffect(() => {
    document.body.classList.add("no-scroll");
    return () => document.body.classList.remove("no-scroll");
  }, []);

  useEffect(() => {
    (async () => {
      const { data: recs } = await supabase
        .from("exercise_records")
        .select("*")
        .eq("session_id", session.id)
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
            }))
          : [emptyRow()]
      );

      // 다음 수업 예정 프로그램 — 저장 시 반영할 다음 예정 회차 탐색
      const { data: upcomingSessions } = await supabase
        .from("sessions")
        .select("*")
        .eq("member_id", memberId)
        .eq("status", "scheduled")
        .gte("date", getTodayISO())
        .order("date", { ascending: true })
        .limit(5);
      const next = (upcomingSessions as Session[] | null)?.find((s) => s.id !== session.id) ?? null;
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
  }, [session.id, memberId]);

  const save = async () => {
    setSaving(true);

    // 세션 기본 정보
    await supabase.from("sessions").update({
      title: title.trim() || null,
      feedback: feedback.trim() || null,
      private_note: privateNote.trim() || null,
      care_note: careNote.trim() || null,
    }).eq("id", session.id);

    // 운동 기록
    await supabase.from("exercise_records").delete().eq("session_id", session.id);
    const validRows = rows.filter((r) => r.name.trim());
    if (validRows.length > 0) {
      await supabase.from("exercise_records").insert(
        validRows.map((r) => ({
          session_id: session.id,
          exercise_name: r.name.trim(),
          weight: r.weightKg === "" ? null : r.weightKg,
          reps: r.reps === "" ? null : r.reps,
          sets: r.sets === "" ? null : r.sets,
          score: r.score === "" ? null : r.score,
        }))
      );
    }

    // 다음 수업 예정 프로그램 — 다음 예정 회차의 제목·예정 종목으로 반영(회원 앱 "다음 수업"에 연결)
    if (nextSessionId) {
      await supabase.from("sessions").update({ title: nextFocus.trim() || null }).eq("id", nextSessionId);
      await supabase.from("exercise_records").delete().eq("session_id", nextSessionId);
      const nextNames = nextExercisesText.split(",").map((n) => n.trim()).filter(Boolean);
      if (nextNames.length > 0) {
        await supabase.from("exercise_records").insert(
          nextNames.map((name) => ({
            session_id: nextSessionId,
            exercise_name: name,
            weight: null,
            reps: null,
            sets: null,
          }))
        );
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
        className="w-full md:max-w-lg max-h-[92vh] overflow-y-auto bg-pt-3 anim-fade-slide flex flex-col gap-6 p-7 safe-pb"
        style={{ border: "1px solid var(--volt-glow-2)", borderRadius: "24px 24px 0 0" }}
      >
        {/* Drag handle */}
        <div className="md:hidden mx-auto rounded-full" style={{ width: 40, height: 4, backgroundColor: "var(--pt-5)" }} />

        {/* 헤더 — 회차·날짜 */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-2 min-w-0">
            <p className="text-xs text-volt font-cond font-bold tracking-wider leading-none uppercase">새 운동일지</p>
            <h3 className="font-display text-2xl text-ink-0 tracking-wider leading-none truncate">
              {memberName} · {session.session_number ?? "?"}회차 · {session.date}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="w-11 h-11 rounded-full bg-pt-2 hover:bg-pt-4 flex items-center justify-center text-ink-2 shrink-0"
          >
            <X size={16} />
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
              <Input placeholder="예: 가슴 운동의 날" value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>

            {/* 운동 프로그램 — 종목별 상세(중량·횟수·세트·점수) */}
            <ExerciseProgramList
              exercises={rows}
              exerciseOptions={ALL_EXERCISES}
              onAdd={() => setRows((p) => [...p, emptyRow()])}
              onChangeRow={(id, next) => setRows((p) => p.map((r) => (r.id === id ? next : r)))}
              onRemoveRow={(id) => setRows((p) => p.filter((r) => r.id !== id))}
            />

            {/* 세션 전체 공통 피드백 — 회원 공개, 종목별이 아니라 전체 1개 */}
            <CompactNoteField
              label="피드백"
              color="var(--volt)"
              badge="회원 공개"
              placeholder="이번 수업 공개 피드백"
              value={feedback}
              onChange={setFeedback}
            />

            {/* 세션 전체 공통 특이사항 — 트레이너 비공개, 테스트 메모도 이곳에 */}
            <CompactNoteField
              label="특이사항"
              color="var(--ink-2)"
              badge="트레이너 비공개 · 테스트 메모"
              placeholder="비공개 특이사항 및 테스트 메모"
              value={privateNote}
              onChange={setPrivateNote}
            />

            {/* 근육 케어(이완/케어) 내역 — 트레이너 전용 */}
            <CompactNoteField
              label="근육 케어 / 이완 내역"
              color="var(--ink-2)"
              badge="비공개"
              placeholder="예: 좌측 승모근 이완, 고관절 가동성 케어"
              value={careNote}
              onChange={setCareNote}
            />

            {/* 다음 수업 예정 프로그램 — 접기/펼치기 */}
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={() => setShowNextProgram((v) => !v)}
                className="tap-haptic flex items-center justify-between gap-3 w-full text-left"
              >
                <FieldLabel label="다음 수업 예정 프로그램" color="var(--info)" />
                {showNextProgram ? <ChevronUp size={14} className="text-ink-3 shrink-0" /> : <ChevronDown size={14} className="text-ink-3 shrink-0" />}
              </button>
              {!nextSessionId ? (
                <p className="text-[11px] font-cond text-ink-4 leading-relaxed">
                  예정된 다음 수업이 없어 지정할 수 없습니다
                </p>
              ) : !showNextProgram ? (
                <p className="text-[11px] font-cond text-ink-4 leading-relaxed truncate">
                  {nextFocus || nextExercisesText ? `${nextFocus || "포커스 미지정"}${nextExercisesText ? ` · ${nextExercisesText}` : ""}` : "탭해서 다음 수업 프로그램을 지정하세요"}
                </p>
              ) : (
                <div className="flex flex-col gap-2.5 anim-fade-slide">
                  <Input
                    placeholder="다음 수업 포커스 (예: 하체 집중)"
                    value={nextFocus}
                    onChange={(e) => setNextFocus(e.target.value)}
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

            {/* 저장/취소 */}
            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                onClick={save}
                disabled={saving}
                className="btn-volt font-display tracking-wider"
                style={{ minHeight: 60, fontSize: 16 }}
              >
                {saving ? "저장 중..." : "저장"}
              </button>
              <button onClick={onClose} className="btn-ghost" style={{ minHeight: 60 }}>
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
    <div className="flex flex-col gap-2.5">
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
