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
import { formatKoreanDateWithWeekday, isSessionDateTimeInFuture } from "@/lib/memberSession";
import { useTactilePress } from "@/lib/tactileFeedback";
import { Avatar } from "@/components/ui/avatar";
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

  const remaining = member.total_sessions - member.used_sessions;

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

  const scheduleDetailItem: ScheduleSessionItem = {
    id: session.id,
    dateLabel: formatKoreanDateWithWeekday(session.date),
    isoDate: session.date,
    focusPart: session.title || "PT 수업",
    sessionNumber: session.session_number ?? 0,
    status: session.status === "completed" ? "completed" : "planned",
    hasJournal: recordCount > 0,
    exercises: exerciseNames,
  };

  /* 완료 상태로의 전환/이탈에 맞춰 잔여 세션을 자동으로 차감·복구 */
  const updateStatus = async (newStatus: "completed" | "cancelled" | "scheduled") => {
    if (busy) return;
    if (newStatus === "cancelled") {
      const msg =
        session.status === "completed"
          ? "결석 처리하시겠습니까? 이미 차감된 세션 1회가 복구됩니다."
          : "이 수업을 결석 처리하시겠습니까?";
      if (!confirm(msg)) return;
    }
    const wasCompleted = session.status === "completed";
    setBusy(newStatus);

    await supabase
      .from("sessions")
      .update({ status: newStatus })
      .eq("id", session.id);

    if (!wasCompleted && newStatus === "completed") {
      await supabase
        .from("members")
        .update({
          used_sessions: Math.min(
            member.total_sessions,
            member.used_sessions + 1
          ),
        })
        .eq("id", member.id);
    } else if (wasCompleted && newStatus !== "completed") {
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

  /* 출석 완료 ↔ 되돌리기 — 누를 때마다 잔여 세션이 자동으로 차감/복구됨 */
  const toggleAttendance = () => {
    updateStatus(session.status === "completed" ? "scheduled" : "completed");
  };

  const reschedule = async () => {
    setBusy("reschedule");
    // 이미 완료 처리된 수업을 미래 시점으로 옮기면, 아직 수행 전인 상태로 되돌리고
    // 차감됐던 세션도 함께 복구한다 — 안 그러면 운동일지/회원 탭에서는 "예정"으로
    // 올바르게 재계산되는데 잔여 횟수만 계속 차감된 채로 어긋나 있게 됨
    const movesToFuture = session.status === "completed" && isSessionDateTimeInFuture(newDate, newTime);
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
    await supabase.from("sessions").delete().eq("id", session.id);
    setBusy(null);
    onUpdate();
  };

  return (
    <div className="rounded-2xl border border-white/[0.06] flex flex-col" style={{ background: "#141414" }}>
      {/* 잔여 횟수 — 아바타 이니셜과 겹쳐 보이지 않도록 과하지 않은 크기로, 라벨을 먼저 둬서 숫자 단독으로 떠 보이지 않게 함 */}
      <div className="px-5 pt-4 pb-3 flex flex-col gap-1">
        <div className="flex items-baseline gap-1.5">
          <span className="text-[10px] font-cond text-ink-4 tracking-wider uppercase leading-none">잔여</span>
          <span className="font-cond font-extrabold tabular-nums text-ink-0 leading-none" style={{ fontSize: 22 }}>
            {remaining}
          </span>
          <span className="font-cond text-ink-3 text-xs leading-none">
            회 / 전체 {member.total_sessions}회
          </span>
        </div>
        {remaining <= 2 && (
          <p className="text-[11px] font-cond text-ink-4 leading-snug">
            잔여 세션이 얼마 남지 않았어요 — 재등록을 안내해보세요
          </p>
        )}
      </div>

      {/* Header — 이름/아바타를 누르면 회원 상세 화면으로 이동 */}
      <div className="px-5 py-4 flex items-center gap-4" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
        <button
          onClick={() => router.push(`/trainer/member/${member.id}`)}
          className="tap-haptic flex-1 min-w-0 flex items-center gap-4 text-left"
        >
          <Avatar name={member.name} size={48} />
          <div className="flex-1 min-w-0 flex flex-col gap-1.5">
            <p className="font-cond font-bold text-ink-0 text-base leading-none">
              {member.name}
            </p>
            <p className="text-ink-2 text-xs font-cond flex items-center gap-1.5 leading-none whitespace-nowrap">
              {session.time && (
                <>
                  <Clock size={12} className="shrink-0" />
                  <span className="tabular-nums">{session.time}</span>
                  <span className="text-ink-3">·</span>
                </>
              )}
              <span>{session.session_number ?? "?"}회차</span>
            </p>
          </div>
        </button>
        {session.status === "completed" && (
          <span
            className="px-3 py-1.5 rounded-full text-[10px] font-cond font-bold tracking-wider leading-none shrink-0"
            style={{
              background: "var(--volt-glow)",
              color: "var(--volt)",
            }}
          >
            완료
          </span>
        )}
        {session.status === "cancelled" && (
          <span className="px-3 py-1.5 rounded-full bg-pt-2 text-ink-2 text-[10px] font-cond font-bold tracking-wider leading-none shrink-0">
            결석
          </span>
        )}

        {/* 결석처리 · 일정 변경 · 삭제 — 실수 탭 방지를 위해 보조 메뉴로 가라앉힘 */}
        <div className="relative shrink-0">
          <button
            onClick={() => setShowMenu((v) => !v)}
            className="w-9 h-9 rounded-full flex items-center justify-center text-ink-3 hover:text-ink-0 hover:bg-pt-3 transition-colors"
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
      <div className="px-5 pt-4 pb-5 flex flex-col gap-3" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
        {/* 운동 프로그램 — 예정된 수업 카드의 메인 진입점. 차분한 다크 서페이스 + 얇은 경계,
            볼트는 종목 수(포인트)에만 써서 카드 전체가 꽉 찬 형광 띠로 보이지 않게 함 */}
        <button
          {...liveRecordPress.handlers}
          className="rounded-2xl flex items-center justify-between px-4 font-cond font-bold text-sm text-ink-0"
          style={{
            ...liveRecordPress.tactileStyle,
            background: "var(--pt-2)",
            border: "1px solid rgba(255,255,255,0.08)",
            minHeight: 52,
          }}
        >
          <span>운동 프로그램</span>
          <span className="font-cond text-xs tabular-nums" style={{ color: recordCount > 0 ? "var(--volt)" : "var(--ink-3)" }}>
            {recordCount > 0 ? `${recordCount}종목 · 기록 보기` : "기록 보기"}
          </span>
        </button>

        {session.status === "completed" ? (
          /* 완료 취소 — 되돌리기는 자주 쓰지 않는 보조 동작이라 실시간 기록보다 가벼운 무게로 */
          <button
            onClick={toggleAttendance}
            disabled={busy !== null}
            className="disabled:opacity-40 flex items-center justify-center gap-1.5 py-1.5 text-xs font-cond font-semibold text-ink-3 hover:text-ink-1 transition-colors"
          >
            {busy === "scheduled" ? <Loader2 size={13} className="animate-spin" /> : <Undo2 size={13} />}
            완료 취소
          </button>
        ) : (
          <button
            onClick={toggleAttendance}
            disabled={busy !== null}
            className="disabled:opacity-40 rounded-xl flex items-center justify-center gap-2 font-cond font-bold text-sm transition-colors border border-white/[0.06] bg-pt-2 hover:bg-pt-4 text-ink-1"
            style={{ minHeight: 52 }}
          >
            {busy === "completed" ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
            출석 완료
          </button>
        )}
      </div>

      {showReschedule && (
        <div className="px-5 pb-5 flex flex-col gap-4 anim-fade-slide" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
          <div className="grid grid-cols-2 gap-3 pt-4">
            <Input
              type="date"
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
              className="pt-input-slim"
              style={{ minHeight: 0, height: 44, borderRadius: 12, border: "none", background: "var(--pt-4)", padding: "0 14px", lineHeight: "44px", colorScheme: "dark" }}
            />
            <Input
              type="time"
              value={newTime}
              onChange={(e) => setNewTime(e.target.value)}
              className="pt-input-slim"
              style={{ minHeight: 0, height: 44, borderRadius: 12, border: "none", background: "var(--pt-4)", padding: "0 14px", lineHeight: "44px", colorScheme: "dark" }}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={reschedule}
              disabled={busy !== null}
              className="tap-haptic font-cond font-bold text-sm"
              style={{ minHeight: 48, borderRadius: 12, background: "var(--pt-5)", color: "var(--volt)" }}
            >
              저장
            </button>
            <button
              onClick={() => setShowReschedule(false)}
              className="btn-ghost"
              style={{ minHeight: 48 }}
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
