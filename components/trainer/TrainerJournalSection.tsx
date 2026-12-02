"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { Member, Session, ExerciseRecord, SessionQuality } from "@/lib/types";
import { getTodayISO } from "@/lib/utils";
import { JournalMemberSelector, type JournalMemberOption } from "@/components/trainer/JournalMemberSelector";
import { TrainerWorkoutJournalHub } from "@/components/trainer/TrainerWorkoutJournalHub";
import { LiveRecordModal } from "@/components/trainer/LiveRecordModal";

interface Props {
  members: Member[];
  sessions: Session[]; // 전체 회원의 세션 (전역 상태)
  selectedMemberId: string | null;
  onSelectMember: (memberId: string) => void;
  /* 스케줄 탭에서 "운동 프로그램" 버튼을 눌러 넘어온 경우, 그 세션을 바로 편집 상태로 열어줌 */
  focusSessionId: string | null;
  onFocusConsumed: () => void;
  onUpdate: () => void; // 전역 loadData — 세션/회원 변경 시 호출하면 통계 탭까지 즉시 반영됨
}

/* 관리자 운동일지 전용 탭 — 회원 선택 + 순수 운동일지(숙제·개인 모니터링 제외)만 다룸.
   예정 수업 관리는 스케줄 탭/회원 상세 페이지가 전담하고, 여기서는 "완료된 기록"만 다룬다 */
export function TrainerJournalSection({
  members,
  sessions,
  selectedMemberId,
  onSelectMember,
  focusSessionId,
  onFocusConsumed,
  onUpdate,
}: Props) {
  const [recordsBySession, setRecordsBySession] = useState<Record<string, ExerciseRecord[]>>({});
  const [qualities, setQualities] = useState<SessionQuality[]>([]);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [editingSession, setEditingSession] = useState<Session | null>(null);

  const selectedMember = members.find((m) => m.id === selectedMemberId) ?? null;
  const memberSessions = selectedMemberId ? sessions.filter((s) => s.member_id === selectedMemberId) : [];
  const completedSessions = memberSessions.filter((s) => s.status === "completed");
  const nextUpcoming = [...memberSessions]
    .filter((s) => s.status === "scheduled" && s.date >= getTodayISO())
    .sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;

  const memberOptions: JournalMemberOption[] = members.map((m) => ({
    id: m.id,
    name: m.name,
    isActive: m.total_sessions - m.used_sessions > 0,
  }));

  // 회원을 바꾸거나 세션 목록이 갱신될 때마다 해당 회원의 운동 기록·초기 평가를 다시 불러옴
  useEffect(() => {
    if (!selectedMemberId) {
      setRecordsBySession({});
      setQualities([]);
      return;
    }
    const ids = memberSessions.map((s) => s.id);
    if (ids.length === 0) {
      setRecordsBySession({});
      setQualities([]);
      return;
    }
    (async () => {
      setLoadingRecords(true);
      const { data: recs } = await supabase
        .from("exercise_records").select("*").in("session_id", ids).order("created_at", { ascending: true });
      const grouped: Record<string, ExerciseRecord[]> = {};
      (recs as ExerciseRecord[] | null ?? []).forEach((r) => {
        (grouped[r.session_id] ??= []).push(r);
      });
      setRecordsBySession(grouped);

      const { data: q } = await supabase.from("session_quality").select("*").in("session_id", ids);
      setQualities((q ?? []) as SessionQuality[]);
      setLoadingRecords(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMemberId, sessions]);

  // 스케줄 탭에서 특정 세션을 지정해 넘어온 경우 바로 편집 모달을 띄움
  useEffect(() => {
    if (!focusSessionId) return;
    const target = sessions.find((s) => s.id === focusSessionId);
    if (target) {
      setEditingSession(target);
      onFocusConsumed();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusSessionId, sessions]);

  /* 새 운동일지 — 오늘 날짜로 완료 회차를 바로 생성(출석 완료와 동일하게 잔여 세션 자동 차감) */
  const createCompletedSession = async (copyFromSessionId?: string) => {
    if (!selectedMember) return;
    const nextNum = memberSessions.reduce((max, s) => Math.max(max, s.session_number ?? 0), 0) + 1;
    const copiedFrom = copyFromSessionId ? sessions.find((s) => s.id === copyFromSessionId) : null;

    const { data: newSession } = await supabase.from("sessions").insert({
      member_id: selectedMember.id,
      date: getTodayISO(),
      status: "completed",
      session_number: nextNum,
      title: copiedFrom?.title ?? null,
    }).select().single();
    if (!newSession) return;

    if (selectedMember.used_sessions < selectedMember.total_sessions) {
      await supabase.from("members").update({ used_sessions: selectedMember.used_sessions + 1 }).eq("id", selectedMember.id);
    }

    if (copyFromSessionId) {
      const sourceRecords = recordsBySession[copyFromSessionId] ?? [];
      const validRecords = sourceRecords.filter((r) => r.exercise_name.trim());
      if (validRecords.length > 0) {
        await supabase.from("exercise_records").insert(
          validRecords.map((r) => ({
            session_id: newSession.id,
            exercise_name: r.exercise_name,
            weight: r.weight,
            reps: r.reps,
            sets: r.sets,
          }))
        );
      }
    }

    onUpdate();
    setEditingSession(newSession as Session);
  };

  const importFromLatest = () => {
    const latest = [...completedSessions].sort((a, b) =>
      a.date === b.date ? (b.session_number ?? 0) - (a.session_number ?? 0) : b.date.localeCompare(a.date)
    )[0];
    if (!latest) return;
    createCompletedSession(latest.id);
  };

  /* 다음 수업 예정 프로그램 지정 — 가장 가까운 예정 회차의 제목에 반영 */
  const saveNextPlan = async (plan: string) => {
    if (!nextUpcoming) {
      alert("예정된 다음 수업이 없어 지정할 수 없습니다");
      return;
    }
    await supabase.from("sessions").update({ title: plan.trim() || null }).eq("id", nextUpcoming.id);
    onUpdate();
  };

  return (
    <div className="px-6 flex flex-col gap-6">
      <JournalMemberSelector members={memberOptions} selectedMemberId={selectedMemberId} onSelectMember={onSelectMember} />

      {!selectedMember ? (
        <p className="text-ink-3 font-cond text-sm text-center py-10">회원을 선택하면 운동일지를 볼 수 있어요</p>
      ) : loadingRecords ? (
        <div className="py-12 text-center">
          <Loader2 className="animate-spin text-volt mx-auto" size={24} />
        </div>
      ) : (
        <TrainerWorkoutJournalHub
          sessions={completedSessions}
          recordsBySession={recordsBySession}
          qualities={qualities}
          nextPlanValue={nextUpcoming?.title ?? ""}
          onCreateNew={() => createCompletedSession()}
          onImportFromLatest={importFromLatest}
          onEditSession={(s) => setEditingSession(s)}
          onSaveNextPlan={saveNextPlan}
        />
      )}

      {editingSession && selectedMember && (
        <LiveRecordModal
          session={editingSession}
          memberId={selectedMember.id}
          memberName={selectedMember.name}
          onClose={() => setEditingSession(null)}
          onSaved={onUpdate}
        />
      )}
    </div>
  );
}
