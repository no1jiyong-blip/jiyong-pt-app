"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, ChevronUp, Copy, Pencil, Plus, Settings2, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { Homework } from "@/lib/types";
import {
  HOMEWORK_CATEGORIES,
  formatWeekRange,
  getWeekStartISO,
  parseHomeworkCategory,
  shiftWeekStartISO,
} from "@/lib/utils";
import { modalSegmentClass } from "@/lib/uiPresets";
import { InlineSpinner } from "@/components/shared/LoadingUI";
import { toKoreanErrorMessage } from "@/lib/errorMessages";

interface Props {
  memberId: string;
}

/* 내용 문자열은 회원 WORKOUT·MISSION 탭이 이미 쓰는 "[카테고리] 본문" 포맷을
   그대로 따른다(parseHomeworkCategory). 세부 구성(예: "견갑 하강 유지, 3~4세트")은
   별도 컬럼이 없어 제목 뒤에 "· 세부 구성"으로 덧붙여 저장 — 저장 즉시 회원
   앱에도 동일하게 보인다. 주차는 homework.week_start(월요일 시작 ISO 날짜,
   예: 2027-01-04)를 그대로 키로 쓴다 */
function buildMissionContent(category: string, title: string, detail: string) {
  let text = title.trim();
  if (detail.trim()) text = `${text} · ${detail.trim()}`;
  return category ? `[${category}] ${text}` : text;
}

/* buildMissionContent의 역방향 — 제목 편집 폼에 기존 제목/세부 구성을 각각
   분리해서 보여주기 위함(" · " 구분자 기준 첫 조각이 제목, 나머지가 세부 구성) */
function splitTitleDetail(text: string): { title: string; detail: string } {
  const idx = text.indexOf(" · ");
  if (idx === -1) return { title: text, detail: "" };
  return { title: text.slice(0, idx), detail: text.slice(idx + 3) };
}

function MissionForm({
  initialCategory,
  initialTitle,
  initialDetail,
  saving,
  onCancel,
  onSave,
}: {
  initialCategory: string;
  initialTitle: string;
  initialDetail: string;
  saving: boolean;
  onCancel: () => void;
  onSave: (content: string) => void;
}) {
  const [category, setCategory] = useState(initialCategory || HOMEWORK_CATEGORIES[0]);
  const [title, setTitle] = useState(initialTitle);
  const [detail, setDetail] = useState(initialDetail);

  return (
    <div className="flex flex-col gap-3 rounded-xl p-3" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
      <div className="flex items-center gap-1.5 flex-wrap">
        {HOMEWORK_CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCategory(c)}
            className="tap-haptic rounded-full px-2.5 py-1 font-cond font-bold text-[11px] leading-none transition-colors"
            style={
              category === c
                ? { background: "var(--ink-0)", color: "var(--pt-0)" }
                : { background: "rgba(255,255,255,0.05)", color: "var(--ink-3)" }
            }
          >
            {c}
          </button>
        ))}
      </div>

      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="숙제 제목 (예: 벽 스쿼트 홀드)"
        className="w-full rounded-xl px-3.5 font-cond text-sm text-ink-0 placeholder:text-ink-4 outline-none"
        style={{ height: 44, background: "var(--pt-2)", border: "1px solid rgba(255,255,255,0.08)" }}
      />

      <input
        value={detail}
        onChange={(e) => setDetail(e.target.value)}
        placeholder="세부 구성(선택, 예: 견갑 하강 유지, 3~4세트)"
        className="w-full rounded-xl px-3.5 font-cond text-sm text-ink-0 placeholder:text-ink-4 outline-none"
        style={{ height: 44, background: "var(--pt-2)", border: "1px solid rgba(255,255,255,0.08)" }}
      />

      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          disabled={saving || !title.trim()}
          onClick={() => onSave(buildMissionContent(category, title, detail))}
          className="tap-haptic h-11 rounded-xl font-cond font-bold text-sm text-white disabled:opacity-50"
          style={{ background: "linear-gradient(135deg, #2FD172, #169C53)" }}
        >
          {saving ? "저장 중..." : "저장"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="tap-haptic h-11 rounded-xl font-cond font-bold text-sm text-ink-2"
          style={{ background: "rgba(255,255,255,0.06)" }}
        >
          취소
        </button>
      </div>
    </div>
  );
}

interface Slot {
  id: string;
  category: string;
  title: string;
  detail: string;
}

/* "주간 구성" — 카테고리별 목표 개수를 한 번에 정해서(예: 운동 3개, 식단 1개)
   그 개수만큼 제목·세부 구성 입력 슬롯을 한꺼번에 만드는 모드 */
function WeeklyConfigPanel({
  saving,
  onCancel,
  onSaveSlots,
}: {
  saving: boolean;
  onCancel: () => void;
  onSaveSlots: (rows: { category: string; title: string; detail: string }[]) => void;
}) {
  const [counts, setCounts] = useState<Record<string, number>>(
    () => Object.fromEntries(HOMEWORK_CATEGORIES.map((c) => [c, 0])) as Record<string, number>
  );
  const [slots, setSlots] = useState<Slot[] | null>(null);

  const totalCount = HOMEWORK_CATEGORIES.reduce((sum, c) => sum + counts[c], 0);

  const buildSlots = () => {
    const list: Slot[] = [];
    let n = 0;
    HOMEWORK_CATEGORIES.forEach((c) => {
      for (let i = 0; i < counts[c]; i++) list.push({ id: `slot-${n++}`, category: c, title: "", detail: "" });
    });
    setSlots(list);
  };

  const updateSlot = (id: string, patch: Partial<Slot>) => {
    setSlots((prev) => (prev ? prev.map((s) => (s.id === id ? { ...s, ...patch } : s)) : prev));
  };

  if (!slots) {
    return (
      <div className="flex flex-col gap-3 rounded-xl p-3" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
        <p className="text-xs font-cond font-bold text-ink-2">카테고리별 목표 개수</p>
        <div className="flex flex-col gap-2">
          {HOMEWORK_CATEGORIES.map((c) => (
            <div key={c} className="flex items-center justify-between gap-3">
              <span className="text-sm font-cond font-semibold text-ink-1">{c}</span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setCounts((p) => ({ ...p, [c]: Math.max(0, p[c] - 1) }))}
                  className="tap-haptic w-7 h-7 rounded-full flex items-center justify-center text-ink-2"
                  style={{ background: "rgba(255,255,255,0.06)" }}
                >
                  −
                </button>
                <span className="w-4 text-center font-cond font-bold tabular-nums text-ink-0">{counts[c]}</span>
                <button
                  type="button"
                  onClick={() => setCounts((p) => ({ ...p, [c]: Math.min(9, p[c] + 1) }))}
                  className="tap-haptic w-7 h-7 rounded-full flex items-center justify-center text-ink-2"
                  style={{ background: "rgba(255,255,255,0.06)" }}
                >
                  +
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={totalCount === 0}
            onClick={buildSlots}
            className="tap-haptic h-11 rounded-xl font-cond font-bold text-sm text-white disabled:opacity-50"
            style={{ background: "linear-gradient(135deg, #2FD172, #169C53)" }}
          >
            {totalCount}개 슬롯 만들기
          </button>
          <button type="button" onClick={onCancel} className="tap-haptic h-11 rounded-xl font-cond font-bold text-sm text-ink-2" style={{ background: "rgba(255,255,255,0.06)" }}>
            취소
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl p-3" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
      <p className="text-xs font-cond font-bold text-ink-2">슬롯 {slots.length}개 — 제목·세부 구성을 채워 주세요</p>
      <div className="flex flex-col gap-2">
        {slots.map((slot) => (
          <div key={slot.id} className="flex items-center gap-2">
            <span className="shrink-0 text-[10px] font-cond font-bold px-1.5 py-1 rounded leading-none" style={{ background: "rgba(255,255,255,0.06)", color: "var(--ink-3)" }}>
              {slot.category}
            </span>
            <input
              value={slot.title}
              onChange={(e) => updateSlot(slot.id, { title: e.target.value })}
              placeholder="제목"
              className="flex-1 min-w-0 rounded-lg px-3 font-cond text-sm text-ink-0 placeholder:text-ink-4 outline-none"
              style={{ height: 38, background: "var(--pt-2)", border: "1px solid rgba(255,255,255,0.08)" }}
            />
            <input
              value={slot.detail}
              onChange={(e) => updateSlot(slot.id, { detail: e.target.value })}
              placeholder="세부 구성(선택)"
              className="flex-1 min-w-0 rounded-lg px-3 font-cond text-sm text-ink-0 placeholder:text-ink-4 outline-none"
              style={{ height: 38, background: "var(--pt-2)", border: "1px solid rgba(255,255,255,0.08)" }}
            />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          disabled={saving}
          onClick={() => onSaveSlots(slots.filter((s) => s.title.trim()))}
          className="tap-haptic h-11 rounded-xl font-cond font-bold text-sm text-white disabled:opacity-50"
          style={{ background: "linear-gradient(135deg, #2FD172, #169C53)" }}
        >
          {saving ? "저장 중..." : "전체 저장"}
        </button>
        <button type="button" onClick={onCancel} className="tap-haptic h-11 rounded-xl font-cond font-bold text-sm text-ink-2" style={{ background: "rgba(255,255,255,0.06)" }}>
          취소
        </button>
      </div>
    </div>
  );
}

/* 운동일지 상단 "이번 주 숙제" — 회원 숙제 탭과 완전히 같은 homework 테이블을
   그대로 읽고 쓴다(별도 테이블 없음). 주차는 월요일 시작 week_start를 키로
   관리하며, 트레이너가 여기서 추가·수정·삭제·완료 토글을 하면 회원 앱에는
   새로고침 없이 다음 조회부터 바로 반영된다 */
export function TrainerMissionCard({ memberId }: Props) {
  const [weekOffset, setWeekOffset] = useState<0 | 1>(0);
  const [homework, setHomework] = useState<Homework[]>([]);
  const [loading, setLoading] = useState(true);
  // 숙제 목록 전체(아이템·폼·액션 버튼) 아코디언 — 헤더의 주차 전환·완료 카운트는
  // 이 상태와 무관하게 항상 보이게 한다
  const [expanded, setExpanded] = useState(true);
  const [adding, setAdding] = useState(false);
  const [configuring, setConfiguring] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [copying, setCopying] = useState(false);

  const thisMonday = getWeekStartISO();
  const viewedWeekStart = shiftWeekStartISO(thisMonday, weekOffset);
  const prevWeekStart = shiftWeekStartISO(viewedWeekStart, -1);
  const { weekLabel, rangeLabel } = formatWeekRange(viewedWeekStart);

  const load = async () => {
    setLoading(true);
    const { data } = await supabase
      .from("homework")
      .select("*")
      .eq("member_id", memberId)
      .in("week_start", [viewedWeekStart, prevWeekStart])
      .order("created_at", { ascending: true });
    setHomework((data ?? []) as Homework[]);
    setLoading(false);
  };

  useEffect(() => {
    setAdding(false);
    setConfiguring(false);
    setEditingId(null);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memberId, viewedWeekStart]);

  // 회원이 자기 MISSION 탭/홈 화면에서 완료 체크를 토글해도, 이 카드가 열려 있는 동안
  // 별도 리얼타임 구독 없이 polling으로 N/M 완료 카운트를 최신 상태로 맞춘다
  // (app/member/page.tsx의 refresh 폴링과 동일한 패턴) — 진행 중인 입력 폼을
  // 건드리지 않도록 로딩 스피너 없이 조용히 다시 조회만 한다
  useEffect(() => {
    const silentReload = async () => {
      const { data } = await supabase
        .from("homework")
        .select("*")
        .eq("member_id", memberId)
        .in("week_start", [viewedWeekStart, prevWeekStart])
        .order("created_at", { ascending: true });
      setHomework((data ?? []) as Homework[]);
    };
    const onVisible = () => { if (document.visibilityState === "visible") silentReload(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    const interval = setInterval(silentReload, 30000);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      clearInterval(interval);
    };
  }, [memberId, viewedWeekStart, prevWeekStart]);

  const currentItems = useMemo(() => homework.filter((h) => h.week_start === viewedWeekStart), [homework, viewedWeekStart]);
  const prevItems = useMemo(() => homework.filter((h) => h.week_start === prevWeekStart), [homework, prevWeekStart]);
  const completedCount = currentItems.filter((h) => h.is_completed).length;

  // 아래 쓰기 함수들은 전부 error를 반드시 확인한다 — 예전에는 insert/update/delete
  // 실패를 그냥 무시하고 load()로 넘어가버려서, 저장이 실패해도(RLS·네트워크 오류 등)
  // 화면엔 그냥 "추가했다가 새로고침하니 사라진 것"처럼 보였다(트레이너가 보고한 버그).
  // 이제는 실패 시 폼을 닫지 않고 alert로 원인을 보여준다.
  const toggleComplete = async (hw: Homework) => {
    const newVal = !hw.is_completed;
    setHomework((prev) => prev.map((h) => (h.id === hw.id ? { ...h, is_completed: newVal } : h)));
    const { error } = await supabase.from("homework").update({ is_completed: newVal }).eq("id", hw.id);
    if (error) {
      setHomework((prev) => prev.map((h) => (h.id === hw.id ? { ...h, is_completed: !newVal } : h)));
      alert(`저장 실패: ${toKoreanErrorMessage(error)}`);
    }
  };

  const saveNew = async (content: string) => {
    setSaving(true);
    const { error } = await supabase.from("homework").insert({ member_id: memberId, week_start: viewedWeekStart, content, is_completed: false });
    setSaving(false);
    if (error) { alert(`저장 실패: ${toKoreanErrorMessage(error)}`); return; }
    setAdding(false);
    load();
  };

  const saveEdit = async (id: string, content: string) => {
    setSaving(true);
    const { error } = await supabase.from("homework").update({ content }).eq("id", id);
    setSaving(false);
    if (error) { alert(`저장 실패: ${toKoreanErrorMessage(error)}`); return; }
    setEditingId(null);
    load();
  };

  const saveSlots = async (rows: { category: string; title: string; detail: string }[]) => {
    if (rows.length === 0) { setConfiguring(false); return; }
    setSaving(true);
    const { error } = await supabase.from("homework").insert(
      rows.map((r) => ({
        member_id: memberId,
        week_start: viewedWeekStart,
        content: buildMissionContent(r.category, r.title, r.detail),
        is_completed: false,
      }))
    );
    setSaving(false);
    if (error) { alert(`저장 실패: ${toKoreanErrorMessage(error)}`); return; }
    setConfiguring(false);
    load();
  };

  const remove = async (id: string) => {
    if (!confirm("이 숙제를 삭제할까요?")) return;
    const snapshot = homework;
    setHomework((prev) => prev.filter((h) => h.id !== id));
    const { error } = await supabase.from("homework").delete().eq("id", id);
    if (error) {
      setHomework(snapshot);
      alert(`삭제 실패: ${toKoreanErrorMessage(error)}`);
    }
  };

  /* 지난 주 숙제 복제 — 제목·카테고리·세부 구성이 그대로 담긴 content를
     복사하되 완료 상태는 항상 미완료로 리셋 */
  const copyFromLastWeek = async () => {
    if (prevItems.length === 0) return;
    setCopying(true);
    const { error } = await supabase.from("homework").insert(
      prevItems.map((h) => ({ member_id: memberId, week_start: viewedWeekStart, content: h.content, is_completed: false }))
    );
    setCopying(false);
    if (error) { alert(`복제 실패: ${toKoreanErrorMessage(error)}`); return; }
    load();
  };

  return (
    <section className="flex flex-col gap-2.5 rounded-xl p-4" style={{ background: "rgba(255,255,255,0.04)" }}>
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="tap-haptic w-full flex items-center justify-between gap-3"
      >
        <div className="flex items-baseline gap-2 min-w-0">
          <h3 className="font-cond font-bold text-ink-0 text-sm shrink-0">{weekLabel} 숙제</h3>
          <span className="text-[11px] font-cond text-ink-4 tabular-nums truncate">{rangeLabel}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] font-cond font-bold text-ink-2 tabular-nums">
            {completedCount}/{currentItems.length} 완료
          </span>
          {expanded ? <ChevronUp size={15} className="text-ink-3" /> : <ChevronDown size={15} className="text-ink-3" />}
        </div>
      </button>

      <div className="flex items-center gap-1 p-1 rounded-full self-start" style={{ background: "rgba(0,0,0,0.3)" }}>
        {([[0, "이번 주"], [1, "다음 주"]] as [0 | 1, string][]).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setWeekOffset(key)}
            className={modalSegmentClass(weekOffset === key, "tap-haptic px-3 py-1 rounded-full font-cond font-bold text-[11px] leading-none transition-colors")}
          >
            {label}
          </button>
        ))}
      </div>

      {expanded && (
        loading ? (
          <div className="py-6"><InlineSpinner label="불러오는 중" /></div>
        ) : (
          <>
            {currentItems.length === 0 && !adding && !configuring && (
              <p className="text-ink-4 font-cond text-xs py-2">{weekLabel} 등록된 숙제가 없어요</p>
            )}

            <div className="flex flex-col gap-2">
              {currentItems.map((hw) => {
                const { category, text } = parseHomeworkCategory(hw.content);
                const { title, detail } = splitTitleDetail(text);
                if (editingId === hw.id) {
                  return (
                    <MissionForm
                      key={hw.id}
                      initialCategory={category ?? HOMEWORK_CATEGORIES[0]}
                      initialTitle={title}
                      initialDetail={detail}
                      saving={saving}
                      onCancel={() => setEditingId(null)}
                      onSave={(content) => saveEdit(hw.id, content)}
                    />
                  );
                }
                return (
                  <div
                    key={hw.id}
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2.5"
                    style={{ background: "rgba(255,255,255,0.03)" }}
                  >
                    <button
                      type="button"
                      onClick={() => toggleComplete(hw)}
                      aria-label={hw.is_completed ? "진행중으로 변경" : "완료로 변경"}
                      className="tap-haptic w-5 h-5 rounded-md flex items-center justify-center shrink-0 transition-colors"
                      style={
                        hw.is_completed
                          ? { background: "#2FD172" }
                          : { border: "1.5px solid var(--pt-6)", background: "transparent" }
                      }
                    >
                      {hw.is_completed && <Check size={13} strokeWidth={3} color="#000" />}
                    </button>
                    <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                      {category && (
                        <span className="inline-block w-fit text-[10px] font-cond font-bold px-1.5 py-0.5 rounded leading-none" style={{ background: "rgba(255,255,255,0.06)", color: "var(--ink-3)" }}>
                          {category}
                        </span>
                      )}
                      <span className={`text-sm font-cond font-semibold leading-snug ${hw.is_completed ? "text-ink-3 line-through" : "text-ink-0"}`}>
                        {title}
                      </span>
                      {detail && (
                        <span className="text-xs text-neutral-400 truncate">{detail}</span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => { setAdding(false); setConfiguring(false); setEditingId(hw.id); }}
                      aria-label="숙제 수정"
                      className="tap-haptic flex items-center justify-center rounded-full text-ink-3 hover:text-ink-0 shrink-0"
                      style={{ width: 28, height: 28 }}
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(hw.id)}
                      aria-label="숙제 삭제"
                      className="tap-haptic flex items-center justify-center rounded-full text-ink-3 hover:text-[var(--danger)] shrink-0"
                      style={{ width: 28, height: 28 }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })}
            </div>

            {adding && (
              <MissionForm
                initialCategory={HOMEWORK_CATEGORIES[0]}
                initialTitle=""
                initialDetail=""
                saving={saving}
                onCancel={() => setAdding(false)}
                onSave={saveNew}
              />
            )}

            {configuring && (
              <WeeklyConfigPanel saving={saving} onCancel={() => setConfiguring(false)} onSaveSlots={saveSlots} />
            )}

            <div className="flex items-center gap-2 flex-wrap pt-0.5">
              {!adding && !configuring && (
                <>
                  <button
                    type="button"
                    onClick={() => { setEditingId(null); setConfiguring(true); }}
                    className="tap-haptic flex items-center gap-1 px-3 py-1.5 rounded-full font-cond font-bold text-[11px] leading-none text-white"
                    style={{ background: "linear-gradient(135deg, #2FD172, #169C53)" }}
                  >
                    <Settings2 size={12} />
                    주간 구성
                  </button>
                  <button
                    type="button"
                    onClick={() => { setEditingId(null); setAdding(true); }}
                    className="tap-haptic flex items-center gap-1 px-3 py-1.5 rounded-full font-cond font-bold text-[11px] leading-none text-neutral-200"
                    style={{ background: "rgba(255,255,255,0.06)" }}
                  >
                    <Plus size={12} strokeWidth={3} />
                    숙제 추가
                  </button>
                  {prevItems.length > 0 && (
                    <button
                      type="button"
                      disabled={copying}
                      onClick={copyFromLastWeek}
                      className="tap-haptic flex items-center gap-1 px-3 py-1.5 rounded-full font-cond font-bold text-[11px] leading-none text-neutral-200 disabled:opacity-50"
                      style={{ background: "rgba(255,255,255,0.06)" }}
                    >
                      <Copy size={12} />
                      {copying ? "복제 중..." : "지난 주 숙제 복제"}
                    </button>
                  )}
                </>
              )}
            </div>
          </>
        )
      )}
    </section>
  );
}
