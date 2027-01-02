"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { getTodayISO, addDaysISO } from "@/lib/utils";

// 회원 기록이 없는 신규 회원·새 일정에게 보여줄 기본 추천 시간대
export const DEFAULT_TIME_SUGGESTIONS = ["09:00", "10:00", "14:00", "19:00"];
// 전체 시간대 원탭 그리드 — 07:00~21:00, 30분 단위(세밀한 조정은 -30분/+30분 스테퍼로 보완)
export const HALF_HOUR_TIME_SLOTS = Array.from({ length: 29 }, (_, i) => {
  const totalMinutes = 7 * 60 + i * 30;
  return `${String(Math.floor(totalMinutes / 60)).padStart(2, "0")}:${String(totalMinutes % 60).padStart(2, "0")}`;
});

// "HH:MM" 문자열에 분 단위를 더하고 하루 범위(00:00~23:30) 안에서 순환시킨다 — 시간 스테퍼용
export function shiftTime(time: string, deltaMinutes: number): string {
  const [h, m] = time.split(":").map(Number);
  const total = ((h * 60 + m + deltaMinutes) % (24 * 60) + 24 * 60) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function formatCompactDateLabel(iso: string): string {
  return iso ? iso.replaceAll("-", ".") : "날짜 선택";
}

// 24시간제 "HH:MM" → "오후 03:00"처럼 오전/오후가 붙은 표기로
export function formatCompactTimeLabel(time: string): string {
  if (!time) return "시간 선택";
  const [hStr, mStr] = time.split(":");
  const h24 = Number(hStr);
  const period = h24 < 12 ? "오전" : "오후";
  const h12 = h24 % 12 || 12;
  return `${period} ${String(h12).padStart(2, "0")}:${mStr}`;
}

// 날짜/시간 팝오버 공용 셸 — 버튼 기준 절대 위치 팝오버도, 화면 하단에 깔려 입력란을
// 가리는 바텀시트도 아닌 화면 중앙 모달로 띄운다(이 피커를 쓰는 다른 모달들과 같은
// fixed inset-0 flex items-center justify-center 패턴). document.body로 포탈해서
// 모달 진입 애니메이션(transform)을 쓰는 조상 안에 있어도 항상 실제 뷰포트 기준으로
// 중앙에 뜨게 하고, 상단에 "완료" 버튼을 둬 닫는 동선을 항상 확보한다
function PopoverShell({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)" }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-[340px] min-w-0 max-h-[80dvh] overflow-y-auto overflow-x-clip rounded-2xl p-3 flex flex-col gap-2.5 anim-fade-slide"
        style={{ background: "#19191F", border: "1px solid rgba(255,255,255,0.1)", boxShadow: "0 12px 32px rgba(0,0,0,0.4)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="tap-haptic rounded-full px-3 py-1 font-cond font-bold text-xs text-ink-2 hover:text-ink-0"
          >
            완료
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}

// 넉넉한 터치 영역의 날짜 선택용 미니 캘린더 — 요일별로 바로 탭해서 고를 수 있다
export function MiniDatePicker({ date, onSelectDate }: { date: string; onSelectDate: (d: string) => void }) {
  const [cal, setCal] = useState(() => {
    const [y, m] = date.split("-").map(Number);
    return new Date(y, (m || 1) - 1, 1);
  });
  const year = cal.getFullYear();
  const month = cal.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const pad = (n: number) => String(n).padStart(2, "0");
  const toISO = (day: number) => `${year}-${pad(month + 1)}-${pad(day)}`;
  const cells: (number | null)[] = [
    ...Array(firstDay).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  const today = getTodayISO();

  return (
    <div className="rounded-2xl p-2.5 flex flex-col gap-2" style={{ background: "var(--pt-2)" }}>
      <div className="flex items-center justify-between">
        <span className="font-cond text-xs font-bold tabular-nums text-ink-1">{year}년 {month + 1}월</span>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setCal(new Date(year, month - 1, 1))} aria-label="이전 달" className="tap-haptic p-1 text-ink-3 hover:text-ink-0">
            <ChevronLeft size={13} />
          </button>
          <button type="button" onClick={() => setCal(new Date(year, month + 1, 1))} aria-label="다음 달" className="tap-haptic p-1 text-ink-3 hover:text-ink-0">
            <ChevronRight size={13} />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {["일", "월", "화", "수", "목", "금", "토"].map((d) => (
          <div key={d} className="text-center text-[9px] font-cond text-ink-4 opacity-50 leading-none py-0.5">{d}</div>
        ))}
        {cells.map((day, i) => {
          if (!day) return <div key={`e-${i}`} className="h-8" />;
          const iso = toISO(day);
          const active = iso === date;
          const isToday = iso === today;
          return (
            <button
              key={iso}
              type="button"
              onClick={() => onSelectDate(iso)}
              className="tap-haptic h-8 rounded-lg flex items-center justify-center font-cond text-xs font-bold tabular-nums transition-colors"
              style={
                active
                  ? { background: "#ffffff", color: "#111111" }
                  : { color: "var(--ink-1)", border: isToday ? "1px solid rgba(255,255,255,0.25)" : "1px solid transparent" }
              }
            >
              {day}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* 날짜 선택 — 큰 인풋 박스 대신 "2027.01.02 ▾" 컴팩트 칩 하나로 접어 두고,
   탭했을 때만 오늘/내일/+1주 빠른 칩 + 미니 캘린더가 담긴 팝오버를 띄운다 */
export function CompactDatePicker({ date, onChange }: { date: string; onChange: (d: string) => void }) {
  const [open, setOpen] = useState(false);
  const todayISO = getTodayISO();

  return (
    <div className="relative min-w-0 max-w-full">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="tap-haptic flex items-center gap-1.5 rounded-xl px-3.5 font-cond text-sm font-bold tabular-nums text-ink-0 transition-colors"
        style={{ height: 44, background: "var(--pt-2)", border: "1px solid rgba(255,255,255,0.08)" }}
      >
        {formatCompactDateLabel(date)}
        <ChevronDown size={13} className="text-ink-3 shrink-0" />
      </button>

      {open && (
        <PopoverShell onClose={() => setOpen(false)}>
          <div className="flex items-center gap-1.5 flex-wrap">
            {([
              ["오늘", todayISO],
              ["내일", addDaysISO(todayISO, 1)],
              ["+1주", addDaysISO(todayISO, 7)],
            ] as [string, string][]).map(([label, value]) => {
              const active = date === value;
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => { onChange(value); setOpen(false); }}
                  className="tap-haptic rounded-full px-3 py-1.5 font-cond font-bold text-[11px] leading-none transition-colors"
                  style={
                    active
                      ? { background: "#ffffff", color: "#111111" }
                      : { background: "var(--pt-3)", color: "var(--ink-3)", border: "1px solid rgba(255,255,255,0.07)" }
                  }
                >
                  {label}
                </button>
              );
            })}
          </div>
          <MiniDatePicker date={date} onSelectDate={(d) => { onChange(d); setOpen(false); }} />
        </PopoverShell>
      )}
    </div>
  );
}

/* 시간 선택 — "오후 03:00 ▾" 컴팩트 칩 하나로 접어 두고, 탭했을 때만 자주 오는
   시간(또는 추천 시간대) 칩 + 30분 단위 전체 그리드 + ±30분 스테퍼가 담긴 팝오버를
   띄운다. disabledTimes에 들어있는 슬롯은 "예약됨"으로 흐리게 표시해 중복 등록을 막는다 */
export function CompactTimePicker({
  time,
  onChange,
  favoriteTimes,
  disabledTimes,
}: {
  time: string;
  onChange: (t: string) => void;
  favoriteTimes?: { time: string; count: number }[];
  disabledTimes?: Set<string>;
}) {
  const [open, setOpen] = useState(false);
  const hasFavorites = !!favoriteTimes && favoriteTimes.length > 0;
  const suggestions = hasFavorites ? favoriteTimes! : DEFAULT_TIME_SUGGESTIONS.map((t) => ({ time: t, count: 0 }));

  return (
    <div className="relative min-w-0 max-w-full">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="tap-haptic flex items-center gap-1.5 rounded-xl px-3.5 font-cond text-sm font-bold tabular-nums text-ink-0 transition-colors"
        style={{ height: 44, background: "var(--pt-2)", border: "1px solid rgba(255,255,255,0.08)" }}
      >
        {formatCompactTimeLabel(time)}
        <ChevronDown size={13} className="text-ink-3 shrink-0" />
      </button>

      {open && (
        <PopoverShell onClose={() => setOpen(false)}>
          <div className="flex flex-col gap-1.5">
            <span className="text-[10px] font-cond text-ink-4 uppercase tracking-wide-2">
              {hasFavorites ? "자주 오는 시간" : "추천 시간대"}
            </span>
            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
              {suggestions.map(({ time: t, count }) => {
                const active = time === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => { onChange(t); setOpen(false); }}
                    className="tap-haptic rounded-full px-3 py-1.5 font-cond font-bold text-xs tabular-nums transition-colors"
                    style={
                      active
                        ? { background: "#ffffff", color: "#111111" }
                        : { background: "var(--pt-3)", color: "var(--ink-2)", border: "1px solid rgba(255,255,255,0.07)" }
                    }
                  >
                    {t}{count > 0 ? ` · ${count}회` : ""}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {HALF_HOUR_TIME_SLOTS.map((slot) => {
              const active = time === slot;
              const booked = !!disabledTimes?.has(slot);
              return (
                <button
                  key={slot}
                  type="button"
                  disabled={booked}
                  onClick={() => { onChange(slot); setOpen(false); }}
                  className="tap-haptic rounded-lg text-[10px] font-cond font-bold tabular-nums transition-colors disabled:opacity-35"
                  style={{
                    height: 30,
                    ...(active
                      ? { background: "#ffffff", color: "#111111" }
                      : { background: "var(--pt-3)", color: "var(--ink-3)", border: "1px solid rgba(255,255,255,0.07)" }),
                  }}
                >
                  {booked ? "예약됨" : slot}
                </button>
              );
            })}
          </div>

          {/* 미세 조정 — 그리드/칩으로 고른 시간에서 30분 단위로 당기거나 미룰 때. 팝오버는 유지해
              연속으로 조정할 수 있게 함 */}
          <div className="flex items-center justify-between gap-2 rounded-xl px-2" style={{ height: 40, background: "var(--pt-4)", border: "1px solid rgba(255,255,255,0.08)" }}>
            <button
              type="button"
              onClick={() => onChange(shiftTime(time, -30))}
              className="tap-haptic rounded-lg px-3 py-1 font-cond font-bold text-xs text-ink-2 hover:text-ink-0"
            >
              -30분
            </button>
            <span className="font-cond text-sm font-bold tabular-nums text-ink-0">{time}</span>
            <button
              type="button"
              onClick={() => onChange(shiftTime(time, 30))}
              className="tap-haptic rounded-lg px-3 py-1 font-cond font-bold text-xs text-ink-2 hover:text-ink-0"
            >
              +30분
            </button>
          </div>
        </PopoverShell>
      )}
    </div>
  );
}
