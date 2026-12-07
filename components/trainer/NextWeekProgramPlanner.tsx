"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, Plus } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { ALL_EXERCISES, type Session, type ExerciseRecord } from "@/lib/types";
import { addDaysISO, formatShortKoreanDate, getTodayISO } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { ExerciseProgramList, type ExerciseSetRow } from "@/components/trainer/ExerciseProgramList";
import { insertExerciseRecordsWithFallback } from "@/lib/exerciseRecords";

const MAX_SLOTS = 5;

const emptyRow = (): ExerciseSetRow => ({
  id: crypto.randomUUID(),
  name: "",
  weightKg: "",
  reps: "",
  sets: "",
  score: "",
  setSequenceSummary: "",
});

/* 전주에 다음 주 운동 프로그램을 미리 설계하는 전용 섹션 — 회원의 예정(scheduled) 회차
   최대 5개까지 각각 "프로그램 제목"과 "예정 종목 리스트(목표 세트/중량/횟수)"를 미리
   기입해 sessions.title / exercise_records에 그대로 저장한다. 수행 점수는 아직 없으므로
   ExerciseProgramList의 showScore=false로 숨김. 해당 회차가 나중에 완료 처리되고
   "새 운동일지"에서 편집(edit 모드)될 때, LiveRecordModal이 이미 하던 대로 해당 session의
   exercise_records를 그대로 불러오기 때문에 여기서 미리 채운 제목·종목이 자동으로 이어진다 */
export function NextWeekProgramPlanner({
  memberId,
  upcomingSessions,
  recordsBySession,
  sessionNumberMap,
  maxSessionNumber,
  onUpdate,
}: {
  memberId: string;
  upcomingSessions: Session[]; // 예정/미완료 회차, 날짜 오름차순, 최대 5개로 이미 잘라서 전달됨
  recordsBySession: Record<string, ExerciseRecord[]>;
  // TrainerJournalSection이 buildSessionNumberMap으로 완료+예정 전체에 걸쳐 한 번만 계산해 공유 —
  // Hub와 동일한 기준으로 "?회차"를 채워서 번호가 겹치거나 어긋나지 않게 함
  sessionNumberMap: Record<string, number>;
  maxSessionNumber: number;
  onUpdate: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [addingSlot, setAddingSlot] = useState(false);
  const [newSlotDate, setNewSlotDate] = useState(() =>
    addDaysISO(upcomingSessions[upcomingSessions.length - 1]?.date ?? getTodayISO(), 7)
  );
  // 시작 시간 — 당일 "다음 수업" 판정(lib/memberSession의 findNextSessionIdWithTime)이 날짜뿐
  // 아니라 시간까지 반영하므로, 여기서 시간을 비워두면 그 판정이 항상 날짜 단위로만 동작한다
  const [newSlotTime, setNewSlotTime] = useState("09:00");

  const addSlot = async () => {
    if (upcomingSessions.length >= MAX_SLOTS || addingSlot) return;
    if (!newSlotDate) {
      alert("날짜를 선택해 주세요");
      return;
    }
    setAddingSlot(true);
    const { error } = await supabase.from("sessions").insert({
      member_id: memberId,
      date: newSlotDate,
      time: newSlotTime || null,
      status: "scheduled",
      session_number: maxSessionNumber + 1,
    });
    if (error) {
      console.error("[NextWeekProgramPlanner] slot insert failed:", error);
      alert(`예정 회차 추가에 실패했습니다.\n${error.message}`);
    } else {
      setNewSlotDate(addDaysISO(newSlotDate, 7));
      onUpdate();
    }
    setAddingSlot(false);
  };

  return (
    <div className="rounded-2xl" style={{ background: "var(--pt-2)" }}>
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="tap-haptic flex w-full items-center justify-between gap-3 px-4 py-3"
      >
        <div className="flex items-center gap-2">
          <span className="font-cond text-sm font-bold text-ink-0">다음 주 예정 프로그램</span>
          <span className="font-cond text-[11px] tabular-nums text-ink-3">{upcomingSessions.length}건</span>
        </div>
        {expanded ? <ChevronUp size={16} className="text-ink-3 shrink-0" /> : <ChevronDown size={16} className="text-ink-3 shrink-0" />}
      </button>

      {expanded && (
        <div className="flex flex-col gap-2.5 px-3 pb-3 anim-fade-slide">
          {upcomingSessions.length === 0 ? (
            <p className="text-xs font-cond text-ink-4 text-center py-3">
              예정된 회차가 없습니다. 아래에서 날짜를 지정해 미리 설계해 보세요.
            </p>
          ) : (
            upcomingSessions.map((s, i) => (
              <PlanSlotCard
                key={s.id}
                session={s}
                isNext={i === 0}
                displayNumber={sessionNumberMap[s.id] ?? null}
                records={recordsBySession[s.id] ?? []}
                onSaved={onUpdate}
              />
            ))
          )}
          {upcomingSessions.length < MAX_SLOTS && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={newSlotDate}
                onChange={(e) => setNewSlotDate(e.target.value)}
                className="pt-input-slim min-w-0 flex-1 text-xs tabular-nums"
                style={{ height: 36, minHeight: 0, borderRadius: 10, border: "none", background: "var(--pt-3)", padding: "0 10px", lineHeight: "36px", colorScheme: "dark" }}
              />
              <input
                type="time"
                value={newSlotTime}
                onChange={(e) => setNewSlotTime(e.target.value)}
                className="pt-input-slim shrink-0 text-xs tabular-nums"
                style={{ width: 92, height: 36, minHeight: 0, borderRadius: 10, border: "none", background: "var(--pt-3)", padding: "0 10px", lineHeight: "36px", colorScheme: "dark" }}
              />
              <button
                type="button"
                onClick={addSlot}
                disabled={addingSlot}
                className="tap-haptic flex shrink-0 items-center justify-center gap-1 rounded-xl px-3 text-xs font-cond font-bold text-volt"
                style={{ background: "var(--pt-3)", height: 36 }}
              >
                <Plus size={12} strokeWidth={3} /> {addingSlot ? "추가 중..." : "예정 회차 추가"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function PlanSlotCard({
  session,
  isNext,
  displayNumber,
  records,
  onSaved,
}: {
  session: Session;
  isNext: boolean;
  displayNumber: number | null;
  records: ExerciseRecord[];
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(session.title ?? "");
  const [time, setTime] = useState(session.time ?? "");
  const [rows, setRows] = useState<ExerciseSetRow[]>(() =>
    records.length > 0
      ? records.map((r) => ({
          id: r.id,
          name: r.exercise_name,
          weightKg: r.weight ?? "",
          reps: r.reps ?? "",
          sets: r.sets ?? "",
          score: "",
          setSequenceSummary: r.description ?? "",
        }))
      : [emptyRow()]
  );
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const save = async () => {
    setSaving(true);
    setSaved(false);

    const { error: titleError } = await supabase
      .from("sessions").update({ title: title.trim() || null, time: time || null }).eq("id", session.id);
    if (titleError) {
      console.error("[NextWeekProgramPlanner] title update failed:", titleError);
    }

    const { error: deleteError } = await supabase.from("exercise_records").delete().eq("session_id", session.id);
    if (deleteError) {
      console.error("[NextWeekProgramPlanner] exercise_records delete failed:", deleteError);
    }

    // score/description 컬럼이 아직 DB에 반영되지 않은 경우(PGRST204) 자동으로 컬럼을
    // 줄여 재시도 — 마이그레이션 적용 전에도 예정 종목 자체는 유실되지 않게 함
    const { error: insertError } = await insertExerciseRecordsWithFallback(session.id, rows);
    if (insertError) {
      console.error("[NextWeekProgramPlanner] exercise_records insert failed:", insertError);
      alert(`예정 종목 저장에 실패했습니다.\n${insertError.message}`);
      setSaving(false);
      return;
    }

    setSaving(false);
    setSaved(true);
    onSaved();
  };

  return (
    <div className="rounded-xl p-3 flex flex-col gap-2.5" style={{ background: "var(--pt-3)" }}>
      <div className="flex items-center gap-2">
        <span
          className="rounded-full px-1.5 py-[1px] text-[9px] font-cond font-bold leading-tight whitespace-nowrap"
          style={isNext ? { background: "rgba(211,255,82,0.15)", color: "var(--volt)" } : { background: "var(--pt-4)", color: "var(--ink-3)" }}
        >
          {isNext ? "다음 수업" : "예정"}
        </span>
        <span className="font-cond text-xs font-bold tabular-nums text-ink-3">
          {displayNumber ?? session.session_number ?? "?"}회차 · {formatShortKoreanDate(session.date)}
          {time ? ` · ${time}` : ""}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <Input
          placeholder="예: 가슴 운동의 날"
          value={title}
          onChange={(e) => { setTitle(e.target.value); setSaved(false); }}
          className="pt-input-slim min-w-0 flex-1"
          style={{ minHeight: 0, height: 36, borderRadius: 10, border: "none", background: "var(--pt-4)", padding: "0 12px", lineHeight: "36px", fontSize: 13 }}
        />
        <input
          type="time"
          value={time}
          onChange={(e) => { setTime(e.target.value); setSaved(false); }}
          aria-label="시작 시간"
          className="pt-input-slim shrink-0 tabular-nums"
          style={{ width: 92, minHeight: 0, height: 36, borderRadius: 10, border: "none", background: "var(--pt-4)", padding: "0 10px", lineHeight: "36px", fontSize: 13, colorScheme: "dark" }}
        />
      </div>

      <ExerciseProgramList
        exercises={rows}
        exerciseOptions={ALL_EXERCISES}
        showScore={false}
        onAdd={() => { setRows((p) => [...p, emptyRow()]); setSaved(false); }}
        onChangeRow={(id, next) => { setRows((p) => p.map((r) => (r.id === id ? next : r))); setSaved(false); }}
        onRemoveRow={(id) => { setRows((p) => p.filter((r) => r.id !== id)); setSaved(false); }}
      />

      <button
        type="button"
        onClick={save}
        disabled={saving}
        className="tap-haptic rounded-xl py-2 text-xs font-cond font-bold"
        style={{ background: "var(--pt-5)", color: "var(--volt)" }}
      >
        {saving ? "저장 중..." : saved ? "저장됨 ✓" : "예정 프로그램 저장"}
      </button>
    </div>
  );
}
