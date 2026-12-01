"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { cn, getTodayISO, formatKoreanDate } from "@/lib/utils";
import type { Session } from "@/lib/types";

interface Props {
  sessions: Session[];
  selectedDate: string;
  onSelectDate: (d: string) => void;
  onAddSession: () => void;
}

export function Calendar({ sessions, selectedDate, onSelectDate, onAddSession }: Props) {
  const today = getTodayISO();
  const [current, setCurrent] = useState(new Date(selectedDate || today));

  const year = current.getFullYear();
  const month = current.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const cells: (number | null)[] = [
    ...Array(firstDay).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const pad = (n: number) => String(n).padStart(2, "0");
  const toISO = (day: number) => `${year}-${pad(month + 1)}-${pad(day)}`;

  const sessionsByDate = new Set(sessions.map((s) => s.date));
  const selectedCount = sessions.filter((s) => s.date === selectedDate).length;

  return (
    <div className="rounded-2xl border border-white/[0.06] flex flex-col" style={{ background: "#141414" }}>
      <div className="p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <button
            onClick={() => setCurrent(new Date(year, month - 1, 1))}
            className="w-10 h-10 rounded-full bg-pt-2 flex items-center justify-center text-ink-1 hover:bg-pt-4"
          >
            <ChevronLeft size={18} />
          </button>
          <div className="flex items-center gap-2">
            <h3 className="font-display text-xl text-ink-0 tracking-wider leading-none">
              {year}년 {month + 1}월
            </h3>
            {selectedDate !== today && (
              <button
                onClick={() => {
                  setCurrent(new Date(today));
                  onSelectDate(today);
                }}
                className="tap-haptic px-2.5 py-1 rounded-full font-cond font-bold text-[11px] leading-none transition-colors"
                style={{ background: "rgba(211,255,82,0.1)", color: "var(--volt)", border: "1px solid var(--volt-glow-2)" }}
              >
                오늘
              </button>
            )}
          </div>
          <button
            onClick={() => setCurrent(new Date(year, month + 1, 1))}
            className="w-10 h-10 rounded-full bg-pt-2 flex items-center justify-center text-ink-1 hover:bg-pt-4"
          >
            <ChevronRight size={18} />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1">
          {["일", "월", "화", "수", "목", "금", "토"].map((d, i) => (
            <div
              key={d}
              className="text-center text-[11px] font-cond font-bold py-1.5 leading-none"
              style={{
                color:
                  i === 0 ? "#ff5577" : i === 6 ? "#4488ff" : "var(--ink-2)",
              }}
            >
              {d}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1">
          {cells.map((day, i) => {
            if (!day) return <div key={`e-${i}`} className="h-10" />;
            const iso = toISO(day);
            const hasSession = sessionsByDate.has(iso);
            const isToday = iso === today;
            const isSelected = iso === selectedDate;

            return (
              <button
                key={iso}
                onClick={() => onSelectDate(iso)}
                className={cn(
                  "h-10 rounded-full font-cond font-bold text-sm transition-all relative leading-none",
                  isSelected ? "text-black" : isToday ? "text-volt" : "text-ink-1"
                )}
                style={{
                  background: isSelected ? "var(--grad-volt)" : "transparent",
                  boxShadow: isSelected ? "0 0 18px var(--volt-glow-2)" : "none",
                }}
              >
                {day}
                {hasSession && !isSelected && (
                  <span
                    className="absolute bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full"
                    style={{ backgroundColor: "var(--volt)" }}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 선택된 날짜 + 일정 추가 — 별도 박스가 아니라 달력 카드 하단에 구분선으로만 이어 붙임 */}
      <div
        className="px-5 py-3.5 flex items-center justify-between gap-3"
        style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}
      >
        <div className="min-w-0 flex flex-col gap-0.5">
          <p className="font-cond font-bold text-ink-0 text-sm leading-tight truncate">
            {formatKoreanDate(selectedDate)}
          </p>
          <p className="text-[11px] font-cond text-ink-3 leading-none tabular-nums">
            {selectedCount}개의 수업 예정
          </p>
        </div>
        <button
          onClick={onAddSession}
          className="tap-haptic shrink-0 flex items-center gap-1 px-3 py-2 rounded-xl font-cond font-bold text-xs transition-colors"
          style={{ background: "rgba(211,255,82,0.1)", color: "var(--volt)", border: "1px solid var(--volt-glow-2)" }}
        >
          <Plus size={14} />
          추가
        </button>
      </div>
    </div>
  );
}
