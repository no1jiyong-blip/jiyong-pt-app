"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, History } from "lucide-react";

export interface ProgramHistoryItem {
  name: string;
  weight: number | null;
  reps: number | null;
  sets: number | null;
  score: number | null;
  feedback: string | null;
  note: string | null;
}

export interface PastProgramHistoryBlock {
  sessionId: string;
  sessionLabel: string; // 예: "4회차"
  dateLabel: string; // 예: "5/1 (금)"
  title?: string | null;
  items: ProgramHistoryItem[];
}

/* 이전까지 했던 운동 프로그램 이력 — 엑셀의 회차별 흐름을 앱 리스트로 구현.
   기본은 가장 최근 회차만 펼쳐두고, 나머지는 접힌 상태로 터치해서 확인 */
export function PastProgramHistorySection({
  history,
  onReuseItems,
}: {
  history: PastProgramHistoryBlock[];
  onReuseItems?: (items: ProgramHistoryItem[]) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(history[0]?.sessionId ?? null);

  if (!history || history.length === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-cond font-bold tracking-wider uppercase leading-none text-ink-2">
          이전 운동 프로그램 ({history.length}회차)
        </span>
        <span className="text-[10px] font-cond text-ink-4 leading-none">터치해 상세 보기</span>
      </div>

      <div className="flex flex-col gap-1.5">
        {history.map((block) => {
          const isOpen = openId === block.sessionId;
          return (
            <div key={block.sessionId} className="rounded-xl p-3" style={{ background: "rgba(255,255,255,0.03)" }}>
              <button
                type="button"
                onClick={() => setOpenId((prev) => (prev === block.sessionId ? null : block.sessionId))}
                className="flex w-full items-center justify-between gap-2 text-left"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-cond text-xs font-bold tabular-nums text-volt">
                      {block.sessionLabel}
                    </span>
                    <span className="font-cond text-xs tabular-nums text-ink-3">{block.dateLabel}</span>
                    {block.title && (
                      <span className="truncate text-xs font-cond text-ink-1">· {block.title}</span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-[11px] font-cond text-ink-4">
                    {block.items.map((i) => i.name).filter(Boolean).join(", ") || "기록 없음"}
                  </p>
                </div>
                {isOpen ? (
                  <ChevronUp size={13} className="text-ink-3 shrink-0" />
                ) : (
                  <ChevronDown size={13} className="text-ink-3 shrink-0" />
                )}
              </button>

              {isOpen && (
                <div
                  className="mt-2.5 flex flex-col gap-2 pt-2.5 anim-fade-slide"
                  style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}
                >
                  {block.items.map((item, i) => (
                    <div key={i} className="rounded-lg px-3 py-2 text-xs" style={{ background: "var(--pt-2)" }}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-cond font-bold text-ink-0">{item.name}</span>
                        <span className="font-cond tabular-nums text-ink-3 shrink-0">
                          {item.weight ? `${item.weight}kg` : "맨몸"} · {item.reps ?? "-"}회 · {item.sets ?? "-"}세트
                          {item.score != null ? ` · ${item.score}점` : ""}
                        </span>
                      </div>
                      {item.feedback && (
                        <p className="mt-1 text-[11px] font-cond text-ink-3">피드백: {item.feedback}</p>
                      )}
                      {item.note && (
                        <p className="mt-0.5 text-[11px] font-cond text-ink-3">특이사항: {item.note}</p>
                      )}
                    </div>
                  ))}

                  {onReuseItems && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => onReuseItems(block.items)}
                        className="tap-haptic flex items-center gap-1 text-[10px] font-cond font-bold text-volt bg-volt-glow px-2.5 py-1 rounded-full leading-none"
                      >
                        <History size={11} /> 이 회차 프로그램 불러오기
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
