"use client";

import { useState } from "react";
import { Zap, Save, Loader2, AlertTriangle, X as XIcon } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { Member } from "@/lib/types";
import { toKoreanErrorMessage } from "@/lib/errorMessages";

interface Props {
  member: Member;
  onClose: () => void;
  onSaved: () => void;
}

/* 회원 상세 헤더의 "잔여 N" 숫자를 탭하면 뜨는 세션 수정 바텀시트.
   원터치 차감(현장에서 수업 끝나고 바로) + 총/사용 횟수 수동 조정을 한 곳에 모은다. */
export function SessionEditModal({ member, onClose, onSaved }: Props) {
  const [totalSessions, setTotalSessions] = useState(member.total_sessions);
  const [usedSessions, setUsedSessions] = useState(member.used_sessions);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [deducting, setDeducting] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);

  const remaining = totalSessions - usedSessions;
  const pct = totalSessions > 0 ? Math.round((usedSessions / totalSessions) * 100) : 0;

  const deductOneSession = async () => {
    if (usedSessions >= totalSessions) {
      alert("잔여 세션이 없습니다.");
      return;
    }
    setDeducting(true);
    try {
      const newUsed = usedSessions + 1;
      const { error } = await supabase
        .from("members")
        .update({ used_sessions: newUsed })
        .eq("id", member.id);
      if (error) { alert(`차감 실패: ${toKoreanErrorMessage(error)}`); return; }
      setUsedSessions(newUsed);
      onSaved();
    } finally {
      setDeducting(false);
    }
  };

  const saveSessionCounts = async () => {
    setSaving(true);
    try {
      const { error } = await supabase
        .from("members")
        .update({ total_sessions: totalSessions, used_sessions: usedSessions })
        .eq("id", member.id);
      if (error) {
        alert(`저장 실패: ${toKoreanErrorMessage(error)}`);
        return;
      }

      // 총 등록 횟수가 늘어났다면 재등록으로 간주해 로그를 남김 (통계 탭 재등록률 집계용)
      const sessionsAdded = totalSessions - member.total_sessions;
      if (sessionsAdded > 0) {
        await supabase.from("registration_events").insert({
          member_id: member.id,
          sessions_added: sessionsAdded,
        });
      }

      // 실제로 숫자가 바뀐 경우에만 "홀딩·회차 조정 이력"에 감사 로그를 남김
      const totalChanged = totalSessions !== member.total_sessions;
      const usedChanged = usedSessions !== member.used_sessions;
      if (totalChanged || usedChanged) {
        const parts: string[] = [];
        if (totalChanged) parts.push(`총 횟수 ${member.total_sessions} → ${totalSessions}`);
        if (usedChanged) parts.push(`사용 횟수 ${member.used_sessions} → ${usedSessions}`);
        await supabase.from("member_adjustment_logs").insert({
          member_id: member.id,
          kind: "session_adjust",
          change_value: parts.join(", "),
          reason: reason.trim() || null,
        });
      }

      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 2000);
      setReason("");
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/85 backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="w-full md:max-w-md bg-pt-3 anim-fade-slide flex flex-col gap-5 p-7 safe-pb"
        style={{ border: "1px solid var(--volt-glow-2)", borderRadius: "24px 24px 0 0" }}
      >
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-display text-2xl text-ink-0 tracking-wider leading-none">
            세션 수정
          </h3>
          <button
            onClick={onClose}
            className="tap-haptic w-9 h-9 rounded-full flex items-center justify-center text-ink-3 hover:text-ink-0 hover:bg-pt-4"
          >
            <XIcon size={16} />
          </button>
        </div>

        {/* 원터치 차감 */}
        <button
          onClick={deductOneSession}
          disabled={deducting || remaining <= 0}
          className="tap-haptic rounded-2xl flex items-center justify-center gap-3 font-display tracking-wider"
          style={{
            background: remaining <= 0 ? "var(--pt-4)" : "var(--grad-volt)",
            color: remaining <= 0 ? "var(--ink-3)" : "#000",
            height: 64, fontSize: 17,
            boxShadow: remaining > 0 ? "0 6px 24px var(--volt-glow-2), inset 0 1px 0 rgba(255,255,255,0.3)" : undefined,
            border: remaining <= 0 ? "1px solid var(--pt-5)" : undefined,
          }}
        >
          {deducting ? <Loader2 size={20} className="animate-spin" /> : <Zap size={20} strokeWidth={2.5} />}
          PT 수업 완료 (1회 차감)
        </button>

        {remaining <= 3 && remaining > 0 && (
          <div
            className="rounded-xl px-4 py-3 flex items-center gap-2.5 border"
            style={{ background: "rgba(255,59,59,0.08)", borderColor: "rgba(255,59,59,0.3)" }}
          >
            <AlertTriangle size={14} className="text-danger shrink-0" />
            <p className="text-xs text-danger font-cond leading-relaxed">
              잔여 세션 {remaining}회 — 재등록을 안내해 주세요
            </p>
          </div>
        )}

        {/* 수동 조정 */}
        <div className="flex flex-col gap-5">
          <p className="text-[10px] font-cond text-ink-2 uppercase tracking-wider leading-none">수동 조정</p>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-2">
              <label className="text-[10px] font-cond text-ink-3 uppercase tracking-wider leading-none">총 등록 횟수</label>
              <input
                type="number"
                inputMode="numeric"
                value={totalSessions}
                onChange={(e) => setTotalSessions(Number(e.target.value))}
                className="pt-input text-center font-display"
                style={{ fontSize: 24 }}
              />
            </div>
            <div className="flex flex-col gap-2">
              <label className="text-[10px] font-cond text-ink-3 uppercase tracking-wider leading-none">사용 횟수</label>
              <input
                type="number"
                inputMode="numeric"
                value={usedSessions}
                onChange={(e) => setUsedSessions(Number(e.target.value))}
                className="pt-input text-center font-display"
                style={{ fontSize: 24 }}
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex justify-between text-[10px] font-cond text-ink-3 leading-none">
              <span>잔여 {remaining}회</span>
              <span>{pct}% 진행</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${pct}%` }} />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-[10px] font-cond text-ink-3 uppercase tracking-wider leading-none">
              사유 (선택 — 홀딩·회차 조정 이력에 함께 기록됩니다)
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="예: 입력 실수 정정, 이벤트 보너스 1회 지급"
              className="pt-input"
            />
          </div>

          <button
            onClick={saveSessionCounts}
            disabled={saving}
            className="btn-volt"
            style={{ minHeight: 48 }}
          >
            <Save size={14} />
            {saving ? "저장 중..." : savedFlash ? "✓ 저장됨!" : "세션 수 저장"}
          </button>
        </div>
      </div>
    </div>
  );
}
