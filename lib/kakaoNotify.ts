/* ════════════════════════════════════════════════════════════
   카카오 알림톡 연동 지점 — 실제 발송 API(카카오 비즈메시지/솔라피 등)를
   붙이기 전까지, 문구 생성과 토글 상태만 먼저 쓸 수 있게 분리해 둔 모듈.

   나중에 실제 API를 연동할 때는 sendKakaoNotification() 안의 TODO 부분만
   채우면 된다 — 이 함수를 호출하는 쪽(UI)은 바꿀 필요 없음.

   buildKakaoTemplatePayload(type, memberId)는 UI state 없이 type과
   memberId만으로 동작한다 — Webhook/Edge Function(예: 수업 완료 트리거)에서
   React 컴포넌트 상태 없이 바로 호출할 수 있도록 DB를 직접 조회해 문구를
   만든다. 미리보기 화면(UI)은 이미 들고 있는 state로 buildKakaoMessage를
   직접 호출하고, 백엔드 자동화는 이 함수를 쓰는 식으로 역할을 나눈다.
   ════════════════════════════════════════════════════════════ */

import { supabase } from "@/lib/supabase";
import { getTodayISO } from "@/lib/utils";
import { calculateRemainingSessions } from "@/lib/sessionQuota";
import type { Member, Session } from "@/lib/types";

export type KakaoNotifyType = "day_before" | "same_day_complete";

export interface KakaoMessageParams {
  memberName: string;
  sessionDate: string; // 'YYYY-MM-DD'
  sessionTime: string | null;
  sessionNumber: number | null;
  remainingSessions: number | null;
  // same_day_complete 전용 — 다음 예정 수업 일시(없으면 둘 다 null → "다음 수업 미정")
  nextSessionDate?: string | null;
  nextSessionTime?: string | null;
}

function formatDateLabel(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

/** 실제 발송 문구 — 미리보기/복사와 발송 API가 동일한 문구를 쓰도록 한곳에서 생성 */
export function buildKakaoMessage(type: KakaoNotifyType, params: KakaoMessageParams): string {
  const { memberName, sessionDate, sessionTime, sessionNumber, remainingSessions, nextSessionDate, nextSessionTime } = params;
  const dateLabel = formatDateLabel(sessionDate);
  const timeLabel = sessionTime ? ` ${sessionTime}` : "";

  if (type === "day_before") {
    return (
      `[PT 코치 프로]\n` +
      `${memberName}님, 내일(${dateLabel}${timeLabel}) PT 수업이 예정되어 있습니다.\n` +
      `변경이 필요하시면 트레이너에게 알려주세요 :)`
    );
  }

  const countLabel = sessionNumber ? ` ${sessionNumber}회차` : "";
  const remainLabel = remainingSessions !== null ? `${remainingSessions}회` : "확인 필요";
  const nextLabel = nextSessionDate ? `${formatDateLabel(nextSessionDate)}${nextSessionTime ? ` ${nextSessionTime}` : ""}` : "다음 수업 미정";
  return (
    `[PT 코치 프로]\n` +
    `${memberName}님,${countLabel} 수업 출석이 완료되었습니다. 오늘도 수고하셨습니다! 💪\n` +
    `1회 차감 · 잔여 ${remainLabel}\n` +
    `다음 수업: ${nextLabel}`
  );
}

export interface KakaoTemplatePayload {
  type: KakaoNotifyType;
  memberId: string;
  memberName: string;
  message: string;
  /** 문구에 쓰인 기준 세션(하루 전=다음 예정 세션, 완료 안내=오늘 완료된 세션) — 없을 수 있음 */
  targetSessionId: string | null;
}

/**
 * type + memberId만으로 DB를 직접 조회해 발송용 문구를 만든다. UI state에
 * 의존하지 않으므로 Webhook/Edge Function에서도 그대로 호출할 수 있다.
 * 대상이 되는 세션이 없으면(하루 전=예정된 다음 수업 없음, 완료 안내=오늘
 * 완료 처리된 수업 없음) null을 반환한다.
 */
export async function buildKakaoTemplatePayload(
  type: KakaoNotifyType,
  memberId: string
): Promise<KakaoTemplatePayload | null> {
  const { data: member } = await supabase.from("members").select("*").eq("id", memberId).maybeSingle();
  if (!member) return null;
  const m = member as Member;

  const { data: sessionsData } = await supabase
    .from("sessions")
    .select("*")
    .eq("member_id", memberId)
    .order("date", { ascending: true });
  const sessions = (sessionsData ?? []) as Session[];
  const today = getTodayISO();

  const nextSession =
    sessions
      .filter((s) => s.status === "scheduled" && s.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? ""))[0] ?? null;

  if (type === "day_before") {
    if (!nextSession) return null;
    const message = buildKakaoMessage("day_before", {
      memberName: m.name,
      sessionDate: nextSession.date,
      sessionTime: nextSession.time,
      sessionNumber: nextSession.session_number,
      remainingSessions: null,
    });
    return { type, memberId, memberName: m.name, message, targetSessionId: nextSession.id };
  }

  const completedToday =
    sessions
      .filter((s) => s.status === "completed" && s.date === today)
      .sort((a, b) => (b.time ?? "").localeCompare(a.time ?? ""))[0] ?? null;
  if (!completedToday) return null;

  const { usedCount } = calculateRemainingSessions(m.total_sessions, sessions);
  const remainingSessions = Math.max(m.total_sessions - usedCount, 0);

  const message = buildKakaoMessage("same_day_complete", {
    memberName: m.name,
    sessionDate: completedToday.date,
    sessionTime: completedToday.time,
    sessionNumber: completedToday.session_number,
    remainingSessions,
    nextSessionDate: nextSession?.date ?? null,
    nextSessionTime: nextSession?.time ?? null,
  });
  return { type, memberId, memberName: m.name, message, targetSessionId: completedToday.id };
}

/**
 * 실제 알림톡 발송 — 현재는 API가 연동되지 않아 항상 실패를 반환한다.
 * TODO: 카카오 비즈메시지/솔라피 등 알림톡 API 연동 시 이 함수 내부만 교체.
 *   (예: fetch("/api/kakao-notify", { method: "POST", body: JSON.stringify(payload) }))
 *   문구는 이미 buildKakaoTemplatePayload가 만들어 두므로, 실제 전송 호출만
 *   채우면 된다.
 */
export async function sendKakaoNotification(
  type: KakaoNotifyType,
  memberId: string
): Promise<{ ok: boolean; error?: string }> {
  const payload = await buildKakaoTemplatePayload(type, memberId);
  if (!payload) return { ok: false, error: "발송 대상 수업을 찾을 수 없습니다" };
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
