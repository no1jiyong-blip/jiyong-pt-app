"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronDown, ChevronUp, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import type { Session, ExerciseRecord } from "@/lib/types";
import { formatShortKoreanDate, getTodayISO } from "@/lib/utils";
import { formatCompactSpec } from "@/lib/parseSetSequence";
import { isActuallyCompletedSession } from "@/lib/memberSession";

interface Props {
  // 완료(completed) + 예정(scheduled) 전체 — 카드별로 상태 뱃지(직전 수업/예정/완료)를 직접 분기해서
  // 보여주므로 호출 쪽에서 미리 필터링하지 않아도 된다(결석/cancelled는 이 화면에서 다루지 않음)
  sessions: Session[];
  recordsBySession: Record<string, ExerciseRecord[]>;
  // 완료+예정 전체에 걸쳐 TrainerJournalSection이 buildSessionNumberMap으로 한 번만 계산해 공유하는
  // 회차 번호 맵 — session_number가 비어 있어도 "?회차" 대신 날짜순으로 채워진 번호를 보여줌
  sessionNumberMap: Record<string, number>;
  onCreateNew: () => void;
  onImportFromLatest: () => void;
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

const sortCompletedDesc = (list: Session[]) =>
  [...list].sort((a, b) =>
    a.date === b.date ? (b.session_number ?? 0) - (a.session_number ?? 0) : b.date.localeCompare(a.date)
  );

/* 관리자 운동일지 허브 — 완료+예정 전체를 한 화면에서, 카드 상단의 짧은 뱃지(직전 수업/예정/완료)
   로만 상태를 구분해 보여준다. 완료/예정 판정은 raw status 컬럼을 그대로 믿지 않고
   lib/memberSession의 isActuallyCompletedSession(날짜 + 실제 종목 기록 존재 여부)으로 다시
   계산해, 미래인데 completed로 남아있거나 과거인데 scheduled로 남아있어 뱃지가 뒤집히는
   문제를 방어한다. 예정 회차는 날짜 오름차순으로 먼저, 완료 회차는 최신순으로 그 아래에
   자연스럽게 이어진다. 월별 필터·날짜 스트립·날짜 피커·제목/종목/날짜 키워드 검색으로 원하는
   회차를 빠르게 찾고, 종목별 상세(점수)와 세션 공통 피드백(공개)·특이사항(비공개, 테스트 메모
   포함)·근육 케어(비공개)를 펼쳐 확인. 새 운동일지 작성·직전 회차 불러오기·수정·삭제를 한
   화면에서 처리(결석/cancelled 회차는 다루지 않음) */
export function TrainerWorkoutJournalHub({
  sessions,
  recordsBySession,
  sessionNumberMap,
  onCreateNew,
  onImportFromLatest,
  onEditSession,
  onDeleteSession,
}: Props) {
  const today = getTodayISO();
  const [monthMode, setMonthMode] = useState<MonthFilterMode>("all");
  const [customMonth, setCustomMonth] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const hasRecords = (id: string) => (recordsBySession[id] ?? []).length > 0;
  const isCompleted = (s: Session) => isActuallyCompletedSession(s, hasRecords(s.id), today);

  const buildOrdered = (list: Session[]) => {
    const relevant = list.filter((s) => s.status !== "cancelled");
    const scheduledAsc = relevant
      .filter((s) => !isCompleted(s))
      .sort((a, b) => a.date.localeCompare(b.date));
    const completedDesc = sortCompletedDesc(relevant.filter((s) => isCompleted(s)));
    return [...scheduledAsc, ...completedDesc];
  };

  // 최상단(가장 가까운 예정 회차, 없으면 가장 최근 완료 회차)은 기본으로 펼쳐두고 나머지는 접힌 채 시작
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(() => {
    const top = buildOrdered(sessions)[0];
    return top ? { [top.id]: true } : {};
  });
  // 최상단 회차 id를 추적 — "새 운동일지"/"직전 불러오기"로 새 회차가 추가되면 그 회차만 추가로 펼쳐준다
  const topIdRef = useRef<string | null>(buildOrdered(sessions)[0]?.id ?? null);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  // "직전 수업" — 오늘 이후(포함) 미완료 예정 회차 중 가장 빠른 날짜 1건. 완료된 회차는 절대
  // 해당되지 않음(날짜만 보고 고르므로 raw status가 어긋나 있어도 완료 회차는 섞이지 않음)
  const immediateNextId = useMemo(() => {
    const upcoming = sessions
      .filter((s) => s.status !== "cancelled" && s.date >= today && !isCompleted(s))
      .sort((a, b) => a.date.localeCompare(b.date));
    return upcoming[0]?.id ?? null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessions, recordsBySession, today]);

  // 예정은 날짜 오름차순(가장 가까운 것부터), 완료는 최신순 — 두 블록이 하나의 리스트로 이어짐
  const sortedAll = useMemo(() => buildOrdered(sessions), [sessions]);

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

  // 1차: 월별 필터
  const monthFilteredSessions = useMemo(() => {
    if (monthMode === "all") return sortedAll;
    return sortedAll.filter((s) => getMonthKey(s.date) === activeMonthKey);
  }, [sortedAll, monthMode, activeMonthKey]);

  // 해당 월의 기록 날짜 목록 — 빠른 선택 스트립용
  const datesInMonth = useMemo(() => {
    return Array.from(new Set<string>(monthFilteredSessions.map((s) => s.date))).sort((a, b) => b.localeCompare(a));
  }, [monthFilteredSessions]);

  // 2차: 날짜 선택 + 제목/종목 키워드 검색
  const visibleSessions = useMemo(() => {
    const base = selectedDate ? monthFilteredSessions.filter((s) => s.date === selectedDate) : monthFilteredSessions;
    if (!normalizedQuery) return base;
    return base.filter((s) => matchesKeyword(s, recordsBySession[s.id] ?? [], normalizedQuery));
  }, [monthFilteredSessions, selectedDate, normalizedQuery, recordsBySession]);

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

  // "직전 회차 불러오기" 버튼의 대상 — 실제로 수행된(기록이 있는) 가장 최근 완료 회차.
  // 날짜가 미래인데 completed로 잘못 남은 건은 isCompleted가 false를 반환하므로 섞이지 않음
  const latestCompleted = useMemo(
    () => sortCompletedDesc(sessions.filter((s) => s.status !== "cancelled" && isCompleted(s)))[0] ?? null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sessions, recordsBySession, today]
  );
  const canImportFromLatest = !!latestCompleted && hasRecords(latestCompleted.id);

  const toggleExpand = (id: string) => setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));

  const handleDelete = async (s: Session) => {
    if (deletingId) return;
    setDeletingId(s.id);
    try {
      await onDeleteSession(s);
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  };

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

  return (
    <div className="flex flex-col gap-3">
      {/* 상단 액션 바 — 새 운동일지 작성 / 직전 회차 프로그램 불러오기 */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCreateNew}
            className="tap-haptic flex items-center gap-1 px-3 py-1.5 rounded-full font-cond font-bold text-[11px] leading-none"
            style={{ background: "var(--pt-2)", color: "var(--volt)" }}
          >
            <Plus size={12} strokeWidth={3} /> 새 운동일지
          </button>
          <button
            type="button"
            disabled={!canImportFromLatest}
            onClick={onImportFromLatest}
            className="tap-haptic flex items-center gap-1 px-3 py-1.5 rounded-full font-cond font-bold text-[11px] leading-none text-ink-1 transition-colors hover:bg-pt-4 disabled:cursor-not-allowed disabled:opacity-40"
            style={{ background: "var(--pt-2)" }}
          >
            <RotateCcw size={12} style={{ color: "var(--volt)" }} />
            {canImportFromLatest && latestCompleted ? `직전(${sessionNumberMap[latestCompleted.id] ?? "?"}회차) 불러오기` : "직전 수업 없음"}
          </button>
        </div>
        <span className="font-cond text-xs tabular-nums text-ink-3">{visibleSessions.length}건</span>
      </div>

      {/* 프로그램 제목 · 종목명 키워드 검색 */}
      <div className="relative flex items-center gap-2 rounded-2xl px-3.5 py-2.5" style={{ background: "var(--pt-2)" }}>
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
            className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-cond text-ink-3 hover:text-ink-0"
          >
            지우기
          </button>
        )}
      </div>

      {/* 월별 필터 바 */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl p-2" style={{ background: "var(--pt-2)" }}>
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
                style={active ? { background: "rgba(211,255,82,0.15)", color: "var(--volt)" } : { color: "var(--ink-3)" }}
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
            style={selectedDate === null ? { background: "rgba(211,255,82,0.15)", color: "var(--volt)" } : { background: "var(--pt-2)", color: "var(--ink-3)" }}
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
                style={active ? { background: "rgba(211,255,82,0.15)", color: "var(--volt)" } : { background: "var(--pt-2)", color: "var(--ink-3)" }}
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
            const isConfirmingDelete = confirmDeleteId === s.id;
            const isDeleting = deletingId === s.id;
            // 짧은 뱃지로만 상태 구분 — 직전 수업(가장 가까운 미완료 예정 1건)/예정(나머지 예정)/완료.
            // raw status가 아니라 isCompleted(날짜+실제 기록 기준)로 분기해 뱃지가 뒤집히지 않게 함
            const badge = isImmediateNext
              ? { label: "직전 수업", bg: "rgba(211,255,82,0.15)", color: "var(--volt)" }
              : isCompleted(s)
              ? { label: "완료", bg: "var(--pt-4)", color: "var(--ink-3)" }
              : { label: "예정", bg: "rgba(68,136,255,0.12)", color: "var(--info)" };

            return (
              <article
                key={s.id}
                className="rounded-2xl p-3.5"
                style={{ background: "#141414", border: isImmediateNext ? "1px solid rgba(211,255,82,0.4)" : "1px solid rgba(255,255,255,0.06)" }}
              >
                {/* 접힌 상태 헤더 — 뱃지/제목은 읽기 전용, 펼치기·수정·삭제는 별도 버튼으로 분리 */}
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="rounded-full px-1.5 py-[1px] text-[9px] font-cond font-bold leading-tight whitespace-nowrap"
                        style={{ background: badge.bg, color: badge.color }}
                      >
                        {badge.label}
                      </span>
                      <span className="font-cond text-xs font-bold tabular-nums text-volt">{sessionNumberMap[s.id] ?? "?"}회차</span>
                      <span className="font-cond text-xs tabular-nums text-ink-3">{formatShortKoreanDate(s.date)}</span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-cond font-semibold text-ink-0">{s.title || "운동 프로그램"}</p>
                      <span className="shrink-0 text-xs font-cond text-ink-3 tabular-nums">{records.length}종목</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!isConfirmingDelete ? (
                      <>
                        <button
                          type="button"
                          onClick={() => toggleExpand(s.id)}
                          aria-label={isExpanded ? "종목 접기" : "종목 펼치기"}
                          className="tap-haptic flex h-7 w-7 items-center justify-center rounded-lg text-ink-3 hover:bg-white/10 hover:text-ink-0"
                        >
                          {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditSession(s)}
                          className="tap-haptic shrink-0 rounded-lg px-2.5 py-1 text-xs font-cond font-bold text-ink-1 hover:text-volt transition-colors"
                          style={{ background: "var(--pt-2)" }}
                        >
                          수정
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(s.id)}
                          aria-label="삭제"
                          className="tap-haptic flex h-7 w-7 items-center justify-center rounded-lg text-ink-4 hover:bg-white/10 hover:text-danger"
                        >
                          <Trash2 size={13} />
                        </button>
                      </>
                    ) : (
                      <>
                        <span className="text-[11px] font-cond text-ink-3 whitespace-nowrap">삭제할까요?</span>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => handleDelete(s)}
                          className="tap-haptic shrink-0 rounded-lg px-2.5 py-1 text-xs font-cond font-bold text-danger disabled:opacity-50"
                          style={{ background: "rgba(255,59,59,0.12)" }}
                        >
                          {isDeleting ? "삭제 중..." : "확인"}
                        </button>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => setConfirmDeleteId(null)}
                          className="tap-haptic shrink-0 rounded-lg px-2 py-1 text-xs font-cond font-bold text-ink-3 hover:text-ink-0"
                        >
                          취소
                        </button>
                      </>
                    )}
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
                          return (
                            <div key={r.id} className="flex items-center justify-between gap-2">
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
    </div>
  );
}
