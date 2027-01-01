"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";

export interface JournalMemberOption {
  id: string;
  name: string;
  isActive: boolean; // false면 시트 안에서 "종료 · 비활성 회원"으로 분리
}

/* 운동일지 탭 상단 회원 선택 — 가로 칩 두 줄 대신 단일 선택 바 하나로 줄이고,
   탭하면 뜨는 시트 안에서 활성/비활성 회원을 분리해 보여준다(토스 스타일) */
export function JournalMemberSelector({
  members,
  selectedMemberId,
  onSelectMember,
}: {
  members: JournalMemberOption[];
  selectedMemberId: string | null;
  onSelectMember: (memberId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const activeMembers = members.filter((m) => m.isActive);
  const inactiveMembers = members.filter((m) => !m.isActive);
  const selected = members.find((m) => m.id === selectedMemberId) ?? null;

  if (members.length === 0) {
    return <p className="text-ink-3 font-cond text-sm text-center py-4">등록된 회원이 없습니다</p>;
  }

  const pick = (id: string) => {
    onSelectMember(id);
    setOpen(false);
  };

  const renderRow = (m: JournalMemberOption, muted: boolean) => {
    const active = m.id === selectedMemberId;
    return (
      <button
        key={m.id}
        type="button"
        onClick={() => pick(m.id)}
        className="tap-haptic w-full rounded-xl px-3.5 py-2.5 text-left font-cond font-semibold text-sm"
        style={active ? { background: "var(--ink-0)", color: "var(--pt-0)" } : { color: muted ? "var(--ink-4)" : "var(--ink-1)" }}
      >
        {m.name}
      </button>
    );
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="tap-haptic w-full flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5"
        style={{ background: "#141414", border: "1px solid rgba(255,255,255,0.06)" }}
      >
        <span className="font-cond font-bold text-sm text-ink-0 truncate">
          {selected ? selected.name : "회원 선택"}
        </span>
        <ChevronDown size={14} className="text-ink-3 shrink-0" />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70"
          onClick={(e) => e.target === e.currentTarget && setOpen(false)}
        >
          <div
            className="w-full max-w-md max-h-[75vh] overflow-y-auto anim-fade-slide p-5"
            style={{ background: "#19191F", borderRadius: "24px 24px 0 0", paddingBottom: "calc(20px + env(safe-area-inset-bottom))" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 rounded-full" style={{ width: 40, height: 4, background: "var(--pt-5)" }} />
            <h3 className="font-cond font-bold text-ink-0 mb-2" style={{ fontSize: 15 }}>회원 선택</h3>
            <div className="flex flex-col gap-0.5">
              {activeMembers.map((m) => renderRow(m, false))}
            </div>
            {inactiveMembers.length > 0 && (
              <div className="mt-3 pt-3" style={{ borderTop: "1px solid rgba(255,255,255,0.08)" }}>
                <p className="mb-1.5 text-[11px] font-cond text-ink-4">종료 · 비활성 회원</p>
                <div className="flex flex-col gap-0.5">
                  {inactiveMembers.map((m) => renderRow(m, true))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
