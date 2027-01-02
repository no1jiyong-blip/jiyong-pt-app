"use client";

import { useMemo, useState } from "react";
import { CalendarDays, ChevronDown, ChevronRight, MoreHorizontal, Plus, Search, X } from "lucide-react";
import type { Session, ExerciseRecord } from "@/lib/types";
import { formatShortKoreanDate } from "@/lib/utils";
import { formatCompactSpec } from "@/lib/parseSetSequence";
import { findNextSessionIdWithTime, isUpcomingAtNow } from "@/lib/memberSession";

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
   정렬하고, 실제 기록된 종목이 있으면 "완료", 없으면 "미기록"으로 구분한다. 기간 선택(이번
   달/저번 달/전체/특정 월) 1줄 + "캘린더" 토글(켰을 때만 미니 날짜 그리드 노출, 날짜를 탭하면
   그 날짜 기록만 필터링)·제목/종목/날짜 키워드 검색으로 원하는 회차를 좁힌다. 행을 탭하면
   종목·세트·점수·피드백을 읽기 전용으로 보여주는 카드 내 아코디언이 펼쳐지고, 실제 수정은
   행의 "⋯" → 수정(중앙 모달)에서만 별도로 들어간다. 삭제도 같은 "⋯" 메뉴에서 — 기록된 종목이
   있으면 바텀시트로 한 번 더 확인하고, 빈 일정(0종목)은 즉시 숨기고 3.5초간 되돌리기 토스트를
   띄운 뒤 실제로 지운다(결석/cancelled 회차는 다루지 않음) */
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
  // 날짜 칩 나열 대신 — 토글을 켰을 때만 미니 캘린더로 날짜를 고른다
  const [calendarView, setCalendarView] = useState(false);
  // 상시 노출하던 "수정/삭제"를 "⋯"를 눌렀을 때만 뜨는 중앙 액션 모달로 이동
  const [actionMenuSession, setActionMenuSession] = useState<Session | null>(null);
  // 행을 탭하면 수정 모달 대신 카드 내부에 종목·세트·점수·피드백을 읽기 전용으로 펼친다
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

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

  const normalizedQuery = searchQuery.trim().toLowerCase();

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
        <span className="font-cond text-xs tabular-nums text-ink-3">일지 {visibleSessions.length}건</span>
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

      {/* 기간 선택 1줄 + 캘린더 보기 토글 — 월 버튼 나열과 날짜 칩 줄을 하나로 축소 */}
      <div className="flex items-center gap-2">
        <select
          value={monthMode === "all" ? "all" : activeMonthKey}
          onChange={(e) => {
            const picked = e.target.value;
            setSelectedDate(null);
            if (picked === "all") { setMonthMode("all"); setCustomMonth(null); }
            else if (picked === thisMonthKey) { setMonthMode("this_month"); setCustomMonth(null); }
            else if (picked === lastMonthKey) { setMonthMode("last_month"); setCustomMonth(null); }
            else { setMonthMode("this_month"); setCustomMonth(picked); }
          }}
          className="flex-1 min-w-0 rounded-xl font-cond text-xs font-bold tabular-nums text-ink-0 outline-none px-3 py-2"
          style={{ background: "var(--pt-2)" }}
        >
          <option value="this_month">이번 달</option>
          <option value="last_month">저번 달</option>
          <option value="all">전체 기간</option>
          {availableMonths
            .filter((ym) => ym !== thisMonthKey && ym !== lastMonthKey)
            .map((ym) => (
              <option key={ym} value={ym}>{ym}</option>
            ))}
        </select>
        <button
          type="button"
          onClick={() => setCalendarView((v) => !v)}
          className="tap-haptic shrink-0 flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-cond font-bold transition-colors"
          style={calendarView ? { background: "var(--ink-0)", color: "var(--pt-0)" } : { background: "var(--pt-2)", color: "var(--ink-3)" }}
        >
          <CalendarDays size={13} />
          캘린더
        </button>
      </div>

      {calendarView && (
        <MiniDateGrid
          monthKey={activeMonthKey}
          datesWithEntries={datesInMonth}
          selectedDate={selectedDate}
          onSelectDate={(d) => setSelectedDate((prev) => (prev === d ? null : d))}
        />
      )}

      {/* 캘린더에서 날짜를 고르면 아래 리스트가 그 날짜로만 좁혀진다 — 언제든 여기서 해제 가능 */}
      {selectedDate && (
        <div className="flex items-center justify-between gap-2 rounded-xl px-3.5 py-2" style={{ background: "rgba(211,255,82,0.08)" }}>
          <span className="font-cond text-xs font-bold text-volt">{formatShortKoreanDate(selectedDate)} 기록만 보는 중</span>
          <button
            type="button"
            onClick={() => setSelectedDate(null)}
            className="tap-haptic shrink-0 font-cond text-xs font-bold text-ink-2 hover:text-ink-0"
          >
            전체 보기
          </button>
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
            const records = recordsBySession[s.id] ?? [];
            const isImmediateNext = s.id === immediateNextId;
            const isExpanded = !!expandedIds[s.id];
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
                className="rounded-2xl"
                style={{ background: "#141414", border: isImmediateNext ? "1px solid rgba(211,255,82,0.4)" : "1px solid rgba(255,255,255,0.06)" }}
              >
                {/* 행을 탭하면 수정 모달 대신 카드 내부에 종목·세트·점수·피드백을 읽기 전용으로
                    펼친다 — 실제 수정은 우측 "⋯" → 수정(중앙 모달)에서만 들어간다 */}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setExpandedIds((prev) => ({ ...prev, [s.id]: !prev[s.id] }))}
                    className="tap-haptic min-w-0 flex-1 flex items-center justify-between gap-2 text-left p-3.5"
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
                      <p className="mt-1 truncate text-sm font-cond font-semibold text-ink-0">{s.title || "운동 프로그램"}</p>
                    </div>
                    <span className="shrink-0 flex items-center gap-0.5 text-xs font-cond tabular-nums text-ink-3">
                      {records.length}종목 {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActionMenuSession(s)}
                    aria-label="더 보기"
                    className="tap-haptic shrink-0 flex items-center justify-center text-ink-4 hover:text-ink-1"
                    style={{ width: 36, height: 36 }}
                  >
                    <MoreHorizontal size={16} />
                  </button>
                </div>

                {isExpanded && (
                  <div className="px-3.5 pb-3.5 flex flex-col gap-2.5 pt-3 anim-fade-slide" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                    {/* 세션 공통 피드백(공개) / 특이사항(비공개) / 근육 케어(비공개) — 있을 때만, 읽기 전용 */}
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

                    {records.length === 0 ? (
                      <p className="text-xs font-cond text-ink-4 text-center py-2">기록된 종목이 없습니다</p>
                    ) : (
                      <div className="rounded-xl px-3.5 py-2.5 flex flex-col gap-2" style={{ background: "var(--pt-2)" }}>
                        {records.map((r, i) => {
                          const spec = r.description || formatCompactSpec({ weightKg: r.weight, reps: r.reps, sets: r.sets });
                          return (
                            <div key={r.id} className="flex flex-col gap-0.5">
                              <div className="flex items-center justify-between gap-2">
                                <p className="min-w-0 flex-1 truncate text-sm font-cond font-bold text-ink-1">
                                  {i + 1}. {r.exercise_name}
                                </p>
                                <div className="flex items-center gap-2 shrink-0">
                                  {spec && <span className="font-cond text-xs tabular-nums text-ink-2">{spec}</span>}
                                  {r.score != null && (
                                    <span className="font-mono-num text-sm font-bold tabular-nums text-volt">{r.score}점</span>
                                  )}
                                </div>
                              </div>
                              {r.feedback && <p className="text-[11px] font-cond text-ink-3">{r.feedback}</p>}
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

      {/* "⋯" 액션 모달 — 카드마다 상시 노출하던 수정·삭제 버튼 대신 눌렀을 때만 뜬다.
          하단 탭바와 겹치는 바텀시트 대신 화면 중앙에 뜨는 모달로 둔다 */}
      {actionMenuSession && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
          onClick={(e) => e.target === e.currentTarget && setActionMenuSession(null)}
        >
          <div
            className="w-full max-w-xs anim-fade-slide flex flex-col gap-1 rounded-2xl p-2"
            style={{ background: "#19191F" }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => { onEditSession(actionMenuSession); setActionMenuSession(null); }}
              className="tap-haptic w-full text-left px-4 py-3.5 rounded-xl font-cond font-semibold text-sm text-ink-1 active:bg-white/[0.04]"
            >
              수정
            </button>
            <button
              type="button"
              onClick={() => { handleDeleteClick(actionMenuSession); setActionMenuSession(null); }}
              className="tap-haptic w-full text-left px-4 py-3.5 rounded-xl font-cond font-semibold text-sm active:bg-white/[0.04]"
              style={{ color: "var(--danger)" }}
            >
              삭제
            </button>
            <button
              type="button"
              onClick={() => setActionMenuSession(null)}
              className="tap-haptic w-full text-center px-4 py-3.5 rounded-xl font-cond font-semibold text-sm text-ink-3 mt-1"
              style={{ background: "rgba(255,255,255,0.04)" }}
            >
              닫기
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* 기록 날짜 빠른 선택 칩 줄 대신 — "캘린더" 토글을 켰을 때만 뜨는 미니 월간 그리드.
   기록이 있는 날짜만 탭할 수 있고, 탭하면 해당 날짜로 리스트가 좁혀진다(다시 탭하면 해제) */
function MiniDateGrid({
  monthKey,
  datesWithEntries,
  selectedDate,
  onSelectDate,
}: {
  monthKey: string;
  datesWithEntries: string[];
  selectedDate: string | null;
  onSelectDate: (date: string) => void;
}) {
  const [y, m] = monthKey.split("-").map(Number);
  const firstDay = new Date(y, m - 1, 1).getDay();
  const daysInMonth = new Date(y, m, 0).getDate();
  const pad = (n: number) => String(n).padStart(2, "0");
  const toISO = (day: number) => `${y}-${pad(m)}-${pad(day)}`;
  const cells: (number | null)[] = [
    ...Array(firstDay).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  const entrySet = new Set(datesWithEntries);

  return (
    <div className="rounded-2xl p-3 flex flex-col gap-2 anim-fade-slide" style={{ background: "var(--pt-2)" }}>
      <div className="grid grid-cols-7 gap-1">
        {["일", "월", "화", "수", "목", "금", "토"].map((d) => (
          <div key={d} className="text-center text-[9px] font-cond text-ink-4 leading-none py-0.5">{d}</div>
        ))}
        {cells.map((day, i) => {
          if (!day) return <div key={`e-${i}`} className="h-7" />;
          const iso = toISO(day);
          const hasEntry = entrySet.has(iso);
          const active = selectedDate === iso;
          return (
            <button
              key={iso}
              type="button"
              disabled={!hasEntry}
              onClick={() => onSelectDate(iso)}
              className={`tap-haptic h-7 rounded-lg flex flex-col items-center justify-center gap-0.5 disabled:opacity-40 ${
                active ? "bg-white/15 ring-1 ring-white/30" : ""
              }`}
            >
              <span className="font-cond text-[10px] tabular-nums leading-none text-ink-2">{day}</span>
              {hasEntry && (
                <span className="rounded-full" style={{ width: 4, height: 4, background: "var(--volt)" }} />
              )}
            </button>
          );
        })}
      </div>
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
