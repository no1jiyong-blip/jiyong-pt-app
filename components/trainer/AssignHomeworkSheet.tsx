"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { Member } from "@/lib/types";
import { getWeekStartISO } from "@/lib/utils";
import { HOMEWORK_TEMPLATES, formatTemplateContent } from "@/lib/homeworkTemplates";

interface Props {
  memberId: string;
  programTrack: Member["program_track"];
  onClose: () => void;
  onAssigned: () => void;
}

/* 출석완료 직후 — 정형화된 주간 숙제 체크리스트를 빠르게 배정하는 바텀시트.
   program_track에 따라 재활/가동성(rehab_senior) 또는 근력/보조(strength)
   항목을 우선 제안하고, 이번 주에 이미 배정된 항목은 선택 비활성화로 표시한다. */
export function AssignHomeworkSheet({ memberId, programTrack, onClose, onAssigned }: Props) {
  const [existingContents, setExistingContents] = useState<Set<string> | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  const weekStart = getWeekStartISO();
  const templates = HOMEWORK_TEMPLATES[programTrack];

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from("homework")
        .select("content")
        .eq("member_id", memberId)
        .eq("week_start", weekStart);
      setExistingContents(new Set((data ?? []).map((h) => h.content as string)));
    })();
  }, [memberId, weekStart]);

  const toggle = (content: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(content)) next.delete(content);
      else next.add(content);
      return next;
    });
  };

  const assign = async () => {
    if (selected.size === 0) { onClose(); return; }
    setSaving(true);
    await supabase.from("homework").insert(
      [...selected].map((content) => ({
        member_id: memberId,
        week_start: weekStart,
        content,
        is_completed: false,
      }))
    );
    setSaving(false);
    onAssigned();
    onClose();
  };

  const loaded = existingContents !== null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/85 backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="w-full md:max-w-md bg-pt-3 anim-fade-slide flex flex-col gap-5 p-7 safe-pb"
        style={{ border: "1px solid var(--volt-glow-2)", borderRadius: "24px 24px 0 0" }}
      >
        <div className="flex flex-col gap-1.5">
          <p className="text-[10px] font-cond font-bold text-volt uppercase tracking-wider leading-none">
            출석완료 · 다음 단계
          </p>
          <h3 className="font-display text-xl text-ink-0 tracking-wider leading-none">
            이번 주 숙제 배정
          </h3>
          <p className="text-xs text-ink-3 font-cond leading-relaxed">
            {programTrack === "rehab_senior" ? "재활·가동성 중심" : "근력·보조 중심"} 항목을 선택하면
            회원 앱에 바로 반영됩니다. 건너뛰어도 괜찮아요.
          </p>
        </div>

        <div className="flex flex-col gap-2">
          {!loaded ? (
            <div className="flex items-center justify-center py-6">
              <Loader2 size={18} className="animate-spin text-ink-3" />
            </div>
          ) : (
            templates.map((item) => {
              const content = formatTemplateContent(item);
              const alreadyAssigned = existingContents!.has(content);
              const active = selected.has(content);
              return (
                <button
                  key={content}
                  type="button"
                  disabled={alreadyAssigned}
                  onClick={() => toggle(content)}
                  className="tap-haptic flex items-center gap-3 px-4 py-3 rounded-xl text-left transition-colors disabled:opacity-40"
                  style={
                    active
                      ? { background: "rgba(211,255,82,0.1)", border: "1px solid var(--volt-glow-2)" }
                      : { background: "rgba(255,255,255,0.03)", border: "1px solid var(--pt-5)" }
                  }
                >
                  <span
                    className="w-5 h-5 rounded-md flex items-center justify-center shrink-0"
                    style={{
                      background: active ? "var(--volt)" : "transparent",
                      border: active ? "none" : "1.5px solid var(--pt-6)",
                    }}
                  >
                    {active && <Check size={13} strokeWidth={3} color="#000" />}
                  </span>
                  <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                    <span className="text-sm font-cond font-semibold text-ink-0 leading-tight">
                      {item.text}
                    </span>
                    <span className="text-[10px] font-cond text-ink-3 leading-none">
                      {alreadyAssigned ? "이미 배정됨" : item.category}
                    </span>
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 pt-1">
          <button
            onClick={assign}
            disabled={saving}
            className="btn-volt"
            style={{ minHeight: 52 }}
          >
            {saving ? "배정 중..." : selected.size > 0 ? `${selected.size}개 배정하기` : "건너뛰기"}
          </button>
          <button onClick={onClose} className="btn-ghost" style={{ minHeight: 52 }}>
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
