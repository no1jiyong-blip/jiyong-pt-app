"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Pencil, Plus, Trash2, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { Homework } from "@/lib/types";
import {
  HOMEWORK_CATEGORIES,
  formatWeekRange,
  getTodayISO,
  getWeekStartISO,
  parseHomeworkCategory,
  shiftWeekStartISO,
} from "@/lib/utils";
import { CompactDatePicker } from "@/components/trainer/CompactDateTimePicker";
import { InlineSpinner } from "@/components/shared/LoadingUI";

interface Props {
  memberId: string;
}

/* 내용 문자열은 회원 WORKOUT·MISSION 탭이 이미 쓰는 "[카테고리] 본문" 포맷을
   그대로 따른다(parseHomeworkCategory). 목표 횟수/기한은 별도 컬럼이 없어
   본문 뒤에 "· 주 N회"/"· ~MM/DD까지"로 덧붙여 저장 — 저장 즉시 회원 앱에도
   동일하게 보인다 */
function buildMissionContent(category: string, title: string, targetCount: string, dueDate: string | null) {
  let text = title.trim();
  const extras: string[] = [];
  const n = Number(targetCount);
  if (targetCount.trim() && Number.isFinite(n) && n > 0) extras.push(`주 ${n}회`);
  if (dueDate) {
    const d = new Date(`${dueDate}T00:00:00`);
    extras.push(`~${d.getMonth() + 1}/${d.getDate()}까지`);
  }
  if (extras.length > 0) text = `${text} · ${extras.join(" · ")}`;
  return category ? `[${category}] ${text}` : text;
}

function MissionForm({
  initialCategory,
  initialText,
  saving,
  onCancel,
  onSave,
}: {
  initialCategory: string;
  initialText: string;
  saving: boolean;
  onCancel: () => void;
  onSave: (content: string) => void;
}) {
  const [category, setCategory] = useState(initialCategory || HOMEWORK_CATEGORIES[0]);
  const [title, setTitle] = useState(initialText);
  const [targetCount, setTargetCount] = useState("");
  const [dueDate, setDueDate] = useState<string | null>(null);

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
        placeholder="미션 제목 (예: 벽 스쿼트 홀드)"
        className="w-full rounded-xl px-3.5 font-cond text-sm text-ink-0 placeholder:text-ink-4 outline-none"
        style={{ height: 44, background: "var(--pt-2)", border: "1px solid rgba(255,255,255,0.08)" }}
      />

      <div className="flex items-center gap-2 flex-wrap">
        <input
          value={targetCount}
          onChange={(e) => setTargetCount(e.target.value.replace(/[^0-9]/g, ""))}
          inputMode="numeric"
          placeholder="목표 횟수(선택)"
          className="w-[150px] min-w-0 rounded-xl px-3.5 font-cond text-sm tabular-nums text-ink-0 placeholder:text-ink-4 outline-none"
          style={{ height: 44, background: "var(--pt-2)", border: "1px solid rgba(255,255,255,0.08)" }}
        />
        {dueDate ? (
          <div className="flex items-center gap-1.5">
            <CompactDatePicker date={dueDate} onChange={setDueDate} />
            <button
              type="button"
              onClick={() => setDueDate(null)}
              aria-label="기한 해제"
              className="tap-haptic flex items-center justify-center rounded-full text-ink-3 hover:text-ink-0"
              style={{ width: 32, height: 32 }}
            >
              <X size={14} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setDueDate(getTodayISO())}
            className="tap-haptic rounded-xl px-3.5 font-cond font-bold text-xs text-ink-3"
            style={{ height: 44, background: "var(--pt-2)", border: "1px solid rgba(255,255,255,0.08)" }}
          >
            기한 설정(선택)
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          disabled={saving || !title.trim()}
          onClick={() => onSave(buildMissionContent(category, title, targetCount, dueDate))}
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

/* 운동일지 상단 "이번 주 미션" — 회원 MISSION 탭과 완전히 같은 homework 테이블을
   그대로 읽고 쓴다(별도 테이블 없음). 트레이너가 여기서 추가·수정·삭제·완료 토글을
   하면 회원 앱에는 새로고침 없이 다음 조회부터 바로 반영된다 */
export function TrainerMissionCard({ memberId }: Props) {
  const [homework, setHomework] = useState<Homework[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [copying, setCopying] = useState(false);

  const weekStart = getWeekStartISO();
  const prevWeekStart = shiftWeekStartISO(weekStart, -1);
  const { weekLabel, rangeLabel } = formatWeekRange(weekStart);

  const load = async () => {
    setLoading(true);
    const { data } = await supabase
      .from("homework")
      .select("*")
      .eq("member_id", memberId)
      .in("week_start", [weekStart, prevWeekStart])
      .order("created_at", { ascending: true });
    setHomework((data ?? []) as Homework[]);
    setLoading(false);
  };

  useEffect(() => {
    setAdding(false);
    setEditingId(null);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memberId]);

  const currentItems = useMemo(() => homework.filter((h) => h.week_start === weekStart), [homework, weekStart]);
  const prevItems = useMemo(() => homework.filter((h) => h.week_start === prevWeekStart), [homework, prevWeekStart]);
  const completedCount = currentItems.filter((h) => h.is_completed).length;

  const toggleComplete = async (hw: Homework) => {
    const newVal = !hw.is_completed;
    setHomework((prev) => prev.map((h) => (h.id === hw.id ? { ...h, is_completed: newVal } : h)));
    await supabase.from("homework").update({ is_completed: newVal }).eq("id", hw.id);
  };

  const saveNew = async (content: string) => {
    setSaving(true);
    await supabase.from("homework").insert({ member_id: memberId, week_start: weekStart, content, is_completed: false });
    setSaving(false);
    setAdding(false);
    load();
  };

  const saveEdit = async (id: string, content: string) => {
    setSaving(true);
    await supabase.from("homework").update({ content }).eq("id", id);
    setSaving(false);
    setEditingId(null);
    load();
  };

  const remove = async (id: string) => {
    if (!confirm("이 미션을 삭제할까요?")) return;
    setHomework((prev) => prev.filter((h) => h.id !== id));
    await supabase.from("homework").delete().eq("id", id);
  };

  const copyFromLastWeek = async () => {
    if (prevItems.length === 0) return;
    setCopying(true);
    await supabase.from("homework").insert(
      prevItems.map((h) => ({ member_id: memberId, week_start: weekStart, content: h.content, is_completed: false }))
    );
    setCopying(false);
    load();
  };

  return (
    <section className="flex flex-col gap-2.5 rounded-xl p-4" style={{ background: "rgba(255,255,255,0.04)" }}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-2 min-w-0">
          <h3 className="font-cond font-bold text-ink-0 text-sm shrink-0">이번 주 미션</h3>
          <span className="text-[11px] font-cond text-ink-4 tabular-nums truncate">{rangeLabel}</span>
        </div>
        <span className="text-[11px] font-cond font-bold text-ink-2 tabular-nums shrink-0">
          {completedCount}/{currentItems.length} 완료
        </span>
      </div>

      {loading ? (
        <div className="py-6"><InlineSpinner label="불러오는 중" /></div>
      ) : (
        <>
          {currentItems.length === 0 && !adding && (
            <p className="text-ink-4 font-cond text-xs py-2">{weekLabel} 등록된 미션이 없어요</p>
          )}

          <div className="flex flex-col gap-2">
            {currentItems.map((hw) => {
              if (editingId === hw.id) {
                const { category, text } = parseHomeworkCategory(hw.content);
                return (
                  <MissionForm
                    key={hw.id}
                    initialCategory={category ?? HOMEWORK_CATEGORIES[0]}
                    initialText={text}
                    saving={saving}
                    onCancel={() => setEditingId(null)}
                    onSave={(content) => saveEdit(hw.id, content)}
                  />
                );
              }
              const { category, text } = parseHomeworkCategory(hw.content);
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
                      {text}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => { setAdding(false); setEditingId(hw.id); }}
                    aria-label="미션 수정"
                    className="tap-haptic flex items-center justify-center rounded-full text-ink-3 hover:text-ink-0 shrink-0"
                    style={{ width: 28, height: 28 }}
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(hw.id)}
                    aria-label="미션 삭제"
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
              initialText=""
              saving={saving}
              onCancel={() => setAdding(false)}
              onSave={saveNew}
            />
          )}

          <div className="flex items-center gap-2 flex-wrap pt-0.5">
            {!adding && (
              <button
                type="button"
                onClick={() => { setEditingId(null); setAdding(true); }}
                className="tap-haptic flex items-center gap-1 px-3 py-1.5 rounded-full font-cond font-bold text-[11px] leading-none text-white"
                style={{ background: "linear-gradient(135deg, #2FD172, #169C53)" }}
              >
                <Plus size={12} strokeWidth={3} />
                미션 추가
              </button>
            )}
            {prevItems.length > 0 && (
              <button
                type="button"
                disabled={copying}
                onClick={copyFromLastWeek}
                className="tap-haptic flex items-center gap-1 px-3 py-1.5 rounded-full font-cond font-bold text-[11px] leading-none text-ink-2 disabled:opacity-50"
                style={{ background: "rgba(255,255,255,0.06)" }}
              >
                <Copy size={12} />
                {copying ? "복사 중..." : "직전 주 미션 복사"}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
