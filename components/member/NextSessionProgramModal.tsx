"use client";

import { X, CalendarDays } from "lucide-react";
import type { ExerciseRecord } from "@/lib/types";

interface Props {
  date: string;
  time?: string | null;
  records: ExerciseRecord[];
  onClose: () => void;
}

/* "1월 4일 (월) 오전 10:00" — 항상 절대 날짜·시간으로만 표기(오늘/내일 상대 표기는
   다음 수업 카드 전용이라 여기서는 쓰지 않는다) */
function formatAbsoluteDayTime(dateISO: string, time?: string | null): string {
  const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
  const [y, m, d] = dateISO.split("-").map(Number);
  const dt = new Date(y, (m ?? 1) - 1, d);
  const dayLabel = `${m}월 ${d}일 (${weekdays[dt.getDay()]})`;
  if (!time) return dayLabel;
  const [h, min] = time.split(":").map(Number);
  const period = h < 12 ? "오전" : "오후";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${dayLabel} ${period} ${h12}:${String(min).padStart(2, "0")}`;
}

/* 예정된 수업의 운동 프로그램을 보여주는 공용 모달 — 홈 "스케줄 확인 >"과 출석
   캘린더의 예정 수업 "상세 보기"가 동일하게 이 컴포넌트 하나를 공유한다. 완료된
   수업의 트레이너 메모·피드백·실제 기록은 여기서 다루지 않는다(SmartCalendar의
   DayModal이 완료 회차 전용으로 계속 담당) */
export function NextSessionProgramModal({ date, time, records, onClose }: Props) {
  const exerciseNames = Array.from(new Set(records.map((r) => r.exercise_name)));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)" }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="w-full max-w-md rounded-2xl p-6 anim-fade-slide"
        style={{ background: "#1C1C1F", border: "1px solid rgba(255,255,255,0.08)" }}
      >
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-xl font-bold text-white tracking-[-0.02em]">다음 수업 운동 프로그램</h3>
          <button
            onClick={onClose}
            aria-label="닫기"
            className="tap-haptic w-9 h-9 rounded-full bg-white/[0.06] flex items-center justify-center text-ink-2 shrink-0"
          >
            <X size={15} />
          </button>
        </div>

        <div className="flex items-center gap-1.5 mt-3 text-sm text-neutral-400">
          <CalendarDays size={14} />
          <span className="tabular-nums">{formatAbsoluteDayTime(date, time)}</span>
        </div>

        <div className="border-t border-dashed border-white/[0.10] my-5" />

        {exerciseNames.length > 0 ? (
          <div className="space-y-3">
            {exerciseNames.map((name, i) => (
              <div key={name} className="flex items-center gap-3 rounded-xl px-4 py-3.5 bg-white/[0.04]">
                <span className="w-6 h-6 rounded-full bg-white/[0.08] text-neutral-300 text-xs font-cond font-bold tabular-nums flex items-center justify-center shrink-0">
                  {i + 1}
                </span>
                <span className="text-sm font-cond font-semibold text-ink-0">{name}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-neutral-400 text-center py-6">예정된 운동 종목이 아직 등록되지 않았어요</p>
        )}

        <button
          onClick={onClose}
          className="tap-haptic w-full h-12 rounded-2xl bg-white/[0.06] border border-white/[0.08] text-neutral-200 font-cond font-semibold flex items-center justify-center mt-5"
        >
          닫기
        </button>
      </div>
    </div>
  );
}
