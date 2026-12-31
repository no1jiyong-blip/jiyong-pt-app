"use client";

import { useState } from "react";
import { changePassword } from "@/lib/auth";
import { Input } from "@/components/ui/input";
import { toKoreanErrorMessage } from "@/lib/errorMessages";
import { MODAL_INPUT, modalCtaClass, modalCancelClass } from "@/lib/uiPresets";

// 앱 전역 모달 인풋(MODAL_INPUT)에 이 모달만의 44px 컴팩트 높이를 얹는다
const FIELD_STYLE: React.CSSProperties = {
  minHeight: 0,
  height: 44,
  padding: "0 14px",
  lineHeight: "44px",
};

export function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const save = async () => {
    // Supabase Auth 프로젝트 기본 정책상 최소 6자
    if (newPassword.trim().length < 6) {
      setError("비밀번호는 최소 6자 이상이어야 합니다");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("비밀번호가 서로 일치하지 않습니다");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const { error: err } = await changePassword(newPassword.trim());
      if (err) {
        setError(`변경 실패: ${toKoreanErrorMessage(err)}`);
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)" }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-md bg-pt-3 rounded-3xl p-6 flex flex-col gap-5 anim-fade-slide">
        <h3 className="font-display text-2xl text-ink-0 tracking-wider leading-none">
          비밀번호 변경
        </h3>

        {done ? (
          <>
            <p className="text-sm text-ink-1 font-cond leading-relaxed">
              비밀번호가 변경되었습니다. 다음 로그인부터 새 비밀번호를 사용해주세요.
            </p>
            <button onClick={onClose} className={modalCtaClass(false, "h-[44px]")}>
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
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoFocus
                className={`pt-input-slim w-full ${MODAL_INPUT}`}
                style={FIELD_STYLE}
              />
              <p className="text-[10px] font-cond text-ink-4 leading-none">최소 6자 이상</p>
            </div>
            <div className="flex flex-col gap-2.5">
              <label className="text-xs font-cond text-ink-2 leading-none tracking-wide-2 uppercase">
                새 비밀번호 확인
              </label>
              <Input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && save()}
                className={`pt-input-slim w-full ${MODAL_INPUT}`}
                style={FIELD_STYLE}
              />
            </div>

            {error && (
              <div className="text-sm text-danger font-cond bg-danger-soft border border-danger px-4 py-3 rounded-xl">
                {error}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button onClick={save} disabled={saving} className={modalCtaClass(saving, "h-[44px]")}>
                {saving ? "변경 중..." : "변경"}
              </button>
              <button onClick={onClose} className={modalCancelClass("h-[44px]")}>
                취소
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
