"use client";

/* 한 줄 입력 필드 — 라벨 + 공개 범위 배지를 좌측 고정폭 컬럼에 묶고, 우측에
   단일 라인 input만 배치하는 토스 스타일 압축 레이아웃. 박스/보더 없이
   배경 명도 차이(--pt-2)만으로 입력 영역을 구분한다. LiveRecordModal의
   세션 공통 피드백·특이사항·케어 내역·다음 수업 예정 종목 입력에서 공용으로 쓴다 */
export function CompactNoteField({
  label,
  badge,
  color,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  badge?: string;
  color?: string;
  placeholder: string;
  value: string;
  onChange: (val: string) => void;
}) {
  const isVolt = color === "var(--volt)";
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex flex-col items-start gap-0.5 w-[60px] shrink-0">
        <span
          className="text-[10px] font-cond font-bold leading-none"
          style={{ color: color ?? "var(--ink-2)" }}
        >
          {label}
        </span>
        {badge && (
          <span
            className="rounded-full px-1.5 py-[1px] text-[9px] font-cond leading-tight whitespace-nowrap"
            style={{
              background: isVolt ? "rgba(211,255,82,0.12)" : "var(--pt-4)",
              color: isVolt ? "var(--volt)" : "var(--ink-4)",
            }}
          >
            {badge}
          </span>
        )}
      </div>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="min-w-0 flex-1 rounded-xl px-3 py-2 text-sm font-cond text-ink-0 placeholder:text-ink-4 outline-none"
        style={{ background: "var(--pt-2)" }}
      />
    </div>
  );
}
