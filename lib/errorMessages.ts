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

  if (/could not find the .*column|schema cache/i.test(raw)) {
    return "DB에 아직 반영되지 않은 항목이 있어요. 관리자에게 DB 업데이트를 확인해 달라고 알려주세요.";
  }
  if (/bucket not found/i.test(raw)) {
    return "사진 저장 공간 설정이 아직 완료되지 않았어요. 잠시 후 다시 시도해 주세요.";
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
