// PostgREST 스키마 캐시 에러(PGRST204)나 Postgres의 "column ... does not exist"에서
// 빠진 컬럼명·테이블명을 뽑아 사람이 읽을 수 있는 한국어 라벨로 보여주기 위한 사전.
// 모르는 이름이 나오면 원래 영문 이름을 그대로 괄호 없이 보여준다
const COLUMN_LABELS: Record<string, string> = {
  amount: "결제 금액",
  payment_method: "결제 수단",
  settlement_status: "정산 상태",
  registration_type: "등록 구분",
  period_start: "수강 시작일",
  period_end: "수강 만료일",
  event_date: "결제일",
  sessions_added: "추가 회차",
  reflects_total: "총 회차 반영 여부",
  memo: "메모",
  goal_direction: "운동 목표(단기)",
  goal_direction_long: "운동 목표(장기)",
  renewal_status: "재등록 상담 상태",
  is_primary: "대표 이미지 여부",
  notify_day_before: "하루 전 알림",
  notify_same_day_complete: "당일 완료 알림",
};

const TABLE_LABELS: Record<string, string> = {
  registration_events: "등록 이력",
  member_adjustment_logs: "홀딩·회차 조정 이력",
  member_status_images: "상태 이미지",
  notification_logs: "알림 발송 로그",
  members: "회원 정보",
  sessions: "수업",
};

/** PostgREST 스키마 캐시 에러나 Postgres 원본 에러 문구에서 빠진 컬럼명·테이블명을
 *  뽑아낸다. 못 찾으면 null — 호출부가 일반 안내 문구로 대체한다 */
function describeMissingColumn(raw: string): string | null {
  const match =
    raw.match(/could not find the '([^']+)' column of '([^']+)'/i) ??
    raw.match(/column "?([a-zA-Z0-9_]+)"? of relation "?([a-zA-Z0-9_]+)"? does not exist/i) ??
    raw.match(/could not find the '([^']+)' column/i);
  if (!match) return null;
  const [, col, table] = match;
  const colLabel = COLUMN_LABELS[col] ? `${COLUMN_LABELS[col]}(${col})` : col;
  const tableLabel = table ? TABLE_LABELS[table] ?? null : null;
  return tableLabel ? `${colLabel} 등 ${tableLabel}` : `${colLabel} 등`;
}

/** Supabase/PostgREST/Storage/Auth에서 오는 영문 에러 원문을 상황에 맞는 한국어
 *  안내 문구로 바꾼다. 원문은 항상 console.error로 남기고, 화면(alert·모달)에는
 *  트레이너가 바로 이해할 수 있는 짧은 한국어 문장만 보여준다. 서버(API route)와
 *  브라우저 양쪽에서 쓸 수 있도록 DOM 의존 없이 순수 함수로만 구성한다. */
export function toKoreanErrorMessage(
  error: unknown,
  fallback = "오류가 발생했습니다. 잠시 후 다시 시도해 주세요."
): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === "string"
      ? error
      : error &&
        typeof error === "object" &&
        "message" in error &&
        typeof (error as { message: unknown }).message === "string"
      ? (error as { message: string }).message
      : String(error);

  console.error(raw);

  if (/could not find the .*column|schema cache|column .* does not exist/i.test(raw)) {
    const missing = describeMissingColumn(raw);
    return missing
      ? `${missing} DB 항목이 아직 반영되지 않았어요. Supabase SQL 반영 및 스키마 캐시 갱신(NOTIFY pgrst, 'reload schema')이 필요합니다.`
      : "DB에 아직 반영되지 않은 항목이 있어요. 관리자에게 DB 업데이트를 확인해 달라고 알려주세요.";
  }
  if (/bucket not found/i.test(raw)) {
    return "사진 저장 공간(스토리지 버킷) 설정이 아직 완료되지 않았어요. 관리자에게 Supabase 스토리지 버킷 생성을 확인해 달라고 알려주세요.";
  }
  if (/should be different from the old password/i.test(raw)) {
    return "기존 비밀번호와 다른 비밀번호로 입력해 주세요.";
  }
  if (/password.*(at least|6 characters)/i.test(raw)) {
    return "비밀번호는 6자 이상으로 입력해 주세요.";
  }
  if (/already registered|already exists|duplicate key/i.test(raw)) {
    return "이미 등록된 정보예요. 내용을 확인한 뒤 다시 시도해 주세요.";
  }
  if (/row-level security|permission denied|rls/i.test(raw)) {
    return "접근 권한이 없어요. 로그인 상태를 확인한 뒤 다시 시도해 주세요.";
  }
  if (/jwt|invalid.*token|token.*expired|refresh_token/i.test(raw)) {
    return "로그인이 만료됐어요. 다시 로그인한 뒤 시도해 주세요.";
  }
  if (/failed to fetch|network|timeout|ENOTFOUND|ETIMEDOUT/i.test(raw)) {
    return "네트워크 연결을 확인한 뒤 다시 시도해 주세요.";
  }
  if (/violates (foreign key|not-null) constraint/i.test(raw)) {
    return "입력값을 확인해 주세요. 필수 항목이 비어 있거나 연결된 데이터가 없을 수 있어요.";
  }

  return fallback;
}
