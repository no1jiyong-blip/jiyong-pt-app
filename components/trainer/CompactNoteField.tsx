"use client";

/* 컴팩트한 메모/피드백 입력 필드 — 과도한 높이와 불필요한 외곽 라인 없이
   라벨 + 공개 범위 배지 + textarea만으로 구성. LiveRecordModal의 트레이너
   메모·케어 내역·피드백·비공개 특이사항 등 텍스트 입력 전반에서 공용으로 쓴다 */
export function CompactNoteField({
  label,
  badge,
  color,
  placeholder,
  value,
  onChange,
  rows = 2,
}: {
  label: string;
  badge?: string;
  color?: string;
  placeholder: string;
  value: string;
  onChange: (val: string) => void;
  rows?: number;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span
          className="text-[10px] font-cond font-bold tracking-wider uppercase leading-none"
          style={{ color: color ?? "var(--ink-2)" }}
        >
          {label}
        </span>
        {badge && (
          <span className="text-[10px] font-cond text-ink-4 leading-none shrink-0">{badge}</span>
        )}
      </div>
      <textarea
        rows={rows}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full resize-none rounded-xl px-3.5 py-2.5 text-sm font-cond text-ink-0 placeholder:text-ink-4 outline-none transition-shadow focus:ring-1 focus:ring-[rgba(211,255,82,0.5)]"
        style={{ background: "var(--pt-2)" }}
      />
    </div>
  );
}
