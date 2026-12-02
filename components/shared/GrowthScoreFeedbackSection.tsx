"use client";

import type { GrowthScoreSummaryItem } from "@/lib/growthScore";

/* GROWTH 탭 — 종목 수행 점수(0~100) & 공개 피드백. 트레이너가 입력한 값 중
   공개로 지정된 것만(점수·피드백) 보여주며, 비공개 특이사항/케어 내역은 포함하지 않음 */
export function GrowthScoreFeedbackSection({ items }: { items: GrowthScoreSummaryItem[] }) {
  if (!items || items.length === 0) return null;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="font-cond font-bold text-ink-0" style={{ fontSize: 15 }}>
          종목 수행 점수 & 피드백
        </span>
        <span className="font-cond text-xs tabular-nums text-ink-3">40~100점</span>
      </div>

      <div className="rounded-2xl overflow-hidden border border-white/[0.06] divide-y divide-white/[0.06]" style={{ background: "#141414" }}>
        {items.map((row) => (
          <div key={row.exerciseName} className="flex flex-col gap-1 px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-cond font-bold text-ink-0 truncate">{row.exerciseName}</span>
              <div className="flex items-center gap-2 shrink-0">
                {row.avgScore !== null && (
                  <span className="font-cond text-[11px] tabular-nums text-ink-3">평균 {row.avgScore}점</span>
                )}
                <span className="font-mono-num font-bold text-sm tabular-nums text-volt">
                  {row.latestScore !== null ? `${row.latestScore}점` : "-"}
                </span>
              </div>
            </div>
            {row.latestFeedback && (
              <p className="text-xs font-cond text-ink-2 leading-relaxed truncate">{row.latestFeedback}</p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
