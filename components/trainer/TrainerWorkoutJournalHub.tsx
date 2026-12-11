"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronDown, ChevronUp, Plus, Search, Trash2, X } from "lucide-react";
import type { Session, ExerciseRecord } from "@/lib/types";
import { formatShortKoreanDate } from "@/lib/utils";
import { formatCompactSpec } from "@/lib/parseSetSequence";
import { findNextSessionIdWithTime, isUpcomingAtNow } from "@/lib/memberSession";

/* 같은 회원의 과거 완료 회차 중, 현재 회차보다 이전(날짜 또는 같은 날짜면 회차 번호)이면서
   같은 종목명을 가진 가장 최근 기록을 찾는다 — 종목 옆에 "직전 기록"을 가볍게 보여주기 위함 */
function findPreviousExerciseRecord(
  exerciseName: string,
  currentSession: Session,
  sessions: Session[],
  recordsBySession: Record<string, ExerciseRecord[]>,
  sessionNumberMap: Record<string, number>
): ExerciseRecord | null {
  const currentNum = sessionNumberMap[currentSession.id] ?? 0;
  const priorDesc = sessions
    .filter((s) => {
      if (s.id === currentSession.id || s.status !== "completed") return false;
      if (s.date !== currentSession.date) return s.date < currentSession.date;
      return (sessionNumberMap[s.id] ?? 0) < currentNum;
    })
    .sort((a, b) => b.date.localeCompare(a.date) || (sessionNumberMap[b.id] ?? 0) - (sessionNumberMap[a.id] ?? 0));
  for (const s of priorDesc) {
    const match = (recordsBySession[s.id] ?? []).find((r) => r.exercise_name === exerciseName);
    if (match) return match;
  }
  return null;
}

interface Props {
  // 완료(completed) + 예정(scheduled) 전체 — 카드별로 상태 뱃지(다음 수업/예정/완료/미기록)를 직접
  // 분기해서 보여주므로 호출 쪽에서 미리 필터링하지 않아도 된다(결석/cancelled는 다루지 않음)
  sessions: Session[];
  recordsBySession: Record<string, ExerciseRecord[]>;
  // 완료+예정 전체에 걸쳐 TrainerJournalSection이 buildSessionNumberMap으로 한 번만 계산해 공유하는
  // 회차 번호 맵 — session_number가 비어 있어도 "?회차" 대신 날짜순으로 채워진 번호를 보여줌
  sessionNumberMap: Record<string, number>;
  onCreateNew: () => void;
  onEditSession: (s: Session) => void;
  onDeleteSession: (s: Session) => Promise<void> | void;
}

type MonthFilterMode = "this_month" | "last_month" | "all";

function getMonthKey(dateStr: string): string {
  return dateStr.slice(0, 7);
}

function getRelativeMonthKey(offsetMonths: number, baseDate = new Date()): string {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth() + offsetMonths, 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

/* "YYYY-MM-DD"/"MM-DD"/"M월 D일" 형태로 날짜를 직접 입력해도 매칭되게 — 검색창에서
   키워드 대신 날짜를 쳐도 바로 찾아지도록 연결 */
function matchesDateToken(dateStr: string, rawQuery: string): boolean {
  const q = rawQuery.trim();
  if (!q) return false;
  if (dateStr === q || dateStr.slice(5) === q) return true;
  const monthDay = q.match(/^(\d{1,2})\s*월\s*(\d{1,2})\s*일?$/);
  if (monthDay) {
    return Number(dateStr.slice(5, 7)) === Number(monthDay[1]) && Number(dateStr.slice(8, 10)) === Number(monthDay[2]);
  }
  return dateStr.includes(q);
}

function matchesKeyword(session: Session, records: ExerciseRecord[], rawQuery: string): boolean {
  const q = rawQuery.trim();
  if (!q) return true;
  const lower = q.toLowerCase();
  const titleMatch = (session.title || "").toLowerCase().includes(lower);
  const itemMatch = records.some((r) => r.exercise_name.toLowerCase().includes(lower));
  const dateMatch = matchesDateToken(session.date, q);
  return titleMatch || itemMatch || dateMatch;
}

/* 관리자 운동일지 허브 — 다가오는 수업 중 가장 가까운 1건만 "다음 수업"으로 최상단에 올리고,
   나머지 다가오는 수업은 그 아래 날짜 오름차순으로 "예정" 뱃지로 이어진다. 그 외(오늘 이전
   날짜거나 이미 완료 처리된 것)는 전부 "과거" 묶음으로 최신 날짜순(동일 날짜면 회차 내림차순)
   정렬하고, 실제 기록된 종목이 있으면 "완료", 없으면 "미기록"으로 구분한다. 월별 필터·날짜
   스트립·날짜 피커·제목/종목/날짜 키워드 검색으로 원하는 회차를 빠르게 찾고, 종목별 상세(점수)
   와 세션 공통 피드백(공개)·특이사항(비공개, 테스트 메모 포함)·근육 케어(비공개)를 펼쳐 확인.
   삭제는 기록된 종목이 있으면 바텀시트로 한 번 더 확인하고, 빈 일정(0종목)은 즉시 숨기고
   3.5초간 되돌리기 토스트를 띄운 뒤 실제로 지운다(결석/cancelled 회차는 다루지 않음) */
export function TrainerWorkoutJournalHub({
  sessions,
  recordsBySession,
  sessionNumberMap,
  onCreateNew,
  onEditSession,
  onDeleteSession,
}: Props) {
  const [monthMode, setMonthMode] = useState<MonthFilterMode>("all");
  const [customMonth, setCustomMonth] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  // 삭제 — 종목이 1개 이상 있으면 바텀시트로 확인, 0개면 즉시 숨기고 되돌리기 토스트
  const [deleteTarget, setDeleteTarget] = useState<Session | null>(null);
  const [deletingTarget, setDeletingTarget] = useState(false);
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const [undoToast, setUndoToast] = useState<{ session: Session; timerId: ReturnType<typeof setTimeout> } | null>(null);

  const relevantSessions = useMemo(() => sessions.filter((s) => s.status !== "cancelled"), [sessions]);

  // 렌더마다 새로 계산해 "당일 수업 시작 시각이 지났는지"가 항상 최신 시각 기준으로 반영되게 함.
  // 1차 분류 — 다가오는 수업(날짜 오름차순) / 과거·완료 묶음(최신순). lib/memberSession의
  // isUpcomingAtNow로 날짜뿐 아니라 당일 수업의 시작 시간(time)까지 반영해, 시작 전인데 실수로
  // completed로 찍힌 당일 수업도 "다가오는 수업"으로 올바르게 분류되게 한다(14시 수업이면
  // 14시 전까지는 status와 무관하게 예정으로 간주)
  const now = new Date();
  const upcomingAsc = relevantSessions
    .filter((s) => isUpcomingAtNow(s, now))
    .sort((a, b) => a.date.localeCompare(b.date));
  const past = relevantSessions.filter((s) => !isUpcomingAtNow(s, now));
  const pastDesc = [...past].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return (sessionNumberMap[b.id] ?? 0) - (sessionNumberMap[a.id] ?? 0);
  });
  const sortedAll = [...upcomingAsc, ...pastDesc];

  const immediateNextId = findNextSessionIdWithTime(relevantSessions, now);

  // 최상단(다음 수업, 없으면 가장 최근 완료 회차)은 기본으로 펼쳐두고 나머지는 접힌 채 시작
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(() => {
    const top = sortedAll[0];
    return top ? { [top.id]: true } : {};
  });
  // 최상단 회차 id를 추적 — "새 운동일지"로 새 회차가 추가되면 그 회차만 추가로 펼쳐준다
  const topIdRef = useRef<string | null>(sortedAll[0]?.id ?? null);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  // 최상단 회차가 바뀌면(새 운동일지 저장, 예정 회차 추가 등) 기존에 펼쳐둔 회차는 그대로 두고 새 최상단 회차만 추가로 펼침
  useEffect(() => {
    const newTopId = sortedAll[0]?.id ?? null;
    if (newTopId && newTopId !== topIdRef.current) {
      setExpandedIds((prev) => ({ ...prev, [newTopId]: true }));
      topIdRef.current = newTopId;
    }
  }, [sortedAll]);

  const thisMonthKey = getRelativeMonthKey(0);
  const lastMonthKey = getRelativeMonthKey(-1);
  const activeMonthKey = customMonth ?? (monthMode === "last_month" ? lastMonthKey : thisMonthKey);

  const availableMonths = useMemo(() => {
    const set = new Set<string>([thisMonthKey, lastMonthKey]);
    sortedAll.forEach((s) => { if (s.date.length >= 7) set.add(getMonthKey(s.date)); });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [sortedAll, thisMonthKey, lastMonthKey]);

  // 2차: 월별 필터
  const monthFilteredSessions = useMemo(() => {
    if (monthMode === "all") return sortedAll;
    return sortedAll.filter((s) => getMonthKey(s.date) === activeMonthKey);
  }, [sortedAll, monthMode, activeMonthKey]);

  // 해당 월의 기록 날짜 목록 — 빠른 선택 스트립용
  const datesInMonth = useMemo(() => {
    return Array.from(new Set<string>(monthFilteredSessions.map((s) => s.date))).sort((a, b) => b.localeCompare(a));
  }, [monthFilteredSessions]);

  // 3차: 날짜 선택 + 제목/종목/날짜 키워드 검색 + 삭제로 즉시 숨긴 항목 제외
  const visibleSessions = useMemo(() => {
    const base = selectedDate ? monthFilteredSessions.filter((s) => s.date === selectedDate) : monthFilteredSessions;
    const notHidden = base.filter((s) => !hiddenIds.includes(s.id));
    if (!normalizedQuery) return notHidden;
    return notHidden.filter((s) => matchesKeyword(s, recordsBySession[s.id] ?? [], normalizedQuery));
  }, [monthFilteredSessions, selectedDate, normalizedQuery, recordsBySession, hiddenIds]);

  // 현재 필터 범위에 검색 결과가 없을 때 전체 기간 매칭 건수 안내용
  const allTimeMatchCount = useMemo(() => {
    if (!normalizedQuery) return 0;
    return sortedAll.filter((s) => matchesKeyword(s, recordsBySession[s.id] ?? [], normalizedQuery)).length;
  }, [sortedAll, normalizedQuery, recordsBySession]);

  // 키워드 검색 또는 날짜 선택(피커/칩) 시 매칭된 회차는 자동으로 펼쳐서 바로 확인할 수 있게 함
  useEffect(() => {
    if (!normalizedQuery && !selectedDate) return;
    setExpandedIds((prev) => {
      const next = { ...prev };
      visibleSessions.forEach((s) => { next[s.id] = true; });
      return next;
    });
  }, [normalizedQuery, selectedDate, visibleSessions]);

  const toggleExpand = (id: string) => setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));

  const handleSelectMonthMode = (mode: MonthFilterMode) => {
    setMonthMode(mode);
    setCustomMonth(null);
    setSelectedDate(null);
  };

  // 날짜 피커로 날짜를 직접 고르면 현재 월 필터와 무관하게 그 날짜를 바로 찾아 보여줌
  const handlePickDate = (value: string) => {
    if (!value) return;
    setMonthMode("all");
    setCustomMonth(null);
    setSelectedDate(value);
  };

  // 휴지통 탭 — 종목이 있으면 바텀시트 확인, 없으면 즉시 숨김 + 되돌리기 토스트(3.5초 뒤 실제 삭제)
  const handleDeleteClick = (s: Session) => {
    const exerciseCount = (recordsBySession[s.id] ?? []).length;
    if (exerciseCount > 0) {
      setDeleteTarget(s);
      return;
    }

    if (undoToast) {
      clearTimeout(undoToast.timerId);
      void onDeleteSession(undoToast.session);
    }

    setHiddenIds((prev) => [...prev, s.id]);
    const timerId = setTimeout(() => {
      void onDeleteSession(s);
      setUndoToast(null);
    }, 3500);
    setUndoToast({ session: s, timerId });
  };

  const handleUndoDelete = () => {
    if (!undoToast) return;
    clearTimeout(undoToast.timerId);
    setHiddenIds((prev) => prev.filter((id) => id !== undoToast.session.id));
    setUndoToast(null);
  };

  const handleConfirmBottomSheetDelete = async () => {
    if (!deleteTarget || deletingTarget) return;
    setDeletingTarget(true);
    try {
      await onDeleteSession(deleteTarget);
    } finally {
      setDeletingTarget(false);
      setDeleteTarget(null);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      {/* 상단 액션 바 — 새 운동일지 작성 */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onCreateNew}
          className="tap-haptic flex items-center gap-1 px-3 py-1.5 rounded-full font-cond font-bold text-[11px] leading-none"
          style={{ background: "var(--pt-2)", color: "var(--volt)" }}
        >
          <Plus size={12} strokeWidth={3} /> 새 운동일지
        </button>
        <span className="font-cond text-xs tabular-nums text-ink-3">{visibleSessions.length}건</span>
      </div>

      {/* 프로그램 제목 · 종목명 · 날짜 키워드 검색 */}
      <div className="relative flex items-center gap-2 rounded-2xl px-3.5 py-2" style={{ background: "var(--pt-2)" }}>
        <Search size={14} className="text-ink-3 shrink-0" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="제목·종목명·날짜 검색 (예: 하체, 스쿼트, 12월 8일)"
          className="min-w-0 flex-1 bg-transparent text-xs font-cond text-ink-0 placeholder:text-ink-4 outline-none"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery("")}
            aria-label="검색어 지우기"
            className="tap-haptic shrink-0 flex items-center justify-center rounded-full text-ink-3 hover:text-ink-0 hover:bg-white/10"
            style={{ width: 20, height: 20 }}
          >
            <X size={12} />
          </button>
        )}
      </div>

      {/* 월별 필터 바 */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl p-1.5" style={{ background: "var(--pt-2)" }}>
        <div className="flex items-center gap-1">
          {([
            ["this_month", "이번 달"],
            ["last_month", "저번 달"],
            ["all", "전체"],
          ] as [MonthFilterMode, string][]).map(([key, label]) => {
            const active = monthMode === key && (key === "all" || customMonth === null);
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleSelectMonthMode(key)}
                className="tap-haptic rounded-xl px-3 py-1.5 text-xs font-cond font-bold transition-colors"
                style={active ? { background: "var(--ink-0)", color: "var(--pt-0)" } : { color: "var(--ink-3)" }}
              >
                {label}
              </button>
            );
          })}
        </div>

        {monthMode !== "all" && (
          <select
            value={activeMonthKey}
            onChange={(e) => {
              const picked = e.target.value;
              setSelectedDate(null);
              if (picked === thisMonthKey) { setMonthMode("this_month"); setCustomMonth(null); }
              else if (picked === lastMonthKey) { setMonthMode("last_month"); setCustomMonth(null); }
              else { setCustomMonth(picked); }
            }}
            className="rounded-xl font-cond text-xs tabular-nums text-ink-0 outline-none px-2.5 py-1.5"
            style={{ background: "var(--pt-1)" }}
          >
            {availableMonths.map((ym) => (
              <option key={ym} value={ym}>{ym}</option>
            ))}
          </select>
        )}
      </div>

      {/* 기록 날짜 빠른 선택 스트립 — 맨 앞에 날짜를 직접 골라 바로 찾는 피커를 둔다 */}
      {datesInMonth.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" }}>
          <label
            className="tap-haptic relative shrink-0 flex items-center justify-center rounded-xl text-ink-3"
            style={{ width: 34, height: 30, background: "var(--pt-2)" }}
          >
            <CalendarDays size={14} />
            <input
              type="date"
              value={selectedDate ?? ""}
              onChange={(e) => handlePickDate(e.target.value)}
              aria-label="날짜로 검색"
              className="absolute inset-0 opacity-0 cursor-pointer"
              style={{ colorScheme: "dark" }}
            />
          </label>
          <button
            type="button"
            onClick={() => setSelectedDate(null)}
            className="tap-haptic shrink-0 rounded-xl px-2.5 py-1.5 text-xs font-cond font-bold tabular-nums transition-colors"
            style={selectedDate === null ? { background: "var(--ink-0)", color: "var(--pt-0)" } : { background: "var(--pt-2)", color: "var(--ink-3)" }}
          >
            전체 날짜
          </button>
          {datesInMonth.map((d) => {
            const active = selectedDate === d;
            return (
              <button
                key={d}
                type="button"
                onClick={() => setSelectedDate(active ? null : d)}
                className="tap-haptic shrink-0 rounded-xl px-2.5 py-1.5 text-xs font-cond font-bold tabular-nums transition-colors"
                style={active ? { background: "var(--ink-0)", color: "var(--pt-0)" } : { background: "var(--pt-2)", color: "var(--ink-3)" }}
              >
                {d.slice(5)}
              </button>
            );
          })}
        </div>
      )}

      {/* 회차별 운동일지 리스트 */}
      {visibleSessions.length === 0 ? (
        <div className="rounded-2xl flex flex-col items-center gap-2 py-9 text-center" style={{ background: "var(--pt-2)" }}>
          <p className="text-ink-3 font-cond text-sm">
            {normalizedQuery ? `"${searchQuery.trim()}" 키워드에 맞는 운동일지가 없습니다` : "선택한 기간에 등록된 운동일지가 없습니다"}
          </p>
          {normalizedQuery && monthMode !== "all" && allTimeMatchCount > 0 && (
            <button
              type="button"
              onClick={() => { setMonthMode("all"); setCustomMonth(null); setSelectedDate(null); }}
              className="tap-haptic rounded-xl px-3 py-1.5 text-xs font-cond font-bold text-volt"
              style={{ background: "rgba(211,255,82,0.12)" }}
            >
              전체 기간에서 {allTimeMatchCount}건 보기
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {visibleSessions.map((s) => {
            const isExpanded = !!expandedIds[s.id];
            const records = recordsBySession[s.id] ?? [];
            const isImmediateNext = s.id === immediateNextId;
            // 짧은 뱃지로만 상태 구분 — 다음 수업(가장 가까운 미완료 예정 1건)/예정(나머지 예정)/
            // 완료(과거·실제 기록 있음)/미기록(과거·기록 없음)
            const badge = isImmediateNext
              ? { label: "다음 수업", bg: "rgba(211,255,82,0.15)", color: "var(--volt)" }
              : isUpcomingAtNow(s, now)
              ? { label: "예정", bg: "rgba(68,136,255,0.12)", color: "var(--info)" }
              : records.length > 0
              ? { label: "완료", bg: "var(--pt-4)", color: "var(--ink-3)" }
              : { label: "미기록", bg: "rgba(142,142,147,0.15)", color: "#8E8E93" };

            return (
              <article
                key={s.id}
                className="rounded-2xl p-3.5"
                style={{ background: "#141414", border: isImmediateNext ? "1px solid rgba(211,255,82,0.4)" : "1px solid rgba(255,255,255,0.06)" }}
              >
                {/* 접힌 상태 헤더 — 제목 영역 전체를 탭하면 펼침/접기(오터치 방지를 위해
                    수정·삭제는 분리된 영역에 여유 간격을 두고 배치) */}
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => toggleExpand(s.id)}
                    aria-label={isExpanded ? "종목 접기" : "종목 펼치기"}
                    className="tap-haptic min-w-0 flex-1 flex items-start gap-2 text-left"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className="rounded-full px-1.5 py-[3px] text-[9px] font-cond font-bold leading-none whitespace-nowrap shrink-0"
                          style={{ background: badge.bg, color: badge.color }}
                        >
                          {badge.label}
                        </span>
                        <span className="font-cond text-xs font-bold tabular-nums leading-none text-volt shrink-0">{sessionNumberMap[s.id] ?? "?"}회차</span>
                        <span className="font-cond text-xs tabular-nums leading-none text-ink-3 truncate">
                          {formatShortKoreanDate(s.date)}
                          {s.time ? ` · ${s.time}` : ""}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-cond font-semibold text-ink-0">{s.title || "운동 프로그램"}</p>
                        <span className="shrink-0 text-xs font-cond text-ink-3 tabular-nums">{records.length}종목</span>
                      </div>
                    </div>
                    <span className="shrink-0 mt-0.5 text-ink-3">
                      {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </span>
                  </button>

                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => onEditSession(s)}
                      className="tap-haptic shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-cond font-bold text-ink-1 hover:text-volt transition-colors"
                      style={{ background: "var(--pt-2)" }}
                    >
                      수정
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteClick(s)}
                      aria-label="삭제"
                      className="tap-haptic flex h-8 w-8 items-center justify-center rounded-lg text-ink-4 hover:bg-white/10 hover:text-danger"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {/* 펼쳤을 때: 전체 상세 */}
                {isExpanded && (
                  <div className="mt-3 flex flex-col gap-2.5 pt-3 anim-fade-slide" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                    {/* 세션 공통 피드백(공개) / 특이사항(비공개, 테스트 메모 포함) / 근육 케어(비공개) — 있을 때만 */}
                    {s.feedback && (
                      <p className="text-xs font-cond text-ink-1">
                        <span className="text-volt font-bold">피드백(공개)</span> {s.feedback}
                      </p>
                    )}
                    {s.private_note && (
                      <p className="text-xs font-cond text-ink-3">
                        <span className="text-ink-2 font-bold">특이사항(비공개)</span> {s.private_note}
                      </p>
                    )}
                    {s.care_note && (
                      <p className="text-xs font-cond text-ink-3">
                        <span className="text-ink-2 font-bold">근육 케어(비공개)</span> {s.care_note}
                      </p>
                    )}

                    {/* 종목별 상세 — 개별 박스 대신 하나의 리스트 컨테이너 + 구분선으로 압축 */}
                    {records.length === 0 ? (
                      <p className="text-xs font-cond text-ink-4 text-center py-2">기록된 종목이 없습니다</p>
                    ) : (
                      <div className="rounded-xl px-3.5 py-2.5 flex flex-col gap-2" style={{ background: "var(--pt-2)" }}>
                        {records.map((r, i) => {
                          const isMatchedItem = !!normalizedQuery && r.exercise_name.toLowerCase().includes(normalizedQuery);
                          const spec = r.description || formatCompactSpec({ weightKg: r.weight, reps: r.reps, sets: r.sets });
                          const prev = findPreviousExerciseRecord(r.exercise_name, s, sessions, recordsBySession, sessionNumberMap);
                          const prevSpec = prev
                            ? prev.description || formatCompactSpec({ weightKg: prev.weight, reps: prev.reps, sets: prev.sets })
                            : null;
                          return (
                            <div key={r.id} className="flex flex-col gap-0.5">
                              <div className="flex items-center justify-between gap-2">
                                <p
                                  className="min-w-0 flex-1 truncate text-sm font-cond font-bold"
                                  style={{ color: isMatchedItem ? "var(--volt)" : "var(--ink-1)" }}
                                >
                                  {i + 1}. {r.exercise_name}
                                </p>
                                <div className="flex items-center gap-2 shrink-0">
                                  {spec && (
                                    <span className="font-cond text-xs tabular-nums text-ink-2">{spec}</span>
                                  )}
                                  {r.score != null && (
                                    <span className="font-mono-num text-sm font-bold tabular-nums text-volt">{r.score}점</span>
                                  )}
                                </div>
                              </div>
                              {prevSpec && (
                                <p className="pl-0 text-[10px] font-cond tabular-nums text-ink-4">직전 {prevSpec}</p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* 삭제 바텀시트 — 종목이 1개 이상 기록된 회차를 지울 때만 한 번 더 확인 */}
      {deleteTarget && (
        <DeleteConfirmSheet
          session={deleteTarget}
          sessionNumber={sessionNumberMap[deleteTarget.id] ?? "?"}
          exerciseCount={(recordsBySession[deleteTarget.id] ?? []).length}
          deleting={deletingTarget}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleConfirmBottomSheetDelete}
        />
      )}

      {/* 빈 일정(0종목) 즉시 삭제 되돌리기 토스트 — 3.5초 뒤 실제 DB 삭제 */}
      {undoToast && (
        <UndoToast sessionNumber={sessionNumberMap[undoToast.session.id] ?? "?"} onUndo={handleUndoDelete} />
      )}
    </div>
  );
}

/* 토스 스타일 다크 바텀시트 — 기록된 종목이 있는 회차를 지울 때만 한 번 더 확인시킨다 */
function DeleteConfirmSheet({
  session,
  sessionNumber,
  exerciseCount,
  deleting,
  onCancel,
  onConfirm,
}: {
  session: Session;
  sessionNumber: number | string;
  exerciseCount: number;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center"
      style={{ background: "rgba(0,0,0,0.6)" }}
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md rounded-t-3xl p-5 anim-fade-slide"
        style={{ background: "#19191F", paddingBottom: "calc(20px + env(safe-area-inset-bottom))" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-4 rounded-full" style={{ width: 40, height: 4, background: "var(--pt-5)" }} />
        <h3 className="font-cond font-bold text-ink-0 leading-snug" style={{ fontSize: 17 }}>
          {sessionNumber}회차 ({formatShortKoreanDate(session.date)}) 일지를 삭제할까요?
        </h3>
        <p className="mt-2 text-sm font-cond text-ink-3 leading-relaxed">
          기록된 {exerciseCount}개 종목의 세트와 무게 데이터가 모두 삭제되며, 삭제 후에는 복구할 수 없어요.
        </p>
        <div className="mt-6 flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="tap-haptic flex-1 rounded-xl py-3.5 text-sm font-cond font-bold text-ink-0"
            style={{ background: "#2C2C35" }}
          >
            닫기
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={onConfirm}
            className="tap-haptic flex-1 rounded-xl py-3.5 text-sm font-cond font-bold text-white disabled:opacity-60"
            style={{ background: "#F04452" }}
          >
            {deleting ? "삭제 중..." : "삭제하기"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* 빈 일정(0종목) 삭제용 되돌리기 토스트 — 하단 탭바 위에 떠서 3.5초간 유지된다 */
function UndoToast({ sessionNumber, onUndo }: { sessionNumber: number | string; onUndo: () => void }) {
  return (
    <div
      className="fixed left-1/2 z-50 flex w-[calc(100%-32px)] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-2xl px-4 py-3.5 anim-fade-slide"
      style={{
        bottom: "calc(124px + env(safe-area-inset-bottom))",
        background: "#19191F",
        border: "1px solid rgba(255,255,255,0.08)",
        boxShadow: "0 12px 32px rgba(0,0,0,0.4)",
      }}
    >
      <span className="font-cond text-sm text-ink-0">{sessionNumber}회차 빈 일정을 삭제했어요</span>
      <button type="button" onClick={onUndo} className="tap-haptic shrink-0 font-cond font-bold text-sm" style={{ color: "var(--volt)" }}>
        되돌리기
      </button>
    </div>
  );
}
