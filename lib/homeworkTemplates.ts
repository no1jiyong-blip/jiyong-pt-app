/* ════════════════════════════════════════════════════════════════
   출석완료 직후 트레이너가 빠르게 배정할 수 있는 정형화된 주간 숙제
   체크리스트. program_track에 따라 우선 제안되는 항목이 다르다
   (rehab_senior = 재활/가동성/안정성, strength = 근력/보조/루틴).
   content는 기존 수동 등록 숙제와 동일한 "[카테고리] 본문" 포맷으로
   저장되어 회원 WORKOUT·MISSION 탭의 기존 파싱 로직과 그대로 맞물린다.
   ════════════════════════════════════════════════════════════════ */
import type { Member } from "@/lib/types";

export interface HomeworkTemplateItem {
  category: string;
  text: string;
}

export const HOMEWORK_TEMPLATES: Record<Member["program_track"], HomeworkTemplateItem[]> = {
  rehab_senior: [
    { category: "운동", text: "벽 기대어 스쿼트 홀드" },
    { category: "운동", text: "고관절 브릿지" },
    { category: "근이완/스트레칭", text: "흉추 회전 가동성 스트레칭" },
    { category: "근이완/스트레칭", text: "발목 가동성 서클" },
    { category: "운동", text: "한 발 서기 균형 운동" },
    { category: "생활습관", text: "하루 20분 평지 걷기" },
  ],
  strength: [
    { category: "운동", text: "스쿼트 보조 세트 (빈 바 3세트)" },
    { category: "운동", text: "플랭크 1분 × 3세트" },
    { category: "운동", text: "밴드 숄더 외회전 15회 × 3세트" },
    { category: "근이완/스트레칭", text: "흉추 폼롤러 10분" },
    { category: "생활습관", text: "단백질 체중 1kg당 1.5g 섭취" },
  ],
};

export function formatTemplateContent(item: HomeworkTemplateItem): string {
  return `[${item.category}] ${item.text}`;
}
