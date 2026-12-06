"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { Member, Session, ExerciseRecord } from "@/lib/types";
import { getTodayISO } from "@/lib/utils";
import { buildSessionNumberMap } from "@/lib/sessionStatus";
import { isScheduledSessionForMember, isActuallyCompletedSession } from "@/lib/memberSession";
import { JournalMemberSelector, type JournalMemberOption } from "@/components/trainer/JournalMemberSelector";
import { TrainerWorkoutJournalHub } from "@/components/trainer/TrainerWorkoutJournalHub";
import { NextWeekProgramPlanner } from "@/components/trainer/NextWeekProgramPlanner";
import { LiveRecordModal, type LiveRecordModalMode } from "@/components/trainer/LiveRecordModal";

interface Props {
  members: Member[];
  sessions: Session[]; // 전체 회원의 세션 (전역 상태)
  selectedMemberId: string | null;
  onSelectMember: (memberId: string) => void;
  focusSessionId: string | null;
  onFocusConsumed: () => void;
  onUpdate: () => void; // 전역 loadData — 세션/회원 변경 시 호출하면 통계 탭까지 즉시 반영됨
}

export function TrainerJournalSection({
  members, sessions, selectedMemberId, onSelectMember, focusSessionId, onFocusConsumed, onUpdate,
}: Props) {
  const [recordsBySession, setRecordsBySession] = useState<Record<string, ExerciseRecord[]>>({});
  const [loadingRecords, setLoadingRecords] = useState(false);
  // null = 모달 닫힘. "저장"을 누르기 전까지는 draft 모드에서 DB에 아무 것도 생성되지 않는다
  const [modalMode, setModalMode] = useState<LiveRecordModalMode | null>(null);

  const today = getTodayISO();
  const selectedMember = members.find((m) => m.id === selectedMemberId) ?? null;
  const memberSessions = selectedMemberId ? sessions.filter((s) => s.member_id === selectedMemberId) : [];
  const completedSessions = memberSessions.filter((s) => s.status === "completed");
  // 다음 주 프로그램 플래너용 — 예정된(아직 안 지난) 회차를 날짜순으로 최대 5개까지.
  // lib/memberSession의 isScheduledSessionForMember를 써서 회원 HOME/캘린더와 동일한 기준 공유
  const upcomingSessions = [...memberSessions]
    .filter((s) => isScheduledSessionForMember(s, today) && s.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 5);
  // 완료/예정 전체에 걸쳐 회차 번호를 한 번만 계산해 Hub·Planner가 같은 기준을 공유(?회차 보완 포함)
  const sessionNumberMap = buildSessionNumberMap(memberSessions);
  const maxSessionNumber = Math.max(0, ...Object.values(sessionNumberMap));

  const memberOptions: JournalMemberOption[] = members.map((m) => ({
    id: m.id, name: m.name, isActive: m.total_sessions - m.used_sessions > 0,
  }));

  useEffect(() => {
    if (!selectedMemberId) { setRecordsBySession({}); return; }
    const ids = memberSessions.map((s) => s.id);
    if (ids.length === 0) { setRecordsBySession({}); return; }
    (async () => {
      setLoadingRecords(true);
      const { data: recs } = await supabase
        .from("exercise_records").select("*").in("session_id", ids).order("created_at", { ascending: true });
      const grouped: Record<string, ExerciseRecord[]> = {};
      (recs as ExerciseRecord[] | null ?? []).forEach((r) => { (grouped[r.session_id] ??= []).push(r); });
      setRecordsBySession(grouped);
      setLoadingRecords(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMemberId, sessions]);

  useEffect(() => {
    if (!focusSessionId) return;
    const target = sessions.find((s) => s.id === focusSessionId);
    if (target) { setModalMode({ type: "edit", session: target }); onFocusConsumed(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusSessionId, sessions]);

  // "+ 새 운동일지" — 아직 아무 것도 생성하지 않고 draft 모드로 모달만 연다.
  // copyFromSessionId가 있으면 "직전 회차 불러오기"(종목·중량·횟수·세트·점수까지 복사)
  const openDraft = (copyFromSessionId?: string) => {
    if (!selectedMember) return;
    setModalMode({ type: "draft", copyFromSessionId: copyFromSessionId ?? null, nextSessionNumber: maxSessionNumber + 1 });
  };

  const importFromLatest = () => {
    // raw status가 아니라 날짜+실제 기록 기준으로 "진짜" 완료된 회차 중 최신을 찾음
    const reallyCompleted = memberSessions.filter((s) =>
      isActuallyCompletedSession(s, (recordsBySession[s.id] ?? []).length > 0, today)
    );
    const latest = [...reallyCompleted].sort((a, b) =>
      a.date === b.date ? (b.session_number ?? 0) - (a.session_number ?? 0) : b.date.localeCompare(a.date)
    )[0];
    if (!latest) return;
    openDraft(latest.id);
  };

  // 운동일지 카드 삭제 — 연결된 exercise_records까지 함께 지우고, 완료 회차였다면
  // 차감된 세션 1회를 복구한 뒤 전역 데이터를 갱신해 목록/캘린더/잔여 횟수에 바로 반영
  const deleteSession = async (session: Session) => {
    const { error: deleteRecordsError } = await supabase
      .from("exercise_records")
      .delete()
      .eq("session_id", session.id);
    if (deleteRecordsError) {
      console.error("[TrainerJournalSection] exercise_records delete failed:", deleteRecordsError);
    }

    const { error: deleteSessionError } = await supabase.from("sessions").delete().eq("id", session.id);
    if (deleteSessionError) {
      console.error("[TrainerJournalSection] session delete failed:", deleteSessionError);
      alert(`삭제에 실패했습니다.\n${deleteSessionError.message}`);
      return;
    }

    if (session.status === "completed" && selectedMember && selectedMember.used_sessions > 0) {
      const { error: usedSessionsError } = await supabase
        .from("members")
        .update({ used_sessions: selectedMember.used_sessions - 1 })
        .eq("id", selectedMember.id);
      if (usedSessionsError) {
        console.error("[TrainerJournalSection] members.used_sessions revert failed:", usedSessionsError);
      }
    }

    onUpdate();
  };

  return (
    <div className="px-6 flex flex-col gap-6">
      <JournalMemberSelector members={memberOptions} selectedMemberId={selectedMemberId} onSelectMember={onSelectMember} />

      {!selectedMember ? (
        <p className="text-ink-3 font-cond text-sm text-center py-10">회원을 선택하면 운동일지를 볼 수 있어요</p>
      ) : loadingRecords ? (
        <div className="py-12 text-center"><Loader2 className="animate-spin text-volt mx-auto" size={24} /></div>
      ) : (
        <>
          <NextWeekProgramPlanner
            key={`plan-${selectedMember.id}`}
            memberId={selectedMember.id}
            upcomingSessions={upcomingSessions}
            recordsBySession={recordsBySession}
            sessionNumberMap={sessionNumberMap}
            maxSessionNumber={maxSessionNumber}
            onUpdate={onUpdate}
          />
          <TrainerWorkoutJournalHub
            key={selectedMember.id}
            sessions={memberSessions}
            recordsBySession={recordsBySession}
            sessionNumberMap={sessionNumberMap}
            onCreateNew={() => openDraft()}
            onImportFromLatest={importFromLatest}
            onEditSession={(s) => setModalMode({ type: "edit", session: s })}
            onDeleteSession={deleteSession}
          />
        </>
      )}

      {modalMode && selectedMember && (
        <LiveRecordModal
          mode={modalMode}
          memberId={selectedMember.id}
          memberName={selectedMember.name}
          memberUsedSessions={selectedMember.used_sessions}
          memberTotalSessions={selectedMember.total_sessions}
          onClose={() => setModalMode(null)}
          onSaved={onUpdate}
        />
      )}
    </div>
  );
}
