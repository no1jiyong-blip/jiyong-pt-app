import type { RegistrationEvent } from "@/lib/types";

/* 등록·정산 관련 공용 라벨 — 회원 상세(등록·정산)와 통합 등록·정산 화면이
   같은 표기를 쓰도록 한곳에 모아둔다 */
export const PAYMENT_METHOD_LABEL: Record<NonNullable<RegistrationEvent["payment_method"]>, string> = {
  card: "카드", transfer: "계좌이체", cash: "현금", other: "기타",
};

export const SETTLEMENT_STATUS_LABEL: Record<RegistrationEvent["settlement_status"], string> = {
  paid: "완료", unpaid: "미수", refunded: "환불",
};
