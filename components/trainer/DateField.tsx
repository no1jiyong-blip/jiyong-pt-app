"use client";

import type { CSSProperties } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/* 네이티브 date input은 비어 있을 때 다크 모드에서 빈 검정 박스로 보여서,
   값이 없을 때만 보이는 플레이스홀더 텍스트를 절대 위치로 겹쳐 둔다. 이때
   네이티브 input이 그리는 자체 "mm/dd/yyyy" 스켈레톤 텍스트가 같은 자리에
   남아 있으면 커스텀 플레이스홀더와 겹쳐 깨져 보이므로, 값이 없을 땐 입력
   자체의 글자색을 투명 처리해 커스텀 텍스트만 보이게 한다(달력 아이콘은
   별도 pseudo-element라 영향 없음) */
export function DateField({
  value, onChange, placeholder = "날짜 선택", className, style,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div className="relative min-w-0 overflow-hidden">
      <Input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn("w-full", className)}
        style={{ colorScheme: "dark", color: value ? undefined : "transparent", ...style }}
      />
      {!value && (
        <span className="absolute left-5 top-1/2 -translate-y-1/2 text-ink-3 text-sm font-cond pointer-events-none">
          {placeholder}
        </span>
      )}
    </div>
  );
}
