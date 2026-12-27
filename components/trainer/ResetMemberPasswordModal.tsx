"use client";

import { useState } from "react";
import { Shuffle } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { Input } from "@/components/ui/input";
import { toKoreanErrorMessage } from "@/lib/errorMessages";

export function ResetMemberPasswordModal({
  memberId,
  memberName,
  onClose,
}: {
  memberId: string;
  memberName: string;
  onClose: () => void;
}) {
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const generatePassword = () => {
    setNewPassword(String(Math.floor(100000 + Math.random() * 900000)));
  };

  const save = async () => {
    // Supabase Auth 프로젝트 기본 정책상 최소 6자 — 여기서 미리 막아야
    // 서버(Admin API)에서 다시 거부되는 혼란스러운 왕복을 피할 수 있다
    if (newPassword.trim().length < 6) {
      setError("비밀번호는 최소 6자 이상이어야 합니다 (Supabase 인증 정책)");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        setError("세션이 만료되었습니다. 다시 로그인해주세요");
        return;
      }

      const res = await fetch("/api/auth/reset-member-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ memberId, newPassword: newPassword.trim() }),
      });
      const result = await res.json();

      if (!res.ok) {
        setError(result.error ?? "비밀번호 재설정에 실패했습니다. 잠시 후 다시 시도해 주세요.");
        return;
      }
      setDone(true);
    } catch (e) {
      setError(toKoreanErrorMessage(e, "네트워크 연결을 확인한 뒤 다시 시도해 주세요."));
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
        style={{
          border: "1px solid var(--volt-glow-2)",
          borderRadius: "24px 24px 0 0",
        }}
      >
        <h3 className="font-display text-2xl text-ink-0 tracking-wider leading-none">
          {memberName}님 비밀번호 재설정
        </h3>

        {done ? (
          <>
            <p className="text-sm text-ink-1 font-cond leading-relaxed">
              비밀번호가 변경되었습니다. 회원에게 새 비밀번호를 전달해주세요.
            </p>
            <button onClick={onClose} className="btn-volt" style={{ minHeight: 56 }}>
              확인
            </button>
          </>
        ) : (
          <>
            <div className="flex flex-col gap-2.5">
              <label className="text-xs font-cond text-ink-2 leading-none tracking-wide-2 uppercase">
                새 비밀번호
              </label>
              <Input
                type="text"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && save()}
                autoFocus
              />
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-cond text-ink-4 leading-none">최소 6자 이상</p>
                <button
                  type="button"
                  onClick={generatePassword}
                  className="tap-haptic flex items-center gap-1 text-[10px] font-cond font-bold text-ink-3 hover:text-volt"
                >
                  <Shuffle size={10} />
                  자동 생성
                </button>
              </div>
            </div>

            {error && (
              <div className="text-sm text-danger font-cond bg-danger-soft border border-danger px-4 py-3 rounded-xl">
                {error}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                onClick={save}
                disabled={saving}
                className="btn-volt"
                style={{ minHeight: 56 }}
              >
                {saving ? "변경 중..." : "변경"}
              </button>
              <button onClick={onClose} className="btn-ghost" style={{ minHeight: 56 }}>
                취소
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
