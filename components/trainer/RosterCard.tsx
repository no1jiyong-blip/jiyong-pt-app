"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  X,
  Clock,
  CalendarDays,
  Trash2,
  Loader2,
  MoreHorizontal,
  Undo2,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { Member, Session } from "@/lib/types";
import { formatKoreanDateWithWeekday, isSessionDateTimeInFuture, isActuallyCompletedSession } from "@/lib/memberSession";
import { isSessionConsumingQuota } from "@/lib/sessionQuota";
import { useTactilePress } from "@/lib/tactileFeedback";
import { Input } from "@/components/ui/input";
import { ScheduleDetailModal, type ScheduleSessionItem } from "@/components/trainer/ScheduleDetailModal";

interface Props {
  member: Member;
  session: Session;
  onUpdate: () => void;
  onOpenLiveRecord: () => void;
}

export function RosterCard({
  member,
  session,
  onUpdate,
  onOpenLiveRecord,
}: Props) {
  const router = useRouter();
  const [showReschedule, setShowReschedule] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [newDate, setNewDate] = useState(session.date);
  const [newTime, setNewTime] = useState(session.time ?? "10:00");
  const [busy, setBusy] = useState<string | null>(null);

  const remaining = Math.max(0, member.total_sessions - member.used_sessions);

  /* 운동 프로그램 버튼에 "n종목 기록됨"을 가볍게 보여주기 위한 카운트 + 상세 모달용 종목명 목록 */
  const [recordCount, setRecordCount] = useState(0);
  const [exerciseNames, setExerciseNames] = useState<string[]>([]);
  const [showScheduleDetail, setShowScheduleDetail] = useState(false);
  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from("exercise_records")
        .select("exercise_name")
        .eq("session_id", session.id);
      const names = (data ?? []).map((r) => r.exercise_name as string);
      setExerciseNames(names);
      setRecordCount(names.length);
    })();
  }, [session.id]);

  // 캘린더/로스터에서 "운동 프로그램"을 탭하면 바로 운동일지로 넘어가지 않고
  // 먼저 ScheduleDetailModal로 날짜·상태·종목을 확인한 뒤, 모달의 CTA에서 운동일지로 이어준다
  const liveRecordPress = useTactilePress({ tier: "cta", pressScale: 0.975, onPress: () => setShowScheduleDetail(true) });

  // raw status만으로 "완료"를 판단하면, 미래 날짜인데 status가 completed로 잘못 찍혀 있던
  // 과거 데이터나 출석 처리를 깜빡한 건이 카드에 잘못 반영된다. 날짜+실제 기록 유무까지
  // 함께 보는 isActuallyCompletedSession으로 판정해 배지·버튼이 항상 실제 상태와 일치하게 함
  const trulyCompleted = isActuallyCompletedSession(session, recordCount > 0);

  const scheduleDetailItem: ScheduleSessionItem = {
    id: session.id,
    dateLabel: formatKoreanDateWithWeekday(session.date),
    isoDate: session.date,
    focusPart: session.title || "PT 수업",
    sessionNumber: session.session_number ?? 0,
    status: trulyCompleted ? "completed" : "planned",
    hasJournal: recordCount > 0,
    exercises: exerciseNames,
  };

  /* 소진(출석 완료 + 결석) 상태로의 전환/이탈에 맞춰 잔여 세션을 자동으로 차감·복구.
     결석도 완료와 동일하게 회차를 소진한 것으로 보되, completed↔cancelled처럼 둘 다
     소진 상태인 전환에서는 중복으로 차감/복구되지 않는다(lib/sessionQuota 공용 기준) */
  const updateStatus = async (newStatus: "completed" | "cancelled" | "scheduled") => {
    if (busy) return;
    if (newStatus === "cancelled") {
      const msg = isSessionConsumingQuota(session)
        ? "결석 처리하시겠습니까?"
        : "결석 처리하시겠습니까? 세션 1회가 차감됩니다.";
      if (!confirm(msg)) return;
    }
    // 완료 취소(completed → scheduled)는 탭 한 번으로 잔여 세션이 바로 복구되는
    // 되돌리기 동작이라 오작동 방지를 위해 한 번 더 확인한다
    if (newStatus === "scheduled" && session.status === "completed") {
      if (!confirm("수업 완료를 취소할까요? 회원의 잔여 세션이 1회 복원됩니다.")) return;
    }
    const wasConsuming = isSessionConsumingQuota(session);
    const willConsume = isSessionConsumingQuota({ ...session, status: newStatus });
    setBusy(newStatus);

    await supabase
      .from("sessions")
      .update({ status: newStatus })
      .eq("id", session.id);

    if (!wasConsuming && willConsume) {
      // total_sessions 한도에서 증가를 멈추면, 한도를 넘겨 진행한 수업이 실제 진행
      // 횟수에서 조용히 빠져 이후 재등록 시 잔여가 실제보다 많아 보이게 된다 —
      // 한도와 무관하게 그대로 누적하고, 잔여 표시 쪽에서만 0 미만을 막는다
      await supabase
        .from("members")
        .update({ used_sessions: member.used_sessions + 1 })
        .eq("id", member.id);
    } else if (wasConsuming && !willConsume) {
      await supabase
        .from("members")
        .update({
          used_sessions: Math.max(0, member.used_sessions - 1),
        })
        .eq("id", member.id);
    }

    setBusy(null);
    onUpdate();
  };

  /* 출석 완료 ↔ 되돌리기 — 누를 때마다 잔여 세션이 자동으로 차감/복구됨.
     버튼 라벨(trulyCompleted)과 실제로 토글되는 다음 상태가 항상 일치하도록
     raw status가 아니라 trulyCompleted 기준으로 다음 상태를 정한다 */
  const toggleAttendance = () => {
    updateStatus(trulyCompleted ? "scheduled" : "completed");
  };

  const reschedule = async () => {
    setBusy("reschedule");
    // 이미 소진(완료 또는 결석) 처리된 수업을 미래 시점으로 옮기면, 아직 수행 전인
    // 상태로 되돌리고 차감됐던 세션도 함께 복구한다 — 안 그러면 운동일지/회원 탭에서는
    // "예정"으로 올바르게 재계산되는데 잔여 횟수만 계속 차감된 채로 어긋나 있게 됨
    const movesToFuture = isSessionConsumingQuota(session) && isSessionDateTimeInFuture(newDate, newTime);
    await supabase
      .from("sessions")
      .update({
        date: newDate,
        time: newTime,
        ...(movesToFuture ? { status: "scheduled" } : {}),
      })
      .eq("id", session.id);
    if (movesToFuture && member.used_sessions > 0) {
      await supabase
        .from("members")
        .update({ used_sessions: member.used_sessions - 1 })
        .eq("id", member.id);
    }
    setBusy(null);
    setShowReschedule(false);
    onUpdate();
  };

  const deleteSession = async () => {
    if (!confirm("이 수업을 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.")) return;
    setBusy("delete");
    // 완료·결석으로 이미 소진 처리된 수업을 삭제하면, 그 회차만큼 차감됐던
    // 잔여 세션도 함께 복구해야 한다 — 안 그러면 새로 등록을 이어가도
    // used_sessions만 실제보다 많은 채로 남아 잔여 횟수가 계속 어긋난다
    const wasConsuming = isSessionConsumingQuota(session);
    await supabase.from("sessions").delete().eq("id", session.id);
    if (wasConsuming) {
      await supabase
        .from("members")
        .update({ used_sessions: Math.max(0, member.used_sessions - 1) })
        .eq("id", member.id);
    }
    setBusy(null);
    onUpdate();
  };

  return (
    <div className="rounded-2xl border border-white/[0.06] flex flex-col" style={{ background: "#141414" }}>
      {/* 최상단 메타 라인 — 시간·회차(좌) + 잔여 횟수(우)를 한 줄에 함께 둬서
          이름 아래에 작은 글씨가 쌓이지 않게 함(토스 스타일 낮은 위계) */}
      <div className="px-4 pt-3 pb-1.5 flex items-center justify-between gap-2">
        <span className="font-cond text-xs text-ink-3 tabular-nums leading-none flex items-center gap-1">
          {session.time && (
            <>
              <Clock size={11} className="shrink-0" />
              {session.time} ·{" "}
            </>
          )}
          {session.session_number ?? "?"}회차
        </span>
        <span className="font-cond text-xs text-ink-3 leading-none">
          잔여 <span className="font-bold tabular-nums text-ink-0">{remaining}</span>회 / 전체 {member.total_sessions}회
        </span>
      </div>

      {/* 이름 — 포인트 바 없이 텍스트만 단독 표기(아바타 없이 컴팩트하게) */}
      <div className="px-4 py-2.5 flex items-center gap-3" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
        <button
          onClick={() => router.push(`/trainer/member/${member.id}`)}
          className="tap-haptic flex-1 min-w-0 text-left"
        >
          <span className="text-[18px] font-bold text-white truncate">{member.name}</span>
        </button>
        {trulyCompleted && (
          <span
            className="px-2.5 py-1 rounded-full text-[10px] font-cond font-bold tracking-wider leading-none shrink-0"
            style={{
              background: "var(--volt-glow)",
              color: "var(--volt)",
            }}
          >
            완료
          </span>
        )}
        {session.status === "cancelled" && (
          <span className="px-2.5 py-1 rounded-full bg-pt-2 text-ink-2 text-[10px] font-cond font-bold tracking-wider leading-none shrink-0">
            결석
          </span>
        )}

        {/* 결석처리 · 일정 변경 · 삭제 — 실수 탭 방지를 위해 보조 메뉴로 가라앉힘 */}
        <div className="relative shrink-0">
          <button
            onClick={() => setShowMenu((v) => !v)}
            className="w-8 h-8 rounded-full flex items-center justify-center text-ink-3 hover:text-ink-0 hover:bg-pt-3 transition-colors"
            aria-label="더보기"
          >
            <MoreHorizontal size={16} />
          </button>
          {showMenu && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setShowMenu(false)} />
              <div
                className="absolute right-0 top-full mt-1.5 z-20 w-40 rounded-xl overflow-hidden anim-fade-slide"
                style={{ background: "#1c1c1c", border: "1px solid var(--pt-5)" }}
              >
                <button
                  onClick={() => { setShowMenu(false); updateStatus("cancelled"); }}
                  disabled={busy !== null || session.status === "cancelled"}
                  className="w-full flex items-center gap-2 px-3.5 py-2.5 text-xs font-cond font-semibold text-ink-2 hover:bg-pt-3 transition-colors disabled:opacity-40"
                >
                  <X size={14} />
                  결석처리
                </button>
                <button
                  onClick={() => { setShowMenu(false); setShowReschedule((v) => !v); }}
                  className="w-full flex items-center gap-2 px-3.5 py-2.5 text-xs font-cond font-semibold text-ink-1 hover:bg-pt-3 transition-colors"
                  style={{ borderTop: "1px solid var(--pt-5)" }}
                >
                  <CalendarDays size={14} />
                  일정 변경
                </button>
                <button
                  onClick={() => { setShowMenu(false); deleteSession(); }}
                  disabled={busy !== null}
                  className="w-full flex items-center gap-2 px-3.5 py-2.5 text-xs font-cond font-semibold text-danger hover:bg-pt-3 transition-colors"
                  style={{ borderTop: "1px solid var(--pt-5)" }}
                >
                  <Trash2 size={14} />
                  삭제
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* 1순위 실시간 운동 기록 → 2순위 출석 완료(토글) */}
      <div className="px-4 pt-3 pb-4 flex flex-col gap-2.5" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
        {/* 운동 프로그램 — 예정된 수업 카드의 메인 진입점. 차분한 다크 서페이스 + 얇은 경계,
            볼트는 종목 수(포인트)에만 써서 카드 전체가 꽉 찬 형광 띠로 보이지 않게 함 */}
        <button
          {...liveRecordPress.handlers}
          className="rounded-xl flex items-center justify-between px-3.5 font-cond font-bold text-sm text-ink-0"
          style={{
            ...liveRecordPress.tactileStyle,
            background: "var(--pt-2)",
            border: "1px solid rgba(255,255,255,0.08)",
            minHeight: 46,
          }}
        >
          <span>운동 프로그램</span>
          <span className="font-cond text-xs tabular-nums" style={{ color: recordCount > 0 ? "var(--volt)" : "var(--ink-3)" }}>
            {recordCount > 0 ? `${recordCount}종목 · 기록 보기` : "작성하기"}
          </span>
        </button>

        {trulyCompleted ? (
          /* 완료 취소 — 되돌리기는 자주 쓰지 않는 보조 동작이라 실시간 기록보다 가벼운 무게로 */
          <button
            onClick={toggleAttendance}
            disabled={busy !== null}
            className="disabled:opacity-40 flex items-center justify-center gap-1.5 py-1 text-xs font-cond font-semibold text-ink-3 hover:text-ink-1 transition-colors"
          >
            {busy === "scheduled" ? <Loader2 size={13} className="animate-spin" /> : <Undo2 size={13} />}
            완료 취소
          </button>
        ) : (
          <button
            onClick={toggleAttendance}
            disabled={busy !== null}
            className="disabled:opacity-40 rounded-xl flex items-center justify-center gap-2 font-cond font-bold text-sm transition-colors border border-white/[0.06] bg-pt-2 hover:bg-pt-4 text-ink-1"
            style={{ minHeight: 46 }}
          >
            {busy === "completed" ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
            출석 완료
          </button>
        )}
      </div>

      {showReschedule && (
        <div className="px-4 pb-4 flex flex-col gap-3 anim-fade-slide" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
          <div className="grid grid-cols-2 gap-2.5 pt-3">
            <Input
              type="date"
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
              className="pt-input-slim w-full"
              style={{ minHeight: 0, height: 40, borderRadius: 10, border: "none", background: "var(--pt-4)", padding: "0 12px", lineHeight: "40px", colorScheme: "dark" }}
            />
            <Input
              type="time"
              value={newTime}
              onChange={(e) => setNewTime(e.target.value)}
              className="pt-input-slim w-full"
              style={{ minHeight: 0, height: 40, borderRadius: 10, border: "none", background: "var(--pt-4)", padding: "0 12px", lineHeight: "40px", colorScheme: "dark" }}
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              onClick={reschedule}
              disabled={busy !== null}
              className="tap-haptic font-cond font-bold text-sm"
              style={{ minHeight: 44, borderRadius: 10, background: "var(--pt-5)", color: "var(--volt)" }}
            >
              저장
            </button>
            <button
              onClick={() => setShowReschedule(false)}
              className="btn-ghost"
              style={{ minHeight: 44 }}
            >
              취소
            </button>
          </div>
        </div>
      )}

      {showScheduleDetail && (
        <ScheduleDetailModal
          session={scheduleDetailItem}
          onClose={() => setShowScheduleDetail(false)}
          onOpenJournal={() => {
            setShowScheduleDetail(false);
            onOpenLiveRecord();
          }}
        />
      )}
    </div>
  );
}
