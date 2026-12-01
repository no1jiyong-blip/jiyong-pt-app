"use client";

import { cn } from "@/lib/utils";

interface AvatarProps {
  name: string;
  size?: number;
  active?: boolean;
  className?: string;
}

/* 이름 끝이 숫자로 구분되는 경우(테스트회원1/2/3 등) 그 숫자를 우선 표시 —
   그렇지 않으면 첫 글자. 동일한 접두사를 쓰는 회원들의 아바타가 전부 같은
   글자로 겹쳐 보이는 문제를 방지한다. */
function avatarInitial(name: string): string {
  const trimmed = name.trim();
  const last = trimmed.charAt(trimmed.length - 1);
  return /[0-9]/.test(last) ? last : trimmed.charAt(0);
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
