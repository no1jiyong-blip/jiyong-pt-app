"use client";

import { useMemo } from "react";
import { X } from "lucide-react";

export type SessionStatus = "planned" | "completed";

export interface ScheduleSessionItem {
  id: string;
  dateLabel: string; // 예: "12월 7일 (월)"
  isoDate?: string; // 예: "2026-12-07" (선택: 미래 날짜면 강제로 예정 처리 가능)
  focusPart: string; // 예: "코어"
  sessionNumber: number; // 예: 15
  status?: SessionStatus;
  hasJournal?: boolean; // 실제 운동일지 저장 여부
  exercises: string[];
}

interface ScheduleDetailModalProps {
  session: ScheduleSessionItem | null;
  onClose: () => void;
  /** 운동일지 작성 또는 수정 화면/모달로 이동할 때 호출 */
  onOpenJournal: (params: {
    session: ScheduleSessionItem;
    mode: "create" | "edit";
  }) => void;
}

/**
 * 실제 수행/일지 기록 여부를 기준으로 정확한 상태를 계산한다.
 * - 일지가 저장되었고 status가 completed인 경우에만 '완료'로 취급
 * - 그 외(예정 일정, 미작성 일지, 미래 날짜)는 '예정'으로 처리
 */
function resolveSessionStatus(session: ScheduleSessionItem): SessionStatus {
  if (session.isoDate) {
    const todayIso = new Date().toISOString().slice(0, 10);
    if (session.isoDate > todayIso) {
      return "planned";
    }
  }

  if (session.status === "completed" && session.hasJournal !== false) {
    return "completed";
  }

  return "planned";
}

/* 일정 탭 시 날짜·포커스 부위·예정/수행 종목을 화면 중앙 모달로 보여주고, 운동일지
   작성/수정으로 바로 이어주는 상세 모달. SmartCalendar DayModal과 동일한 중앙 배치
   (fixed inset-0 flex items-center justify-center p-4 + glass-modal)를 그대로 따른다 */
export function ScheduleDetailModal({ session, onClose, onOpenJournal }: ScheduleDetailModalProps) {
  // session이 null ↔ 값이 있는 상태를 오가도 Hook 호출 순서가 항상 동일하게 유지되도록
  // useMemo를 먼저 실행하고, null일 때의 렌더 중단은 그 다음에 처리한다
  const resolvedStatus = useMemo(() => (session ? resolveSessionStatus(session) : "planned"), [session]);
  if (!session) return null;

  const isCompleted = resolvedStatus === "completed";

  const handleJournalAction = () => {
    onOpenJournal({ session, mode: isCompleted ? "edit" : "create" });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)" }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="schedule-modal-title"
    >
      {/* 바깥 테두리를 volt 톤 대신 무채색으로 — glass-modal 클래스(공용)는 그대로 두고 이 시트만 인라인으로 덮어씀 */}
      <div
        className="glass-modal max-w-md w-full p-6 flex flex-col gap-6 anim-fade-slide"
        style={{ border: "1px solid rgba(255,255,255,0.1)" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 닫기 버튼 — 위계상 가장 눈에 덜 띄는 위치로 오른쪽 상단에만 */}
        <div className="flex items-start justify-between">
          {/* 메인 타이틀 + 상태 뱃지가 먼저, 날짜는 그 아래 보조 메타로 — 토스식 정보 위계 */}
          <div className="flex flex-col gap-1.5 min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2
                id="schedule-modal-title"
                className="font-display text-2xl text-ink-0 tracking-wider leading-none tabular-nums"
              >
                {session.focusPart} · Session {session.sessionNumber}
              </h2>
              {isCompleted ? (
                <span
                  className="inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[11px] font-cond font-bold leading-none"
                  style={{ background: "rgba(211,255,82,0.15)", color: "var(--volt)" }}
                >
                  완료
                </span>
              ) : (
                <span
                  className="inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[11px] font-cond font-bold leading-none"
                  style={{ background: "rgba(68,136,255,0.12)", color: "var(--info)" }}
                >
                  예정
                </span>
              )}
            </div>
            <span className="text-[13px] font-cond font-semibold text-ink-3 tabular-nums leading-none">
              {session.dateLabel}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="일정 상세 닫기"
            className="tap-haptic shrink-0 flex h-8 w-8 items-center justify-center rounded-full text-ink-3 transition-colors hover:bg-white/10 hover:text-ink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 종목 리스트 — 라벨·개수·목록을 하나의 카드로 묶어, 0개일 때도 단일 행 카드로 자연스럽게 보인다 */}
        <div className="rounded-xl bg-pt-2 overflow-hidden divide-y divide-white/[0.06]">
          <div className="flex items-center justify-between px-4 py-2.5">
            <span className="text-[13px] font-cond font-semibold text-ink-2">
              {isCompleted ? "수행 종목" : "예정 종목"}
            </span>
            <span className="text-xs font-cond text-ink-4 tabular-nums leading-none">
              {session.exercises.length}개
            </span>
          </div>

          {session.exercises.map((exercise, index) => (
            <div
              key={`${exercise}-${index}`}
              className="flex items-center gap-3 px-4 py-2.5 text-sm font-cond font-semibold leading-tight text-ink-1"
            >
              <span className="w-4 shrink-0 text-xs font-cond font-bold text-ink-4 tabular-nums">
                {index + 1}
              </span>
              <span className="truncate">{exercise}</span>
            </div>
          ))}
        </div>

        {/* 운동일지 작성 / 수정 연동 CTA — 새로 작성할 때는 에메랄드 그린 그라데이션으로 확정 액션임을 분명히 함 */}
        {isCompleted ? (
          <button
            type="button"
            onClick={handleJournalAction}
            className="tap-haptic w-full rounded-2xl h-[50px] text-sm font-semibold transition-colors active:scale-[0.99]"
            style={{ background: "var(--pt-4)", color: "var(--ink-1)" }}
          >
            운동 일지 수정하기
          </button>
        ) : (
          <button
            type="button"
            onClick={handleJournalAction}
            className="tap-haptic w-full h-[50px] rounded-2xl font-semibold text-sm text-white bg-gradient-to-b from-[#2FD172] to-[#169C53] transition-colors active:scale-[0.99]"
          >
            운동 일지 작성하기
          </button>
        )}
      </div>
    </div>
  );
}
