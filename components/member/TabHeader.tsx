"use client";

interface Props {
  /** 소형 카테고리 라벨(예: "운동일지") */
  label: string;
  /** 굵은 한글 타이틀(예: "개인 운동 일지") */
  title: string;
}

/**
 * 회원 앱 4개 탭 상단에 공통으로 쓰는 타이틀 영역.
 * 탭이 바뀌어도 높이·패딩·타이포그래피가 항상 동일해야 하므로, 탭별로
 * 직접 마크업을 만들지 말고 반드시 이 컴포넌트를 통해서만 렌더링한다.
 */
export function TabHeader({ label, title }: Props) {
  return (
    <header className="flex flex-col gap-1">
      <p className="font-cond text-neutral-400 text-xs leading-none">{label}</p>
      <h1
        className="font-display text-ink-0"
        style={{ fontSize: "clamp(26px, 7vw, 32px)", letterSpacing: "-0.02em" }}
      >
        {title}
      </h1>
    </header>
  );
}
