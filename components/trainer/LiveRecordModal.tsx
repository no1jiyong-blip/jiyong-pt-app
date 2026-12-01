"use client";

import { useState, useEffect } from "react";
import { X, Plus, Trash2, Loader2, Shield, Scale, ChevronDown, ChevronUp, History, ClipboardList } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { ALL_EXERCISES, type Session, type ExerciseRecord, type SessionQuality, type Member } from "@/lib/types";
import { getTodayISO } from "@/lib/utils";
import { Input, Textarea } from "@/components/ui/input";
import { AssignHomeworkSheet } from "@/components/trainer/AssignHomeworkSheet";

interface Props {
  session: Session;
  memberId: string;
  memberName: string;
  onClose: () => void;
  onSaved: () => void;
}

interface PrevSessionRef {
  date: string;
  title: string | null;
  records: { exercise_name: string; weight: number | null; reps: number | null; sets: number | null }[];
}

interface Row {
  exercise_name: string;
  weight: number;
  reps: number;
  sets: number;
}

export function LiveRecordModal({ session, memberId, memberName, onClose, onSaved }: Props) {
  const [rows, setRows] = useState<Row[]>([]);
  const [trainerNote, setTrainerNote] = useState(session.trainer_note ?? "");
  const [feedback, setFeedback] = useState(session.feedback ?? "");
  const [privateNote, setPrivateNote] = useState(session.private_note ?? "");
  /* 근육 케어(이완/케어) 내역 — 트레이너 전용, 운동일지에서 한눈에 파악 */
  const [careNote, setCareNote] = useState(session.care_note ?? "");
  const [videoUrl, setVideoUrl] = useState(session.video_url ?? "");
  const [title, setTitle] = useState(session.title ?? "");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  /* 이번 주 숙제 배정 — 수업 기록 화면에서도 바로 열 수 있게 */
  const [programTrack, setProgramTrack] = useState<Member["program_track"]>("strength");
  const [showAssignHomework, setShowAssignHomework] = useState(false);

  /* 초기 평가/테스트(코어·밸런스) — 매 수업 기본은 접힌 상태, 필요할 때만 펼침 */
  const [showQuality, setShowQuality] = useState(false);

  /* 직전 회차 참고 — 종목/중량/세트 흐름 확인용(조회 전용) */
  const [prevSession, setPrevSession] = useState<PrevSessionRef | null>(null);

  /* 다음 수업 예정 프로그램 — 저장 시 다음 예정 회차의 제목·예정 종목에 반영 */
  const [nextSessionId, setNextSessionId] = useState<string | null>(null);
  const [nextFocus, setNextFocus] = useState("");
  const [nextExercisesText, setNextExercisesText] = useState("");
  const [showNextProgram, setShowNextProgram] = useState(false);

  /* 코어/밸런스 품질 점수 */
  const [coreScore, setCoreScore] = useState<number | null>(null);
  const [leftScore, setLeftScore] = useState<number | null>(null);
  const [rightScore, setRightScore] = useState<number | null>(null);
  const [balanceNote, setBalanceNote] = useState("");
  const [existingQualityId, setExistingQualityId] = useState<string | null>(null);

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
              exercise_name: r.exercise_name,
              weight: r.weight ?? 0,
              reps: r.reps ?? 0,
              sets: r.sets ?? 0,
            }))
          : [{ exercise_name: "", weight: 0, reps: 0, sets: 0 }]
      );

      const { data: q } = await supabase
        .from("session_quality")
        .select("*")
        .eq("session_id", session.id)
        .maybeSingle();

      if (q) {
        const sq = q as SessionQuality;
        setCoreScore(sq.core_score);
        setLeftScore(sq.left_score);
        setRightScore(sq.right_score);
        setBalanceNote(sq.balance_note ?? "");
        setExistingQualityId(sq.id);
        setShowQuality(true); // 이미 입력된 평가가 있으면 펼쳐서 보여줌
      }

      const { data: m } = await supabase
        .from("members")
        .select("program_track")
        .eq("id", memberId)
        .maybeSingle();
      if (m) setProgramTrack((m as { program_track: Member["program_track"] }).program_track);

      // 직전 회차 참고 — 종목/중량/세트 흐름 확인용(조회 전용)
      const { data: completedSessions } = await supabase
        .from("sessions")
        .select("*")
        .eq("member_id", memberId)
        .eq("status", "completed")
        .order("date", { ascending: false })
        .limit(5);
      const prev = (completedSessions as Session[] | null)?.find((s) => s.id !== session.id) ?? null;
      if (prev) {
        const { data: prevRecs } = await supabase
          .from("exercise_records")
          .select("*")
          .eq("session_id", prev.id)
          .order("created_at", { ascending: true });
        setPrevSession({
          date: prev.date,
          title: prev.title,
          records: (prevRecs ?? []).map((r: ExerciseRecord) => ({
            exercise_name: r.exercise_name, weight: r.weight, reps: r.reps, sets: r.sets,
          })),
        });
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

  /* 직전 회차 기록 불러오기 — 종목/중량/세트를 그대로 복사해 빠르게 이어 기록 */
  const loadPrevSession = () => {
    if (!prevSession || prevSession.records.length === 0) return;
    setRows(
      prevSession.records.map((r) => ({
        exercise_name: r.exercise_name,
        weight: r.weight ?? 0,
        reps: r.reps ?? 0,
        sets: r.sets ?? 0,
      }))
    );
  };

  const save = async () => {
    setSaving(true);

    // 세션 기본 정보
    await supabase.from("sessions").update({
      title: title.trim() || null,
      trainer_note: trainerNote.trim() || null,
      feedback: feedback.trim() || null,
      private_note: privateNote.trim() || null,
      care_note: careNote.trim() || null,
      video_url: videoUrl.trim() || null,
    }).eq("id", session.id);

    // 운동 기록
    await supabase.from("exercise_records").delete().eq("session_id", session.id);
    const validRows = rows.filter((r) => r.exercise_name.trim());
    if (validRows.length > 0) {
      await supabase.from("exercise_records").insert(
        validRows.map((r) => ({
          session_id: session.id,
          exercise_name: r.exercise_name.trim(),
          weight: r.weight || null,
          reps: r.reps || null,
          sets: r.sets || null,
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

    // 코어/밸런스 품질 점수
    if (coreScore !== null || leftScore !== null || rightScore !== null) {
      const qualityData = {
        session_id: session.id,
        core_score: coreScore,
        left_score: leftScore,
        right_score: rightScore,
        balance_note: balanceNote.trim() || null,
      };
      if (existingQualityId) {
        await supabase.from("session_quality").update(qualityData).eq("id", existingQualityId);
      } else {
        await supabase.from("session_quality").insert(qualityData);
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

        {/* 헤더 */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-2 min-w-0">
            <p className="text-xs text-volt font-cond font-bold tracking-wider leading-none uppercase">실시간 운동 기록</p>
            <h3 className="font-display text-2xl text-ink-0 tracking-wider leading-none truncate">
              {memberName} · {session.date}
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
            {/* 세션 제목 */}
            <Field label="세션 제목">
              <Input placeholder="예: 가슴 운동의 날" value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>

            {/* 직전 회차 참고 — 종목/중량/세트 흐름 확인 + 한 번에 불러와서 이어 기록 */}
            {prevSession && prevSession.records.length > 0 && (
              <div className="rounded-xl p-3.5 flex flex-col gap-2" style={{ background: "rgba(255,255,255,0.03)" }}>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-[9px] font-cond font-bold text-ink-3 uppercase tracking-wider leading-none">
                    직전 회차 참고 · {prevSession.date}{prevSession.title ? ` · ${prevSession.title}` : ""}
                  </p>
                  <button
                    type="button"
                    onClick={loadPrevSession}
                    className="tap-haptic flex items-center gap-1 text-[10px] font-cond font-bold text-volt bg-volt-glow px-2.5 py-1 rounded-full leading-none shrink-0"
                  >
                    <History size={11} /> 불러오기
                  </button>
                </div>
                <div className="flex flex-col gap-1">
                  {prevSession.records.map((r, i) => (
                    <div key={i} className="flex items-center justify-between gap-3 text-xs font-cond">
                      <span className="text-ink-1">{r.exercise_name}</span>
                      <span className="text-ink-3 tabular-nums shrink-0">
                        {r.weight ? `${r.weight}kg × ` : ""}{r.reps ?? 0}회 × {r.sets ?? 0}세트
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 트레이너 메모 */}
            <Field
              label="트레이너 계획 / 메모"
              color="var(--info)"
              hint="회원 MISSION 탭 '트레이너 메모'에 표시됩니다"
            >
              <Textarea
                placeholder="예: 스쿼트 3x8 @80kg, 데드리프트 3x5 @100kg"
                value={trainerNote}
                onChange={(e) => setTrainerNote(e.target.value)}
              />
            </Field>

            {/* 운동 기록 */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <FieldLabel label="운동 기록" />
                <button
                  onClick={() => setRows((p) => [...p, { exercise_name: "", weight: 0, reps: 0, sets: 0 }])}
                  className="flex items-center gap-1 text-xs font-cond font-bold text-volt bg-volt-glow px-3 py-1.5 rounded-full leading-none"
                >
                  <Plus size={12} strokeWidth={3} /> 추가
                </button>
              </div>
              <div className="flex flex-col gap-2">
                {rows.map((r, i) => (
                  <div key={i} className="grid items-center gap-1.5" style={{ gridTemplateColumns: "minmax(0,2fr) 1fr 1fr 1fr auto" }}>
                    <input
                      type="text"
                      list={`ex-${i}`}
                      value={r.exercise_name}
                      onChange={(e) => {
                        const n = [...rows]; n[i] = { ...n[i], exercise_name: e.target.value }; setRows(n);
                      }}
                      placeholder="종목명"
                      className="pt-input"
                      style={{ minHeight: 44, padding: "8px 12px", fontSize: 13 }}
                    />
                    <datalist id={`ex-${i}`}>
                      {ALL_EXERCISES.map((e) => <option key={e} value={e} />)}
                    </datalist>
                    {(["weight", "reps", "sets"] as const).map((key) => (
                      <input
                        key={key}
                        type="number"
                        value={r[key] || ""}
                        onChange={(e) => {
                          const n = [...rows]; n[i] = { ...n[i], [key]: Number(e.target.value) }; setRows(n);
                        }}
                        placeholder={key === "weight" ? "kg" : key === "reps" ? "회" : "세트"}
                        className="pt-input"
                        style={{ minHeight: 44, padding: 8, fontSize: 13, textAlign: "center" }}
                      />
                    ))}
                    <button
                      onClick={() => setRows((p) => p.filter((_, idx) => idx !== i))}
                      className="w-9 h-9 flex items-center justify-center text-ink-3 hover:text-danger"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* 근육 케어(이완/케어) 내역 — 트레이너 전용, 운동일지에서 한눈에 파악 */}
            <Field
              label="근육 케어 / 이완 내역"
              color="var(--ink-2)"
              hint="회원에게 보이지 않습니다 — 풀어준 근육·부위를 간단히 기록"
            >
              <Textarea
                placeholder="예: 좌측 승모근 이완, 고관절 가동성 케어"
                value={careNote}
                onChange={(e) => setCareNote(e.target.value)}
              />
            </Field>

            {/* ─── 초기 평가/테스트(코어·밸런스) — 기본 접힘, 필요할 때만 펼침 ─── */}
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={() => setShowQuality((v) => !v)}
                className="tap-haptic flex items-center justify-between gap-3 w-full text-left rounded-2xl px-4 py-3"
                style={{ background: "rgba(211,255,82,0.05)", border: "1px solid var(--volt-glow-2)" }}
              >
                <div className="flex items-center gap-2">
                  <Shield size={14} className="text-volt" />
                  <span className="text-[10px] font-cond font-bold text-volt tracking-wide-2 uppercase leading-none">
                    초기 평가 / 테스트 (코어·밸런스)
                  </span>
                  {(coreScore !== null || leftScore !== null || rightScore !== null) && (
                    <span className="text-[9px] font-cond font-bold text-ink-3 tabular-nums leading-none">
                      입력됨
                    </span>
                  )}
                </div>
                {showQuality ? <ChevronUp size={14} className="text-ink-3 shrink-0" /> : <ChevronDown size={14} className="text-ink-3 shrink-0" />}
              </button>
            </div>

            {showQuality && (
            <div
              className="rounded-2xl p-5 flex flex-col gap-4 anim-fade-slide"
              style={{ background: "rgba(211,255,82,0.05)", border: "1px solid var(--volt-glow-2)" }}
            >
              {/* 코어 점수 */}
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs font-cond text-ink-2 leading-none">
                    코어 안정성 (자세 유지 점수)
                  </p>
                  <p className="font-display text-volt leading-none" style={{ fontSize: 18 }}>
                    {coreScore ?? "—"} / 10
                  </p>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  step={1}
                  value={coreScore ?? 5}
                  onChange={(e) => setCoreScore(Number(e.target.value))}
                  className="w-full"
                  style={{ accentColor: "var(--volt)", height: 6 }}
                />
                <div className="flex justify-between text-[9px] font-cond text-ink-4 leading-none">
                  <span>1 (무너짐)</span>
                  <span>5 (보통)</span>
                  <span>10 (완벽)</span>
                </div>
              </div>

              {/* 좌우 밸런스 */}
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center gap-2">
                  <Scale size={12} className="text-info" />
                  <p className="text-xs font-cond text-ink-2 leading-none">좌/우 밸런스 점수</p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <p className="text-[9px] font-cond text-ink-3 leading-none">좌측</p>
                    <div className="flex items-center gap-2">
                      <input
                        type="range" min={1} max={10} step={1}
                        value={leftScore ?? 5}
                        onChange={(e) => setLeftScore(Number(e.target.value))}
                        className="flex-1"
                        style={{ accentColor: "#5BA8FF", height: 6 }}
                      />
                      <span className="font-display text-info leading-none w-6 text-center" style={{ fontSize: 16 }}>
                        {leftScore ?? "—"}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <p className="text-[9px] font-cond text-ink-3 leading-none">우측</p>
                    <div className="flex items-center gap-2">
                      <input
                        type="range" min={1} max={10} step={1}
                        value={rightScore ?? 5}
                        onChange={(e) => setRightScore(Number(e.target.value))}
                        className="flex-1"
                        style={{ accentColor: "#5BA8FF", height: 6 }}
                      />
                      <span className="font-display text-info leading-none w-6 text-center" style={{ fontSize: 16 }}>
                        {rightScore ?? "—"}
                      </span>
                    </div>
                  </div>
                </div>
                {leftScore !== null && rightScore !== null && leftScore !== rightScore && (
                  <p className="text-[10px] font-cond text-warn leading-relaxed">
                    ⚠ 좌우 편차 {Math.abs(leftScore - rightScore)}점 —
                    {leftScore > rightScore ? " 우측 " : " 좌측 "} 보강 필요
                  </p>
                )}
              </div>

              {/* 밸런스 코멘트 */}
              <div className="flex flex-col gap-2">
                <p className="text-[10px] font-cond text-ink-2 leading-none">코멘트 (이유/특이사항)</p>
                <Textarea
                  placeholder="예: 스쿼트 시 좌측 무릎 외반 주의. 고중량 시 코어 브레이싱 강조 필요."
                  value={balanceNote}
                  onChange={(e) => setBalanceNote(e.target.value)}
                  style={{ minHeight: 72 }}
                />
              </div>
            </div>
            )}

            {/* 피드백 — 회원 공개 */}
            <Field
              label="세션 피드백 (회원 공개)"
              color="var(--volt)"
              hint="회원 WORKOUT 탭 운동 히스토리 카드에 표시됩니다"
            >
              <Textarea
                placeholder="이번 세션에 대한 피드백..."
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
              />
            </Field>

            {/* 비공개 특이사항 — 트레이너 전용, 회원에게 절대 노출되지 않음 */}
            <Field
              label="비공개 특이사항 (트레이너 전용)"
              color="var(--ink-2)"
              hint="회원에게 보이지 않습니다 — 평가·약화/긴장·케어 메모"
            >
              <Textarea
                placeholder="예: 우측 어깨 외회전 약화, 고중량 시 보조 필요"
                value={privateNote}
                onChange={(e) => setPrivateNote(e.target.value)}
              />
            </Field>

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
                  <Textarea
                    placeholder="예정 종목을 쉼표로 구분해 입력 (예: 스쿼트, 레그프레스, 런지)"
                    value={nextExercisesText}
                    onChange={(e) => setNextExercisesText(e.target.value)}
                    style={{ minHeight: 64 }}
                  />
                  <p className="text-[10px] font-cond text-ink-4 leading-none">
                    저장하면 회원 앱 "다음 수업" 카드에 바로 반영됩니다
                  </p>
                </div>
              )}
            </div>

            {/* 영상 URL */}
            <Field label="영상 URL (선택)">
              <Input type="url" placeholder="https://..." value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} />
            </Field>

            {/* 이번 주 숙제 배정 — 수업 마무리와 함께 선택적으로 열어 배정 */}
            <button
              type="button"
              onClick={() => setShowAssignHomework(true)}
              className="tap-haptic flex items-center justify-center gap-2 rounded-xl py-3 font-cond font-bold text-xs text-ink-2"
              style={{ background: "var(--pt-2)", border: "1px solid var(--pt-5)" }}
            >
              <ClipboardList size={13} />
              이번 주 숙제 배정
            </button>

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

      {showAssignHomework && (
        <AssignHomeworkSheet
          memberId={memberId}
          programTrack={programTrack}
          onClose={() => setShowAssignHomework(false)}
          onAssigned={onSaved}
        />
      )}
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
