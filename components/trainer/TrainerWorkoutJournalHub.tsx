"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, History, Plus, Search } from "lucide-react";
import type { Session, ExerciseRecord, SessionQuality } from "@/lib/types";
import { formatShortKoreanDate } from "@/lib/utils";

interface Props {
  sessions: Session[]; // 완료된 회차만 (status === "completed")
  recordsBySession: Record<string, ExerciseRecord[]>;
  qualities: SessionQuality[];
  nextPlanValue: string;
  onCreateNew: () => void;
  onImportFromLatest: () => void;
  onEditSession: (s: Session) => void;
  onSaveNextPlan: (plan: string) => void;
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

function matchesKeyword(session: Session, records: ExerciseRecord[], rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const titleMatch = (session.title || "").toLowerCase().includes(q);
  const itemMatch = records.some((r) => r.exercise_name.toLowerCase().includes(q));
  return titleMatch || itemMatch;
}

/* 관리자 운동일지 허브 — 최신 회차가 위, 월별 필터·날짜 스트립·제목/종목 키워드 검색으로
   원하는 회차를 빠르게 찾고, 종목별 상세(점수·공개 피드백·비공개 특이사항)를 펼쳐 확인.
   새 운동일지 작성·직전 회차 불러오기·수정·다음 수업 예정 프로그램 지정을 한 화면에서 처리 */
export function TrainerWorkoutJournalHub({
  sessions,
  recordsBySession,
  qualities,
  nextPlanValue,
  onCreateNew,
  onImportFromLatest,
  onEditSession,
  onSaveNextPlan,
}: Props) {
  const [monthMode, setMonthMode] = useState<MonthFilterMode>("all");
  const [customMonth, setCustomMonth] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  // 최신 회차는 기본으로 펼쳐두고, 나머지 과거 회차는 접은 상태로 시작
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(() => {
    const sorted = [...sessions].sort((a, b) =>
      a.date === b.date ? (b.session_number ?? 0) - (a.session_number ?? 0) : b.date.localeCompare(a.date)
    );
    return sorted[0] ? { [sorted[0].id]: true } : {};
  });
  const [openTestIds, setOpenTestIds] = useState<Record<string, boolean>>({});
  const [planDraft, setPlanDraft] = useState(nextPlanValue);

  useEffect(() => setPlanDraft(nextPlanValue), [nextPlanValue]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const qualityBySession = new Map(qualities.map((q) => [q.session_id, q]));

  // 최신 회차(날짜 및 회차 기준 내림차순)가 항상 위에 오도록 정렬
  const sortedAll = useMemo(
    () =>
      [...sessions].sort((a, b) =>
        a.date === b.date ? (b.session_number ?? 0) - (a.session_number ?? 0) : b.date.localeCompare(a.date)
      ),
    [sessions]
  );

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

  // 키워드 검색 시 매칭된 회차는 자동으로 펼쳐서 종목/제목 결과를 바로 보여줌
  useEffect(() => {
    if (!normalizedQuery) return;
    setExpandedIds((prev) => {
      const next = { ...prev };
      visibleSessions.forEach((s) => { next[s.id] = true; });
      return next;
    });
  }, [normalizedQuery, visibleSessions]);

  const latest = sortedAll[0] ?? null;
  const latestHasItems = latest ? (recordsBySession[latest.id] ?? []).length > 0 : false;

  const toggleExpand = (id: string) => setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));

  const handleSelectMonthMode = (mode: MonthFilterMode) => {
    setMonthMode(mode);
    setCustomMonth(null);
    setSelectedDate(null);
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
            style={{ background: "rgba(211,255,82,0.1)", color: "var(--volt)", border: "1px solid var(--volt-glow-2)" }}
          >
            <Plus size={12} strokeWidth={3} /> 새 운동일지
          </button>
          {latest && latestHasItems && (
            <button
              type="button"
              onClick={onImportFromLatest}
              className="tap-haptic flex items-center gap-1 px-3 py-1.5 rounded-full font-cond font-bold text-[11px] leading-none text-ink-2"
              style={{ background: "var(--pt-2)", border: "1px solid var(--pt-5)" }}
            >
              <History size={12} /> 직전({latest.session_number ?? "?"}회차) 불러오기
            </button>
          )}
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
          placeholder="프로그램 제목 또는 종목명 검색 (예: 하체, 스쿼트)"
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

      {/* 기록 날짜 빠른 선택 스트립 */}
      {datesInMonth.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" }}>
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
            const isTestOpen = !!openTestIds[s.id];
            const isLatest = latest?.id === s.id;
            const records = recordsBySession[s.id] ?? [];
            const quality = qualityBySession.get(s.id);

            return (
              <article key={s.id} className="rounded-2xl p-3.5" style={{ background: "#141414", border: "1px solid rgba(255,255,255,0.06)" }}>
                {/* 접힌 상태 헤더 */}
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => toggleExpand(s.id)}
                    className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-cond text-xs font-bold tabular-nums text-volt">{s.session_number ?? "?"}회차</span>
                        <span className="font-cond text-xs tabular-nums text-ink-3">{formatShortKoreanDate(s.date)}</span>
                      </div>
                      <p className="mt-1 truncate text-sm font-cond font-semibold text-ink-0">{s.title || "운동 프로그램"}</p>
                    </div>
                    {isExpanded ? <ChevronUp size={14} className="text-ink-3 shrink-0" /> : <ChevronDown size={14} className="text-ink-3 shrink-0" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => onEditSession(s)}
                    className="tap-haptic shrink-0 rounded-lg px-2.5 py-1 text-xs font-cond font-bold text-ink-1 hover:text-volt transition-colors"
                    style={{ background: "var(--pt-2)" }}
                  >
                    수정
                  </button>
                </div>

                {/* 펼쳤을 때: 전체 상세 */}
                {isExpanded && (
                  <div className="mt-3 flex flex-col gap-2.5 pt-3 anim-fade-slide" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                    {/* 초기 테스트 — 기본 접힘 */}
                    <div className="rounded-xl px-3 py-2" style={{ background: "var(--pt-2)" }}>
                      <button
                        type="button"
                        onClick={() => setOpenTestIds((prev) => ({ ...prev, [s.id]: !prev[s.id] }))}
                        className="flex w-full items-center justify-between text-left text-xs"
                      >
                        <span className="font-cond text-ink-3">초기 테스트 {quality?.test_note ? "· 기록됨" : "· 미입력"}</span>
                        <span className="text-[11px] font-cond text-ink-3">{isTestOpen ? "접기 ▲" : "펼치기 ▼"}</span>
                      </button>
                      {isTestOpen && (
                        <p className="mt-2 pt-2 text-xs font-cond text-ink-1 anim-fade-slide" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                          {quality?.test_note || "입력된 초기 테스트 메모가 없습니다."}
                        </p>
                      )}
                    </div>

                    {/* 근육 케어 — 비공개, 있을 때만 */}
                    {s.care_note && (
                      <div className="rounded-xl px-3 py-2 text-xs" style={{ background: "var(--pt-2)" }}>
                        <span className="text-[11px] font-cond text-ink-3">근육 케어 (비공개)</span>
                        <p className="mt-0.5 font-cond text-ink-1">{s.care_note}</p>
                      </div>
                    )}

                    {/* 종목별 상세 전체 펼침 + 검색 키워드 매칭 종목 강조 */}
                    <div className="flex flex-col gap-2">
                      {records.length === 0 ? (
                        <p className="text-xs font-cond text-ink-4 text-center py-2">기록된 종목이 없습니다</p>
                      ) : (
                        records.map((r, i) => {
                          const isMatchedItem = !!normalizedQuery && r.exercise_name.toLowerCase().includes(normalizedQuery);
                          return (
                            <div
                              key={r.id}
                              className="rounded-xl p-3 flex flex-col gap-1.5"
                              style={{
                                background: "var(--pt-2)",
                                boxShadow: isMatchedItem ? "0 0 0 1px rgba(211,255,82,0.7)" : undefined,
                              }}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-2">
                                  <span className="font-cond text-xs tabular-nums text-ink-3 shrink-0">{i + 1}</span>
                                  <span
                                    className="truncate text-sm font-cond font-bold"
                                    style={{ color: isMatchedItem ? "var(--volt)" : "var(--ink-0)" }}
                                  >
                                    {r.exercise_name}
                                  </span>
                                </div>
                                <span className="font-mono-num shrink-0 text-sm font-bold tabular-nums text-volt">
                                  {r.score != null ? `${r.score}점` : "-"}
                                </span>
                              </div>
                              <div className="flex flex-wrap gap-2 font-cond text-[11px] tabular-nums text-ink-3">
                                <span>중량 {r.weight ? `${r.weight}kg` : "-"}</span>
                                <span>·</span>
                                <span>횟수 {r.reps ?? "-"}회</span>
                                <span>·</span>
                                <span>세트 {r.sets ?? "-"}세트</span>
                              </div>
                              {r.feedback && (
                                <p className="text-[11px] font-cond text-ink-1">
                                  <span className="text-volt font-bold">피드백(공개)</span> {r.feedback}
                                </p>
                              )}
                              {r.description && (
                                <p className="text-[11px] font-cond text-ink-3">
                                  <span className="text-ink-4 font-bold">특이사항(비공개)</span> {r.description}
                                </p>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* 다음 수업 예정 프로그램 지정 — 가장 최신 회차에서만(예정된 다음 수업은 하나뿐이라) */}
                    {isLatest && (
                      <div className="flex items-center gap-2 pt-0.5">
                        <input
                          type="text"
                          value={planDraft}
                          onChange={(e) => setPlanDraft(e.target.value)}
                          placeholder="다음 수업 예정 프로그램 지정"
                          className="pt-input min-w-0 flex-1 text-xs"
                          style={{ padding: "8px 12px" }}
                        />
                        <button
                          type="button"
                          onClick={() => onSaveNextPlan(planDraft)}
                          className="tap-haptic shrink-0 rounded-xl px-3 py-2 text-xs font-cond font-bold text-volt"
                          style={{ background: "var(--pt-1)" }}
                        >
                          저장
                        </button>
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
