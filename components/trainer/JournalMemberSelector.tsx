"use client";

export interface JournalMemberOption {
  id: string;
  name: string;
  isActive: boolean; // false면 목록 맨 아래 "종료 · 비활성 회원"으로 분리
}

/* 운동일지 탭 상단 회원 선택 — 활성 회원은 가로 칩으로 바로 전환,
   수업이 끝난(잔여 세션 0) 비활성 회원은 하단에 별도로 분리해 둔다 */
export function JournalMemberSelector({
  members,
  selectedMemberId,
  onSelectMember,
}: {
  members: JournalMemberOption[];
  selectedMemberId: string | null;
  onSelectMember: (memberId: string) => void;
}) {
  const activeMembers = members.filter((m) => m.isActive);
  const inactiveMembers = members.filter((m) => !m.isActive);

  const renderChip = (m: JournalMemberOption) => {
    const active = m.id === selectedMemberId;
    return (
      <button
        key={m.id}
        type="button"
        onClick={() => onSelectMember(m.id)}
        className="tap-haptic shrink-0 rounded-xl px-3 py-1.5 text-xs font-cond font-bold transition-colors"
        style={active ? { background: "rgba(211,255,82,0.15)", color: "var(--volt)" } : { background: "var(--pt-2)", color: "var(--ink-3)" }}
      >
        {m.name}
      </button>
    );
  };

  if (members.length === 0) {
    return <p className="text-ink-3 font-cond text-sm text-center py-4">등록된 회원이 없습니다</p>;
  }

  return (
    <div className="flex flex-col gap-2">
      {/* 활성 회원 가로 선택 */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" }}>
        {activeMembers.length === 0 ? (
          <p className="text-ink-4 font-cond text-xs py-1.5">활성 회원이 없습니다</p>
        ) : (
          activeMembers.map(renderChip)
        )}
      </div>

      {/* 종료/비활성 회원은 맨 아래 별도 영역으로 분리 */}
      {inactiveMembers.length > 0 && (
        <div className="pt-2" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
          <p className="mb-1.5 text-[11px] font-cond text-ink-4">종료 · 비활성 회원</p>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1" style={{ scrollbarWidth: "none", opacity: 0.7 }}>
            {inactiveMembers.map(renderChip)}
          </div>
        </div>
      )}
    </div>
  );
}
