"use client";

/* 한 줄 입력 필드 — 좌측 고정폭 라벨(모두 동일한 --ink-2, 공개/비공개 구분은
   placeholder 문구로만 전달) + 우측 단일 라인 input. 보더/글로우 없이 카드보다
   한 단계 밝은 --pt-4 배경으로만 입력 영역을 구분하는 토스 스타일 압축 레이아웃.
   LiveRecordModal의 세션 공통 피드백·특이사항·케어 내역·다음 수업 예정 종목
   입력에서 공용으로 쓴다 */
export function CompactNoteField({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (val: string) => void;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="text-[11px] font-cond font-bold leading-none w-[52px] shrink-0 text-ink-2">
        {label}
      </span>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="min-w-0 flex-1 rounded-xl px-3 py-2 text-sm font-cond text-ink-0 placeholder:text-ink-4 outline-none"
        style={{ background: "var(--pt-4)" }}
      />
    </div>
  );
}
