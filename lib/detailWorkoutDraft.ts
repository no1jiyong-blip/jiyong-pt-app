/* ════════════════════════════════════════════════════════════════
   상세 운동 기록 모달의 "작성 중" 상태를 오늘 날짜 기준으로 localStorage에
   임시 저장·복원한다. 종목을 고르고 세트를 입력하거나 "+ 다른 종목 추가"로
   종목을 쌓는 도중 모달을 닫거나 다른 화면/탭으로 나갔다가 다시 들어와도
   입력 중이던 내용이 날아가지 않게 하기 위함. 최종 저장이 성공했을 때만
   clearDetailDraft()로 비운다.
   ════════════════════════════════════════════════════════════════ */
export interface DetailModalDraft {
  date: string;
  activeExerciseName: string;
  activeSets: Array<{ id: string; weight: number; reps: number }>;
  queuedExercises: Array<{
    id: string;
    name: string;
    sets: Array<{ id: string; weight: number; reps: number }>;
  }>;
  updatedAt: number;
}

const DETAIL_DRAFT_KEY = "resetmove_detail_workout_draft_v1";

// 상세 종목 모달 입력값 임시 저장 (화면 이탈/재진입 대비)
export function saveDetailDraft(draft: DetailModalDraft): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DETAIL_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // 스토리지 용량/권한 예외 무시
  }
}

// 오늘 날짜 기준 임시 저장된 상세 종목 초안 복원
export function loadDetailDraftForDate(targetDate: string): DetailModalDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(DETAIL_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DetailModalDraft;
    if (parsed.date !== targetDate) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearDetailDraft(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(DETAIL_DRAFT_KEY);
  } catch {
    // 무시
  }
}
