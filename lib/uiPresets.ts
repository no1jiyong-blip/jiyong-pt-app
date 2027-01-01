import { cn } from "@/lib/utils";

// 등록·수정 모달/시트 전역 톤 — IntegratedRegistrationSection의 재등록/추가결제
// 모달에서 확정된 토스 다크 스타일(무테 인풋·단일톤 세그먼트·그린 CTA)을 앱 전체의
// 모달·시트가 동일한 클래스로 재사용하기 위한 공용 프리셋. extra는 twMerge로 병합되므로
// h-[44px]처럼 기본값과 충돌하는 유틸도 안전하게 덮어쓸 수 있다.
//
// 저장/취소 CTA의 실제 색·쉐도우·치수는 app/globals.css의 .btn-cta-primary /
// .btn-cta-secondary가 유일한 소스다 — 여기서는 그 클래스를 붙여줄 뿐,
// busy는 실제 DOM의 disabled 속성과 함께 써야 CSS :disabled 규칙이 먹는다
// (각 호출부가 버튼에 disabled={busy}를 그대로 넘기고 있는지 확인할 것).

/** 인풋/셀렉트 공통 — 테두리 없이 배경 명도 차이만으로 구분 */
export const MODAL_INPUT = "!border-0 !rounded-xl !bg-white/[0.04]";

/** 기본 저장 CTA — .btn-cta-primary(에메랄드 그린 그라데이션)를 붙인다.
 *  busy는 더 이상 클래스 분기에 쓰이지 않지만(버튼의 disabled 속성 + CSS
 *  :disabled가 담당), 호출부를 바꾸지 않도록 시그니처는 유지한다. */
export function modalCtaClass(_busy: boolean, extra = ""): string {
  return cn("btn-cta-primary tap-haptic", extra);
}

/** 보조/취소 버튼 — .btn-cta-secondary(무채색 톤)를 붙인다 */
export function modalCancelClass(extra = ""): string {
  return cn("btn-cta-secondary tap-haptic", extra);
}

/** 세그먼트/토글 공통 — 활성은 흰색 틴트 면, 비활성은 무채색 텍스트만 */
export function modalSegmentClass(active: boolean, extra = ""): string {
  return cn(extra, active ? "bg-white/[0.12] text-white" : "text-neutral-400");
}

/** 삭제·환불 등 파괴적 액션 확인 버튼 전용 — 앱에서 레드 톤을 쓰는 유일한 예외 */
export function modalDangerCtaClass(busy: boolean, extra = ""): string {
  return cn(
    "tap-haptic h-[52px] rounded-2xl font-cond font-semibold text-[15px] flex items-center justify-center gap-2 transition-opacity",
    busy
      ? "bg-white/[0.08] text-neutral-500"
      : "bg-[rgba(255,59,59,0.14)] text-[#ff3b3b] border border-[rgba(255,59,59,0.35)]",
    extra
  );
}
