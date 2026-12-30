"use client";

import { useState } from "react";
import type { CSSProperties } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/* 네이티브 date input은 비어 있을 때 다크 모드에서 빈 검정 박스로 보여서,
   값이 없을 때만 보이는 플레이스홀더 텍스트를 절대 위치로 겹쳐 둔다. 이전엔
   입력 글자색만 투명 처리했는데, 브라우저에 따라 빈 날짜의 "mm/dd/yyyy"
   스켈레톤을 color 속성이 아닌 다른 방식으로 그려서 커스텀 텍스트와 계속
   겹쳐 보이는 경우가 있었다 — 값이 없고 포커스도 안 된 상태에서는 입력
   자체를 opacity:0으로 완전히 숨겨(렌더링 방식에 상관없이 100% 비표시)
   커스텀 플레이스홀더만 보이게 하고, 포커스되면 opacity:1로 되돌려 실제
   입력·피커 UI가 보이게 한다 */
export function DateField({
  value, onChange, placeholder = "날짜 선택", className, style,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
  style?: CSSProperties;
}) {
  const [focused, setFocused] = useState(false);
  const showPlaceholder = !value && !focused;
  return (
    <div className="relative min-w-0 overflow-hidden">
      <Input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        className={cn("w-full", className)}
        style={{ colorScheme: "dark", opacity: showPlaceholder ? 0 : 1, ...style }}
      />
      {showPlaceholder && (
        <span className="absolute left-5 top-1/2 -translate-y-1/2 text-ink-3 text-sm font-cond pointer-events-none">
          {placeholder}
        </span>
      )}
    </div>
  );
}
