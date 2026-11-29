import type { PersonalLog } from "@/lib/types";

/* ════════════════════════════════════════════════════════════════
   오늘(YYYY-MM-DD) 날짜의 개인 운동 기록 상태를 personal_logs 전체에서
   파생시키는 공용 헬퍼. 간편 기록(QuickLogCard)이 추적하는 "하나의 row"
   (logId)에만 의존하면, 그 row와 별개로 상세 기록 모달이 오늘 자 다른
   row를 추가로 남긴 경우를 놓쳐 "오늘 운동 기록 남기기"가 반복 노출되는
   문제가 있었다. 오늘 날짜의 모든 row를 훑어 판단하면 어느 경로로 기록이
   남았는지와 무관하게 항상 같은 결론에 도달한다.
   ════════════════════════════════════════════════════════════════ */
export interface TodayWorkoutState {
  date: string; // 'YYYY-MM-DD'
  attended: boolean;
  workoutCompleted: boolean;
  inProgress: boolean;
  summaryText?: string; // 예: '하체 · 50분' 또는 '랫풀다운 3세트 외 1종목'
}

/* 운동을 아직 끝내지 않은 경우를 위한 시간 선택 보류 마커 — personal_logs.memo에 그대로 저장되어
   새로고침 후에도 "시간 미입력" 상태를 식별할 수 있게 한다 (이전 버전의 "나중에 입력" 마커도 함께 인식) */
export const DURATION_LATER_LABEL = "아직 운동 중";
export const isPendingWorkoutMemo = (memo?: string | null) =>
  !!memo && (memo.includes(DURATION_LATER_LABEL) || memo.includes("나중에 입력"));

export function computeTodayWorkoutState(personalLogs: PersonalLog[], today: string): TodayWorkoutState {
  const todayRows = personalLogs.filter((l) => l.log_date === today);

  if (todayRows.length === 0) {
    return { date: today, attended: false, workoutCompleted: false, inProgress: false };
  }

  const completedRows = todayRows.filter(
    (r) => r.exercise_name !== "출석" && !isPendingWorkoutMemo(r.memo)
  );
  const pendingRow = todayRows.find((r) => isPendingWorkoutMemo(r.memo));
  const workoutCompleted = completedRows.length > 0;
  const inProgress = !workoutCompleted && !!pendingRow;

  const summaryText = workoutCompleted
    ? completedRows.length === 1
      ? `${completedRows[0].workout_memo || completedRows[0].exercise_name}${
          completedRows[0].memo ? ` · ${completedRows[0].memo}` : ""
        }`
      : `${completedRows[0].workout_memo || completedRows[0].exercise_name} 외 ${completedRows.length - 1}종목`
    : undefined;

  return { date: today, attended: true, workoutCompleted, inProgress, summaryText };
}
