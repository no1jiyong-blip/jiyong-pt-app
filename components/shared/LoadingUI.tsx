"use client";

/* 앱 전역 다크 모드 로딩 UI(토스 스타일) — 기존 "LOADING..." 텍스트/무맥락 스피너를
   대체하는 4종 공용 컴포넌트.
   - SkeletonList : 회원 목록처럼 같은 높이의 행이 반복되는 리스트 자리표시자
   - SkeletonCard : 캘린더·정산 카드처럼 높이가 있는 단일 영역 자리표시자
   - TopProgressBar : 탭 전환·데이터 조회 중 최상단에 뜨는 인디터미닛 바
   - InlineSpinner : 맥락별 한국어 문구가 붙는 얇은 링 스피너
   쉬머·스윕 애니메이션은 globals.css의 .skeleton-shimmer / .top-progress-sweep에서
   prefers-reduced-motion을 함께 처리한다 */

function ShimmerBlock({ className = "", style }: { className?: string; style?: React.CSSProperties }) {
  return <div aria-hidden="true" className={`skeleton-shimmer rounded-2xl ${className}`} style={style} />;
}

export function SkeletonList({ rows = 4, rowHeight = 76, className = "" }: { rows?: number; rowHeight?: number; className?: string }) {
  return (
    <div className={`flex flex-col gap-3 ${className}`} role="status" aria-label="목록 불러오는 중">
      {Array.from({ length: rows }, (_, i) => (
        <ShimmerBlock key={i} style={{ height: rowHeight }} />
      ))}
    </div>
  );
}

export function SkeletonCard({ height = 160, className = "" }: { height?: number; className?: string }) {
  return (
    <div role="status" aria-label="불러오는 중">
      <ShimmerBlock className={className} style={{ height }} />
    </div>
  );
}

/* 탭 전환·데이터 조회 중 화면 최상단에 짧게 노출하는 2px 에메랄드 그라데이션 바.
   화면을 가리지 않고(pointer-events-none) 진행 중임만 알려준다 */
export function TopProgressBar() {
  return (
    <div className="fixed top-0 left-0 right-0 z-[200] h-[2px] overflow-hidden pointer-events-none" aria-hidden="true">
      <div
        className="top-progress-sweep h-full w-1/3 rounded-full"
        style={{ background: "linear-gradient(90deg, #2FD172, #169C53)" }}
      />
    </div>
  );
}

/* 맥락별 짧은 한국어 문구(불러오는 중/저장 중/집계 중 등)가 붙는 얇은 링 스피너.
   버튼 안에서 쓸 때는 label을 비우고 size만 줄여 CTA 크기가 흔들리지 않게 한다 */
export function InlineSpinner({
  label = "불러오는 중",
  size = 16,
  className = "",
}: {
  label?: string | null;
  size?: number;
  className?: string;
}) {
  return (
    <div className={`flex items-center justify-center gap-2 ${className}`} role="status" aria-live="polite">
      <span
        className="spinner-ring inline-block shrink-0 rounded-full"
        style={{ width: size, height: size, border: "2px solid rgba(255,255,255,0.15)", borderTopColor: "#ffffff" }}
      />
      {label && <span className="font-cond text-xs text-ink-3 leading-none">{label}</span>}
    </div>
  );
}
