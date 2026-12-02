"use client";

export interface MemberExerciseItem {
  name: string;
  weight?: number | null;
  reps: number;
  sets: number;
}

/* 회원 앱 WORKOUT 히스토리 펼침 상세 — 여러 종목이 한 덩어리로 뭉치지 않고
   각각 구분된 행으로 보이도록 divide-y 박스에 담아 렌더링 */
export function MemberExerciseItemsView({ exercises }: { exercises: MemberExerciseItem[] }) {
  if (!exercises || exercises.length === 0) return null;

  return (
    <div className="divide-y divide-white/[0.06] rounded-xl overflow-hidden" style={{ background: "var(--pt-2)" }}>
      {exercises.map((item, i) => (
        <div key={i} className="flex items-center justify-between gap-3 px-3 py-2">
          <span className="font-bold text-ink-1 text-xs truncate">{item.name}</span>
          <span className="font-mono-num text-ink-3 tabular-nums shrink-0" style={{ fontSize: 11 }}>
            {item.weight ? `${item.weight}kg` : "맨몸"} · {item.reps}회 · {item.sets}세트
          </span>
        </div>
      ))}
    </div>
  );
}
