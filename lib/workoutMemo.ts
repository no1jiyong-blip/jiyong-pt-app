/* ════════════════════════════════════════════════════════════════
   personal_logs.memo 문자열 공용 포맷 — WorkoutTab의 간편 기록이
   "시간 · 느낌 · 불편: 부위1·부위2" 형태로 저장하는 "오늘의 느낌"과
   "불편 부위"를 다른 화면(시니어·재활 트랙 GROWTH 요약 등)에서도 동일하게
   복원할 수 있도록 공용으로 뺀 헬퍼.
   ════════════════════════════════════════════════════════════════ */
export const FEELING_CHOICES = [
  { value: "full", label: "제대로 함" },
  { value: "light", label: "가볍게 풀음" },
  { value: "barely", label: "겨우 해냄" },
] as const;
export type FeelingValue = (typeof FEELING_CHOICES)[number]["value"];

export const PAIN_AREAS = ["허리", "무릎", "어깨", "목·승모근", "고관절·발목"];

export function parseMemo(memo?: string | null): { feeling: FeelingValue | null; painAreas: string[] } {
  if (!memo) return { feeling: null, painAreas: [] };
  let feeling: FeelingValue | null = null;
  let painAreas: string[] = [];
  memo.split(" · ").forEach((part) => {
    const match = FEELING_CHOICES.find((f) => f.label === part);
    if (match) {
      feeling = match.value;
    } else if (part.startsWith("불편: ")) {
      painAreas = part.slice(4).split("·").filter(Boolean);
    }
  });
  return { feeling, painAreas };
}
