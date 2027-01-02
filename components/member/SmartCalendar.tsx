"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, X, Dumbbell, Clock, Activity } from "lucide-react";
import { cn, formatKoreanDate, getTodayISO } from "@/lib/utils";
import type { Session, ExerciseRecord, PersonalLog } from "@/lib/types";
import { formatCompactSpec } from "@/lib/parseSetSequence";
import { isScheduledSessionForMember } from "@/lib/memberSession";
import { buildSessionNumberMap } from "@/lib/sessionStatus";
import { modalCtaClass } from "@/lib/uiPresets";

interface Props {
  /** 수업이 있던 날짜 리스트 (sessions로부터 자동 추출) */
  sessions: Session[];
  recordsBySession: Record<string, ExerciseRecord[]>;
  personalLogs: PersonalLog[];
  /** 지나간 날짜의 "이 날의 개인 운동 기록하기" 버튼 탭 시 해당 날짜(YYYY-MM-DD)를 전달 */
  onRequestPersonalLog: (date: string) => void;
}

type AttendanceType = "pt" | "personal" | "both";
interface AttendanceRecord {
  type: AttendanceType;
  title: string;
}

/* "스쿼트 3세트 · 케틀벨 풀기 4세트"처럼 종목명 + 세트 수만 간단히 이어붙인
   한 줄 요약 — 선택 날짜 카드 전용(상세 수치는 "상세 보기"에서 확인) */
function summarizeRecords(records: ExerciseRecord[]): string {
  return records.map((r) => `${r.exercise_name} ${r.sets ?? 0}세트`).join(" · ");
}

/* 개인 운동 완료 도트 — 수업 완료(에메랄드)와 셀 하단에서 바로 구분되도록
   세이지/그레이 톤 하나만 쓴다(components/member/tabs/HomeTab.tsx 상단 범례와 동일 색) */
const PERSONAL_DOT_COLOR = "#8A9A8A";

export function SmartCalendar({ sessions, recordsBySession, personalLogs, onRequestPersonalLog }: Props) {
  const today = getTodayISO();
  const [current, setCurrent] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [showDetail, setShowDetail] = useState(false);

  const year = current.getFullYear();
  const month = current.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const pad = (n: number) => String(n).padStart(2, "0");
  const toISO = (day: number) => `${year}-${pad(month + 1)}-${pad(day)}`;

  /* 앞뒤 달 날짜까지 채운 6주(42칸) 그리드 — 시안처럼 이전/다음 달 숫자도 흐리게 보여준다 */
  const totalCells = Math.ceil((firstDay + daysInMonth) / 7) * 7;
  const cells = useMemo<{ day: number; iso: string; inMonth: boolean }[]>(() => {
    return Array.from({ length: totalCells }, (_, i) => {
      const dayOffset = i - firstDay + 1;
      const dt = new Date(year, month, dayOffset);
      const iso = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
      return { day: dt.getDate(), iso, inMonth: dayOffset >= 1 && dayOffset <= daysInMonth };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year, month, firstDay, daysInMonth, totalCells]);

  const completedSessions = useMemo(
    () => sessions.filter((s) => s.status === "completed"),
    [sessions]
  );
  // 날짜순 "다음 수업" 판정과 동일한 기준(lib/memberSession)을 써서 예정 표시 점을 그린다
  const scheduledDates = useMemo(
    () => new Set(sessions.filter((s) => isScheduledSessionForMember(s, today)).map((s) => s.date)),
    [sessions, today]
  );
  // 저장된 session_number 컬럼은 신뢰하지 않고(트레이너 화면과 동일 기준) 날짜순으로 다시 매김
  const sessionNumberMap = useMemo(() => buildSessionNumberMap(sessions), [sessions]);

  /* 날짜별 출석 기록(완료된 PT 수업 + 개인 운동) — 출석 탭과 동일한 집계 방식 */
  const attendanceRecords = useMemo(() => {
    const map: Record<string, AttendanceRecord> = {};

    completedSessions.forEach((s) => {
      const names = Array.from(new Set((recordsBySession[s.id] ?? []).map((r) => r.exercise_name)));
      const title = names.length > 0 ? `PT 수업 · ${names.slice(0, 3).join(" · ")}` : "PT 수업";
      map[s.date] = { type: "pt", title };
    });

    personalLogs.forEach((l) => {
      const personalTitle = `개인 운동 · ${l.workout_memo ?? l.exercise_name}`;
      const existing = map[l.log_date];
      if (!existing) {
        map[l.log_date] = { type: "personal", title: personalTitle };
      } else if (existing.type === "pt") {
        map[l.log_date] = { type: "both", title: `${existing.title} + ${personalTitle}` };
      } else {
        map[l.log_date] = { ...existing, title: `${existing.title} · ${personalTitle}` };
      }
    });

    return map;
  }, [completedSessions, recordsBySession, personalLogs]);

  const monthTotal = useMemo(() => {
    const prefix = `${year}-${pad(month + 1)}`;
    return Object.entries(attendanceRecords).reduce((acc, [date, rec]) => {
      if (!date.startsWith(prefix)) return acc;
      return acc + (rec.type === "both" ? 2 : 1);
    }, 0);
  }, [attendanceRecords, year, month]);

  const selectedSession = sessions.find((s) => s.date === selectedDate) ?? null;
  const selectedRecords = selectedSession ? recordsBySession[selectedSession.id] ?? [] : [];
  const selectedPersonalLogs = personalLogs.filter((l) => l.log_date === selectedDate);
  const selectedSessionNumber = selectedSession ? sessionNumberMap[selectedSession.id] : undefined;
  const hasSelectedRecord = !!selectedSession || selectedPersonalLogs.length > 0;
  const isSelectedPastDate = selectedDate < today;
  const isSelectedScheduled = !!selectedSession && isScheduledSessionForMember(selectedSession, today);

  return (
    <>
      <div className="pt-card-xl flex flex-col gap-4" style={{ background: "#1C1C1F", border: "1px solid rgba(255,255,255,0.08)" }}>
        {/* 상단: 월 표시 + 총 출석 배지 / 월 이동 버튼 */}
        <div
          className="flex items-center justify-between pb-4"
          style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}
        >
          <div className="flex items-center gap-2.5">
            <h3 className="font-mono-num font-bold text-lg text-ink-0 leading-none tabular-nums">
              {year}.{pad(month + 1)}
            </h3>
            <span
              className="text-[10px] font-cond font-bold px-2.5 py-0.5 rounded-full tabular-nums"
              style={{ background: "rgba(255,255,255,0.06)", color: "var(--ink-1)" }}
            >
              총 {monthTotal}회 출석
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrent(new Date(year, month - 1, 1))}
              aria-label="이전 달"
              className="tap-haptic w-8 h-8 rounded-full flex items-center justify-center text-ink-2"
              style={{ background: "rgba(255,255,255,0.06)" }}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              onClick={() => setCurrent(new Date(year, month + 1, 1))}
              aria-label="다음 달"
              className="tap-haptic w-8 h-8 rounded-full flex items-center justify-center text-ink-2"
              style={{ background: "rgba(255,255,255,0.06)" }}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        {/* Day labels */}
        <div className="grid grid-cols-7 gap-1">
          {["일", "월", "화", "수", "목", "금", "토"].map((d, i) => (
            <div
              key={d}
              className={cn(
                "text-center text-[11px] font-cond font-semibold py-1.5 leading-none",
                i === 0 ? "text-rose-400" : i === 6 ? "text-sky-400" : "text-ink-3"
              )}
            >
              {d}
            </div>
          ))}
        </div>

        {/* Date cells — 이전/다음 달 숫자도 흐리게 채워서 보여준다 */}
        <div className="grid grid-cols-7 gap-1.5">
          {cells.map(({ day, iso, inMonth }: { day: number; iso: string; inMonth: boolean }) => {
            const record = attendanceRecords[iso] ?? null;
            const isScheduled = scheduledDates.has(iso);
            const isToday = iso === today;
            const isSelected = iso === selectedDate;
            // 예정이면서 아직 완료되지 않은 날짜 — 작은 점 대신 날짜 원형 자체에 은은한
            // 에메랄드 링을 둘러 표시(선택 배지가 우선이므로 선택된 날짜에는 적용하지 않음)
            const showScheduledRing = !record && isScheduled && !isSelected;

            return (
              <button
                key={iso}
                onClick={() => setSelectedDate(iso)}
                className="tap-haptic h-11 rounded-xl transition-all flex flex-col items-center justify-center gap-1"
              >
                <span
                  className={cn(
                    "flex items-center justify-center rounded-full font-mono-num font-bold text-sm leading-none tabular-nums",
                    showScheduledRing && "ring-1 ring-[#2FD172]/45"
                  )}
                  style={{
                    width: 26,
                    height: 26,
                    background: isSelected ? "#169C53" : showScheduledRing ? "rgba(47,209,114,0.1)" : "transparent",
                    color: isSelected ? "#ffffff" : inMonth ? "var(--ink-1)" : "var(--ink-4)",
                    border: !isSelected && isToday && !showScheduledRing ? "1px solid rgba(255,255,255,0.25)" : "1px solid transparent",
                  }}
                >
                  {day}
                </span>
                <div className="flex items-center justify-center gap-0.5" style={{ height: 6 }}>
                  {record?.type === "pt" && <Dot color="#2FD172" />}
                  {record?.type === "personal" && <Dot color={PERSONAL_DOT_COLOR} />}
                  {record?.type === "both" && (
                    <>
                      <Dot color="#2FD172" />
                      <Dot color={PERSONAL_DOT_COLOR} />
                    </>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* 선택 날짜 운동 기록 — 날짜 클릭 시 바로 연동되는 인라인 요약 카드.
            자세한 트레이너 메모·피드백은 "상세 보기"에서 모달로 확인 */}
        <div className="rounded-xl p-3.5 flex flex-col gap-2" style={{ background: "rgba(255,255,255,0.04)" }}>
          {hasSelectedRecord ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-cond font-semibold text-neutral-400 leading-none tabular-nums">
                  {formatKoreanDate(selectedDate)}
                  {selectedSessionNumber ? ` · PT ${selectedSessionNumber}회차` : ""}
                  {isSelectedScheduled && (
                    <span
                      className="text-[10px] font-cond font-bold px-1.5 py-0.5 rounded-full leading-none"
                      style={{ background: "rgba(47,209,114,0.12)", color: "#2FD172" }}
                    >
                      예정
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => setShowDetail(true)}
                  className="tap-haptic flex items-center gap-0.5 text-[11px] font-cond font-bold text-ink-2 shrink-0"
                >
                  상세 보기
                  <ChevronRight size={12} />
                </button>
              </div>
              {selectedSession?.title && (
                <p className="text-sm font-cond font-bold text-ink-0 leading-snug">{selectedSession.title}</p>
              )}
              {selectedRecords.length > 0 && (
                <p className="text-xs font-cond text-neutral-300 tabular-nums leading-relaxed">
                  {summarizeRecords(selectedRecords)}
                </p>
              )}
              {selectedPersonalLogs.length > 0 && (
                <p className="text-xs font-cond text-neutral-300 leading-relaxed">
                  <span className="font-bold" style={{ color: "#169C53" }}>개인운동</span>{" "}
                  · {selectedPersonalLogs.map((l) => l.workout_memo || l.exercise_name).join(" · ")}
                </p>
              )}
            </>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-cond text-neutral-400">
                {formatKoreanDate(selectedDate)} · 이 날은 운동 기록이 없어요
              </span>
              {isSelectedPastDate && (
                <button
                  type="button"
                  onClick={() => onRequestPersonalLog(selectedDate)}
                  className="tap-haptic shrink-0 text-[11px] font-cond font-bold"
                  style={{ color: "#2FD172" }}
                >
                  + 기록하기
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 상세 보기 모달 */}
      {showDetail && (
        <DayModal
          date={selectedDate}
          session={selectedSession}
          records={selectedRecords}
          personalLogs={selectedPersonalLogs}
          onClose={() => setShowDetail(false)}
          onRequestPersonalLog={(date) => {
            setShowDetail(false);
            onRequestPersonalLog(date);
          }}
        />
      )}
    </>
  );
}

function Dot({ color }: { color: string }) {
  return (
    <span
      className="rounded-full"
      style={{ width: 6, height: 6, background: color, boxShadow: `0 0 6px ${color}` }}
    />
  );
}

/* ─── 날짜 상세 모달("상세 보기" 클릭 시에만 열림) ──────────────────────── */
function DayModal({
  date,
  session,
  records,
  personalLogs,
  onClose,
  onRequestPersonalLog,
}: {
  date: string;
  session: Session | null;
  records: ExerciseRecord[];
  personalLogs: PersonalLog[];
  onClose: () => void;
  onRequestPersonalLog: (date: string) => void;
}) {
  const hasAnything = !!session || personalLogs.length > 0;
  const isPastDate = date < getTodayISO();
  // 아직 완료되지 않은(예정/결석) 수업은 "운동 기록"처럼 보이면 안 되므로 전체 라벨을 분기
  // lib/memberSession과 동일한 기준으로 "완료되지 않은 예정" 여부를 판정(결석/과거 미기록과는 구분)
  const isScheduledOrOpen = !!session && isScheduledSessionForMember(session, getTodayISO());

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{
        background: "rgba(0,0,0,0.7)",
        backdropFilter: "blur(8px)",
        WebkitBackdropFilter: "blur(8px)",
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="max-w-md w-full max-h-[85vh] overflow-y-auto p-6 anim-fade-slide flex flex-col gap-4 rounded-2xl"
        style={{
          background: "#1C1C1F",
          border: "1px solid rgba(255,255,255,0.08)",
          paddingBottom: "calc(20px + env(safe-area-inset-bottom))",
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-2 min-w-0">
            <p
              className="text-[10px] font-cond font-bold tracking-wide-2 leading-none uppercase"
              style={{ color: isScheduledOrOpen ? "var(--info)" : "#2FD172" }}
            >
              {isScheduledOrOpen ? "예정 운동" : "운동 기록"}
            </p>
            <h3 className="font-display text-2xl text-ink-0 tracking-wider leading-none">
              {formatKoreanDate(date)}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="tap-haptic w-11 h-11 rounded-full bg-pt-2 hover:bg-pt-4 flex items-center justify-center text-ink-2 shrink-0"
          >
            <X size={16} />
          </button>
        </div>

        {!hasAnything ? (
          <div className="py-10 text-center flex flex-col gap-3">
            <p className="text-ink-3 font-cond text-sm">
              이 날짜에는 운동 기록이 없습니다
            </p>
          </div>
        ) : (
          <>
            {session && (
              <>
                {/* Session info — 박스 없이 플랫하게, 상태 배지로 완료/예정/결석만 또렷하게 구분 */}
                <div className="flex flex-col gap-2">
                  {session.title && (
                    <h4 className="font-display text-lg text-ink-0 tracking-wider leading-none">
                      {session.title}
                    </h4>
                  )}
                  <div className="flex items-center gap-3 text-xs text-ink-2 font-cond leading-none">
                    {session.time && (
                      <span className="flex items-center gap-1.5">
                        <Clock size={12} />
                        {session.time}
                      </span>
                    )}
                    {session.session_number && (
                      <>
                        <span className="text-ink-4">·</span>
                        <span className="tabular-nums">Session {session.session_number}</span>
                      </>
                    )}
                    <span className="text-ink-4">·</span>
                    <span
                      className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                      style={
                        session.status === "completed"
                          ? { background: "rgba(47,209,114,0.12)", color: "#2FD172" }
                          : session.status === "cancelled"
                          ? { background: "var(--pt-2)", color: "var(--ink-3)" }
                          : { background: "rgba(68,136,255,0.12)", color: "var(--info)" }
                      }
                    >
                      {session.status === "completed"
                        ? "완료"
                        : session.status === "cancelled"
                        ? "결석"
                        : "예정"}
                    </span>
                  </div>
                </div>

                {/* Trainer note */}
                {session.trainer_note && (
                  <div
                    className="rounded-2xl p-5 border flex flex-col gap-2"
                    style={{
                      background: "rgba(68,136,255,0.06)",
                      borderColor: "rgba(68,136,255,0.25)",
                    }}
                  >
                    <p className="text-[10px] text-info font-cond font-bold tracking-wider leading-none uppercase">
                      트레이너 메모
                    </p>
                    <p className="text-sm text-ink-1 leading-relaxed">
                      {session.trainer_note}
                    </p>
                  </div>
                )}

                {/* Exercise records — 완료면 실제 운동 기록, 예정/결석이면 종목명만(목표 수치가 없으면 "0세트×0회" 같은 허수 표기 없이 숨김) */}
                {records.length > 0 && (
                  <div className="flex flex-col gap-2">
                    <p className="text-[10px] font-cond font-bold text-ink-2 tracking-wider leading-none uppercase flex items-center gap-1.5">
                      <Dumbbell size={12} />
                      {isScheduledOrOpen ? "예정 종목" : "운동 기록"}
                    </p>
                    <div className="rounded-xl overflow-hidden divide-y divide-white/[0.06] bg-pt-2">
                      {records.map((r) => {
                        const spec = r.description || formatCompactSpec({ weightKg: r.weight, reps: r.reps, sets: r.sets });
                        return (
                          <div key={r.id} className="flex items-center justify-between gap-3 px-4 py-3">
                            <span className="font-cond font-bold text-ink-0 text-sm truncate">
                              {r.exercise_name}
                            </span>
                            {spec && (
                              <span className="text-xs text-ink-2 font-cond shrink-0 tabular-nums">
                                {spec}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Feedback */}
                {session.feedback && (
                  <div
                    className="rounded-2xl p-5 border flex flex-col gap-2"
                    style={{
                      background:
                        "linear-gradient(135deg, rgba(47,209,114,0.08) 0%, transparent 100%)",
                      borderColor: "rgba(47,209,114,0.3)",
                    }}
                  >
                    <p className="text-[10px] font-cond font-bold tracking-wider leading-none uppercase" style={{ color: "#2FD172" }}>
                      피드백
                    </p>
                    <p className="text-sm text-ink-1 leading-relaxed">
                      {session.feedback}
                    </p>
                  </div>
                )}
              </>
            )}

            {/* 개인 운동 기록 */}
            {personalLogs.length > 0 && (
              <div className="flex flex-col gap-2">
                <p className="text-[10px] font-cond font-bold text-ink-2 tracking-wider leading-none uppercase flex items-center gap-1.5">
                  <Activity size={12} />
                  개인 운동 기록
                </p>
                {personalLogs.map((l) => (
                  <div key={l.id} className="bg-pt-2 rounded-xl p-4 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-cond font-bold text-ink-0 text-sm">
                        {l.exercise_name}
                      </span>
                      <span className="text-xs text-ink-2 font-cond shrink-0 tabular-nums">
                        {l.sets ?? 0}세트 × {l.reps ?? 0}회
                      </span>
                    </div>
                    {l.workout_memo && (
                      <p className="text-xs text-ink-3 font-cond">{l.workout_memo}</p>
                    )}
                    {l.memo && (
                      <p className="text-xs text-ink-3 font-cond leading-relaxed">{l.memo}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {isPastDate && (
          <button
            onClick={() => onRequestPersonalLog(date)}
            className={modalCtaClass(false, "w-full")}
            style={{ height: 48, boxShadow: "0 8px 24px rgba(22,156,83,0.28), inset 0 1px 0 rgba(255,255,255,0.22)" }}
          >
            + 이 날의 개인 운동 기록하기
          </button>
        )}
      </div>
    </div>
  );
}
