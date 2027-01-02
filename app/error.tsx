"use client";

import { useEffect } from "react";

/* Next.js App Router 세그먼트 에러 바운더리 — 여태 앱 전체에 이게 하나도 없어서,
   화면 어디서든 처리되지 않은 예외가 터지면 화면 전체가 새하얗게 죽고(웹뷰 안에서는
   "This page couldn't load"로 보임) 사용자가 복구할 방법이 없었다. 여기서 잡아서
   "다시 시도"(이 컴포넌트 트리만 리셋)와 "새로고침"(전체 리로드) 둘 다 제공한다. */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[app/error] 처리되지 않은 오류:", error);
  }, [error]);

  return (
    <div
      className="fixed inset-0 flex items-center justify-center p-6"
      style={{ background: "#121214" }}
    >
      <div
        className="w-full max-w-sm rounded-2xl p-6 flex flex-col items-center gap-4 text-center"
        style={{ background: "#1C1C1F", border: "1px solid rgba(255,255,255,0.08)" }}
      >
        <p className="font-display text-xl text-ink-0">문제가 발생했어요</p>
        <p className="text-sm font-cond text-neutral-400 leading-relaxed">
          일시적인 오류일 수 있어요. 다시 시도해도 계속되면 새로고침해 주세요.
        </p>
        {/* 원인 파악용 — 실제 오류 메시지를 화면에 그대로 보여줘서, 같은 문제가 다시
            나면 이 문구를 그대로 캡처해 전달받아 바로 원인을 좁힐 수 있게 한다 */}
        {error?.message && (
          <p className="w-full text-xs font-mono-num text-ink-4 leading-relaxed break-words rounded-xl p-3" style={{ background: "rgba(255,255,255,0.03)" }}>
            {error.message}
          </p>
        )}
        <div className="w-full flex flex-col gap-2 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="tap-haptic w-full h-12 rounded-2xl font-cond font-bold text-white"
            style={{ background: "linear-gradient(135deg, #2FD172, #169C53)" }}
          >
            다시 시도
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="tap-haptic w-full h-12 rounded-2xl font-cond font-semibold text-neutral-200 bg-white/[0.06] border border-white/[0.08]"
          >
            새로고침
          </button>
        </div>
      </div>
    </div>
  );
}
