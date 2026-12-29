"use client";

import { Input } from "@/components/ui/input";

/* 네이티브 date input은 비어 있을 때 다크 모드에서 빈 검정 박스로 보여서,
   값이 없을 때만 보이는 플레이스홀더 텍스트를 절대 위치로 겹쳐 둔다 */
export function DateField({
  value, onChange, placeholder = "날짜 선택",
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="relative min-w-0 overflow-hidden">
      <Input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full"
        style={{ colorScheme: "dark" }}
      />
      {!value && (
        <span className="absolute left-5 top-1/2 -translate-y-1/2 text-ink-3 text-sm font-cond pointer-events-none">
          {placeholder}
        </span>
      )}
    </div>
  );
}
