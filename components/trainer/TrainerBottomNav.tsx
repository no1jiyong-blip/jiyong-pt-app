"use client";

import { CalendarDays, Users, BarChart3, BookOpen } from "lucide-react";

export type TrainerTabKey = "schedule" | "journal" | "members" | "stats";

interface Props {
  active: TrainerTabKey;
  onChange: (tab: TrainerTabKey) => void;
}

const TABS: { key: TrainerTabKey; label: string; Icon: typeof CalendarDays }[] = [
  { key: "schedule", label: "스케줄", Icon: CalendarDays },
  { key: "journal", label: "운동일지", Icon: BookOpen },
  { key: "members", label: "회원", Icon: Users },
  { key: "stats", label: "통계", Icon: BarChart3 },
];

export function TrainerBottomNav({ active, onChange }: Props) {
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 flex justify-center pointer-events-none">
      <div
        className="glass pointer-events-auto bottom-nav-safe w-full max-w-[640px] mx-auto"
        style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}
      >
        <div className="flex items-stretch px-2">
          {TABS.map(({ key, label, Icon }) => {
            const isActive = active === key;
            return (
              <button
                key={key}
                onClick={() => onChange(key)}
                className="tap-haptic flex-1 flex flex-col items-center justify-center gap-1.5 py-3 relative"
                aria-label={label}
              >
                {/* 활성 탭 인디케이터 — 박스 테두리/글로우 없이 얇은 바 하나로만 표시 */}
                <span
                  className="absolute top-0 left-1/2 -translate-x-1/2 rounded-full transition-all"
                  style={{
                    width: isActive ? 20 : 0,
                    height: 2.5,
                    background: "var(--volt)",
                  }}
                />
                <Icon
                  size={20}
                  strokeWidth={isActive ? 2.5 : 1.75}
                  style={{ color: isActive ? "var(--volt)" : "var(--ink-3)" }}
                />
                <span
                  className="font-cond text-[10px] tracking-wider leading-none uppercase"
                  style={{
                    color: isActive ? "var(--volt)" : "var(--ink-3)",
                    fontWeight: isActive ? 700 : 500,
                  }}
                >
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
