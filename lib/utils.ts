import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatKoreanDate(iso: string): string {
  const d = new Date(iso);
  const days = ["일", "월", "화", "수", "목", "금", "토"];
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${days[d.getDay()]})`;
}

export function formatShortKoreanDate(iso: string): string {
  const d = new Date(iso);
  const days = ["일", "월", "화", "수", "목", "금", "토"];
  return `${d.getMonth() + 1}/${d.getDate()} (${days[d.getDay()]})`;
}

/* 기기의 로컬 날짜 기준 "오늘" — toISOString()은 UTC 날짜를 반환하므로
   한국(UTC+9)에서 자정~오전 9시 사이에는 실제로는 당일인데도 어제 날짜로
   읽혀 personal_logs.log_date 매칭이 깨지는 문제가 있었다. 로컬 연/월/일
   getter로 직접 조합해 기기 시간대 기준 날짜를 그대로 사용한다. */
export function getTodayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/* 오늘(로컬) 기준 목표 날짜까지 남은 일수 — 음수면 이미 지남 */
export function daysUntilISO(targetISO: string): number {
  const today = new Date(`${getTodayISO()}T00:00:00`);
  const target = new Date(`${targetISO}T00:00:00`);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

/** 기준 날짜(ISO)에서 N개월 뒤 날짜를 ISO로 — 회원 등록 시 "만료일" 기간 프리셋(3개월/6개월/1년)에 사용 */
export function addMonthsISO(baseISO: string, months: number): string {
  const d = new Date(`${baseISO}T00:00:00`);
  d.setMonth(d.getMonth() + months);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** 기준 날짜(ISO)에서 N일 뒤 날짜를 ISO로 — 다음 주 프로그램 플래너에서 새 예정 회차 슬롯의
    기본 날짜(마지막 예정 회차 + 7일)를 계산할 때 사용 */
export function addDaysISO(baseISO: string, days: number): string {
  const d = new Date(`${baseISO}T00:00:00`);
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/* getTodayISO()와 동일한 이유로 여기도 toISOString()을 쓰면 한국(UTC+9) 자정~오전
   9시 사이에 월요일이 하루 당겨져서 homework.week_start가 트레이너/회원 조회 시점에
   따라 서로 다른 값으로 계산되는 문제가 있었다(관리자가 저장한 숙제가 회원 화면에
   안 보이는 원인 중 하나). 로컬 연/월/일 getter로 직접 조합한다. */
export function getWeekStartISO(): string {
  const d = new Date();
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1); // Monday
  d.setDate(diff);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

/** 주 시작일(월요일) ISO 날짜를 deltaWeeks 주만큼 앞/뒤로 이동 */
export function shiftWeekStartISO(weekStartISO: string, deltaWeeks: number): string {
  const d = new Date(`${weekStartISO}T00:00:00`);
  d.setDate(d.getDate() + deltaWeeks * 7);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

/** 주 시작일(월요일) 기준으로 "MM.DD ~ MM.DD" 범위와 "M월 N주차" 라벨 생성 */
export function formatWeekRange(weekStartISO: string) {
  const monday = new Date(`${weekStartISO}T00:00:00`);
  const sunday = new Date(monday);
  sunday.setDate(sunday.getDate() + 6);
  const pad = (n: number) => String(n).padStart(2, "0");
  const rangeLabel = `${pad(monday.getMonth() + 1)}.${pad(monday.getDate())} ~ ${pad(
    sunday.getMonth() + 1
  )}.${pad(sunday.getDate())}`;
  const monthLabel = `${sunday.getMonth() + 1}월`;
  const weekLabel = `${monthLabel} ${Math.ceil(sunday.getDate() / 7)}주차`;
  return { rangeLabel, weekLabel, monthLabel };
}

/** "[카테고리] 내용" 형식이면 분리, 아니면 전체를 본문으로 취급 */
export function parseHomeworkCategory(content: string): { category: string | null; text: string } {
  const m = content.match(/^\[(.+?)\]\s*(.*)$/);
  return m ? { category: m[1], text: m[2] } : { category: null, text: content };
}

/** 트레이너가 숙제 등록 시 선택할 수 있는 카테고리 (회원 MISSION 탭 배지와 동일) */
export const HOMEWORK_CATEGORIES = ["운동", "식단/영양", "근이완/스트레칭", "생활습관"] as const;

export const MONTH_ABBR = [
  "JAN", "FEB", "MAR", "APR", "MAY", "JUN",
  "JUL", "AUG", "SEP", "OCT", "NOV", "DEC",
];

export const DAY_NAME_KO = ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"];

/** 짧은 햅틱 진동(지원 안 하는 브라우저/환경에서도 안전) — 그래프 활성 포인트 전환 등 미세 피드백용 */
export function hapticTick(ms: number = 8) {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(ms);
    }
  } catch {
    // 진동 API 미지원 환경 — 무시
  }
}
