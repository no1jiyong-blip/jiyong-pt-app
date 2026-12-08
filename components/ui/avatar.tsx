"use client";

import { cn } from "@/lib/utils";

interface AvatarProps {
  name: string;
  size?: number;
  active?: boolean;
  className?: string;
}

/* 이름 첫 글자를 그대로 표시 — 이름이 숫자로 끝나는 테스트 계정(테스트회원1 등)에서
   큰 숫자가 떠서 카드 상단 통계와 겹쳐 보이던 문제를 피하기 위해 항상 첫 글자만 쓴다. */
function avatarInitial(name: string): string {
  return name.trim().charAt(0);
}

export function Avatar({ name, size = 48, active = false, className }: AvatarProps) {
  return (
    <div
      className={cn("rounded-full flex items-center justify-center font-display shrink-0", className)}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.42,
        backgroundColor: active ? "var(--volt)" : "var(--pt-4)",
        color: active ? "#000" : "var(--ink-1)",
        lineHeight: 1,
      }}
    >
      {avatarInitial(name)}
    </div>
  );
}
