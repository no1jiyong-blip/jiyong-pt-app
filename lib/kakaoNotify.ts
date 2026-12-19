/* ════════════════════════════════════════════════════════════
   카카오 알림톡 연동 지점 — 실제 발송 API(카카오 비즈메시지/솔라피 등)를
   붙이기 전까지, 문구 생성과 토글 상태만 먼저 쓸 수 있게 분리해 둔 모듈.

   나중에 실제 API를 연동할 때는 sendKakaoNotification() 안의 TODO 부분만
   채우면 된다 — 이 함수를 호출하는 쪽(UI)은 바꿀 필요 없음.
   ════════════════════════════════════════════════════════════ */

import { supabase } from "@/lib/supabase";

export type KakaoNotifyType = "day_before" | "same_day_complete";

export interface KakaoMessageParams {
  memberName: string;
  sessionDate: string; // 'YYYY-MM-DD'
  sessionTime: string | null;
  sessionNumber: number | null;
  remainingSessions: number | null;
}

/** 실제 발송 문구 — 미리보기/복사와 발송 API가 동일한 문구를 쓰도록 한곳에서 생성 */
export function buildKakaoMessage(type: KakaoNotifyType, params: KakaoMessageParams): string {
  const { memberName, sessionDate, sessionTime, sessionNumber, remainingSessions } = params;
  const d = new Date(`${sessionDate}T00:00:00`);
  const dateLabel = `${d.getMonth() + 1}월 ${d.getDate()}일`;
  const timeLabel = sessionTime ? ` ${sessionTime}` : "";

  if (type === "day_before") {
    return (
      `[PT 코치 프로]\n` +
      `${memberName}님, 내일(${dateLabel}${timeLabel}) PT 수업이 예정되어 있습니다.\n` +
      `변경이 필요하시면 트레이너에게 알려주세요 :)`
    );
  }

  const countLabel = sessionNumber ? ` ${sessionNumber}회차` : "";
  const remainLabel = remainingSessions !== null ? ` (잔여 ${remainingSessions}회)` : "";
  return (
    `[PT 코치 프로]\n` +
    `${memberName}님,${countLabel} 수업이 완료되었습니다. 오늘도 수고하셨습니다! 💪${remainLabel}`
  );
}

/**
 * 실제 알림톡 발송 — 현재는 API가 연동되지 않아 항상 실패를 반환한다.
 * TODO: 카카오 비즈메시지/솔라피 등 알림톡 API 연동 시 이 함수 내부만 교체.
 *   (예: fetch("/api/kakao-notify", { method: "POST", body: JSON.stringify({ type, memberId }) }))
 */
export async function sendKakaoNotification(
  _type: KakaoNotifyType,
  _memberId: string
): Promise<{ ok: boolean; error?: string }> {
  return { ok: false, error: "알림톡 발송 API가 아직 연동되지 않았습니다" };
}

/**
 * "문구 복사" 버튼을 눌렀을 때 notification_logs에 status='copied'로 한 줄
 * 남긴다. 나중에 실제 발송 API를 연동하면 sendKakaoNotification() 안에서
 * 같은 테이블에 status='sent'|'failed'로 기록하면 되므로, 조회 화면은
 * 이 테이블 하나만 보면 된다.
 */
export async function recordCopiedNotification(
  memberId: string,
  type: KakaoNotifyType,
  message: string
): Promise<void> {
  await supabase.from("notification_logs").insert({
    member_id: memberId,
    notify_type: type,
    channel: "kakao",
    status: "copied",
    message,
  });
}
