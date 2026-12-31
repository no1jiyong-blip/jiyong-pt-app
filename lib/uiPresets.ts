import { cn } from "@/lib/utils";

// 등록·수정 모달/시트 전역 톤 — IntegratedRegistrationSection의 재등록/추가결제
// 모달에서 확정된 토스 다크 스타일(무테 인풋·단일톤 세그먼트·그린 CTA)을 앱 전체의
// 모달·시트가 동일한 클래스로 재사용하기 위한 공용 프리셋. extra는 twMerge로 병합되므로
// h-[44px]처럼 기본값과 충돌하는 유틸도 안전하게 덮어쓸 수 있다.

/** 인풋/셀렉트 공통 — 테두리 없이 배경 명도 차이만으로 구분 */
export const MODAL_INPUT = "!border-0 !rounded-xl !bg-white/[0.04]";

/** 기본 저장 CTA — 에메랄드 그린 그라데이션, 저장 중엔 무채색으로 비활성 표시 */
export function modalCtaClass(busy: boolean, extra = ""): string {
  return cn(
    "tap-haptic h-[52px] rounded-2xl font-cond font-semibold text-[15px] flex items-center justify-center gap-2 transition-opacity",
    busy
      ? "bg-white/[0.08] text-neutral-500 shadow-none"
      : "bg-gradient-to-b from-[#2FD172] to-[#169C53] text-white shadow-[0_8px_24px_rgba(22,156,83,0.28)]",
    extra
  );
}

/** 보조/취소 버튼 — 저장 CTA와 나란히 둘 때 쓰는 무채색 톤 */
export function modalCancelClass(extra = ""): string {
  return cn("tap-haptic h-[52px] rounded-2xl font-cond font-semibold text-[15px] bg-white/[0.06] text-neutral-300", extra);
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
