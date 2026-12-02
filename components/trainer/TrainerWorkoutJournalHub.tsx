"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, History, Plus } from "lucide-react";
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

/* 관리자 운동일지 허브 — 최신 회차가 항상 위, 종목별 상세는 전체 펼침으로 바로 보이고,
   공개 피드백/비공개 특이사항·케어 내역을 명확히 구분해 표시. 새 운동일지 작성·직전 회차
   불러오기·수정·다음 수업 예정 프로그램 지정을 한 화면에서 처리 */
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
  const [openTestIds, setOpenTestIds] = useState<Record<string, boolean>>({});
  const [planDraft, setPlanDraft] = useState(nextPlanValue);

  useEffect(() => setPlanDraft(nextPlanValue), [nextPlanValue]);

  const qualityBySession = new Map(qualities.map((q) => [q.session_id, q]));

  // 최신 회차(날짜 및 회차 기준 내림차순)가 항상 위에 오도록 정렬
  const orderedSessions = [...sessions].sort((a, b) =>
    a.date === b.date ? (b.session_number ?? 0) - (a.session_number ?? 0) : b.date.localeCompare(a.date)
  );
  const latest = orderedSessions[0] ?? null;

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
          {latest && (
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
        <span className="font-cond text-xs tabular-nums text-ink-3">총 {orderedSessions.length}회차</span>
      </div>

      {orderedSessions.length === 0 ? (
        <div className="rounded-2xl overflow-hidden border border-white/[0.06] py-9 text-center" style={{ background: "#141414" }}>
          <p className="text-ink-3 font-cond text-sm">완료된 운동일지가 없습니다</p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {orderedSessions.map((s, idx) => {
            const records = recordsBySession[s.id] ?? [];
            const quality = qualityBySession.get(s.id);
            const isTestOpen = !!openTestIds[s.id];

            return (
              <article key={s.id} className="rounded-2xl p-4 flex flex-col gap-3" style={{ background: "#141414", border: "1px solid rgba(255,255,255,0.06)" }}>
                {/* 회차 · 날짜 · 수정 */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-cond text-sm font-bold tabular-nums text-volt shrink-0">
                      {s.session_number ?? "?"}회차
                    </span>
                    <span className="font-cond text-xs tabular-nums text-ink-3 shrink-0">
                      {formatShortKoreanDate(s.date)}
                    </span>
                    {s.title && <span className="truncate text-xs font-cond text-ink-1">· {s.title}</span>}
                  </div>
                  <button
                    type="button"
                    onClick={() => onEditSession(s)}
                    className="tap-haptic shrink-0 rounded-lg px-2.5 py-1 text-xs font-cond font-bold text-ink-1 hover:text-volt transition-colors"
                    style={{ background: "var(--pt-2)" }}
                  >
                    수정
                  </button>
                </div>

                {/* 초기 테스트 — 기본 접힘, 터치 시 펼침 */}
                <div className="rounded-xl px-3 py-2" style={{ background: "var(--pt-2)" }}>
                  <button
                    type="button"
                    onClick={() => setOpenTestIds((prev) => ({ ...prev, [s.id]: !prev[s.id] }))}
                    className="flex w-full items-center justify-between text-left"
                  >
                    <span className="text-xs font-cond font-semibold text-ink-3">
                      초기 테스트 {quality?.test_note ? "· 기록 있음" : "· 미입력"}
                    </span>
                    {isTestOpen ? <ChevronUp size={13} className="text-ink-3" /> : <ChevronDown size={13} className="text-ink-3" />}
                  </button>
                  {isTestOpen && (
                    <p className="mt-2 pt-2 text-xs font-cond text-ink-1 anim-fade-slide" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                      {quality?.test_note || "기록된 초기 테스트 메모가 없습니다."}
                    </p>
                  )}
                </div>

                {/* 근육 케어 — 비공개, 있을 때만 */}
                {s.care_note && (
                  <div className="rounded-xl px-3 py-2" style={{ background: "var(--pt-2)" }}>
                    <span className="text-[11px] font-cond font-semibold text-ink-3">근육 케어 (비공개)</span>
                    <p className="mt-0.5 text-xs font-cond text-ink-1">{s.care_note}</p>
                  </div>
                )}

                {/* 운동 프로그램 — 종목별 상세 전체 펼침 */}
                <div className="flex flex-col gap-2">
                  {records.length === 0 ? (
                    <p className="text-xs font-cond text-ink-4 text-center py-2">기록된 종목이 없습니다</p>
                  ) : (
                    records.map((r, i) => (
                      <div key={r.id} className="rounded-xl p-3 flex flex-col gap-1.5" style={{ background: "var(--pt-2)" }}>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="font-cond text-xs tabular-nums text-ink-3 shrink-0">{i + 1}</span>
                            <span className="truncate text-sm font-cond font-bold text-ink-0">{r.exercise_name}</span>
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
                            <span className="text-volt font-bold">공개 피드백</span> {r.feedback}
                          </p>
                        )}
                        {r.description && (
                          <p className="text-[11px] font-cond text-ink-3">
                            <span className="text-ink-4 font-bold">비공개 특이사항</span> {r.description}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {/* 다음 수업 예정 프로그램 지정 — 가장 최신 회차 카드에서만 */}
                {idx === 0 && (
                  <div className="flex items-center gap-2 pt-1">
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
                      style={{ background: "var(--pt-2)" }}
                    >
                      저장
                    </button>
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
