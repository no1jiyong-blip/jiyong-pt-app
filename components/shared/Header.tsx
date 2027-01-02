"use client";

import { useState } from "react";
import { LogOut, Settings } from "lucide-react";
import { useRouter } from "next/navigation";
import { logout } from "@/lib/auth";
import { ChangePasswordModal } from "@/components/shared/ChangePasswordModal";

interface Props {
  greeting: string;
  name: string;
}

export function PageHeader({ greeting, name }: Props) {
  const router = useRouter();
  const [showChangePassword, setShowChangePassword] = useState(false);
  const handleLogout = async () => {
    await logout();
    router.replace("/login");
  };

  return (
    <header className="px-6 pt-10 pb-2 flex items-start justify-between gap-3 safe-pt">
      <div className="flex flex-col gap-1 min-w-0">
        <h1 className="font-display text-2xl text-ink-0 tracking-wider leading-none truncate">
          {name}
        </h1>
        <p className="font-cond text-ink-3 text-sm leading-none">
          {greeting}
        </p>
      </div>

      <div className="flex items-center gap-2 shrink-0 mt-1">
        <button
          onClick={() => setShowChangePassword(true)}
          className="w-10 h-10 rounded-xl flex items-center justify-center text-ink-2 hover:text-ink-0 transition-colors"
          style={{ background: "rgba(20,20,20,0.6)", border: "1px solid rgba(255,255,255,0.05)" }}
          aria-label="비밀번호 변경"
        >
          <Settings size={16} />
        </button>
        <button
          onClick={handleLogout}
          className="w-10 h-10 rounded-xl flex items-center justify-center text-ink-2 hover:text-ink-0 transition-colors"
          style={{ background: "rgba(20,20,20,0.6)", border: "1px solid rgba(255,255,255,0.05)" }}
          aria-label="로그아웃"
        >
          <LogOut size={16} />
        </button>
      </div>

      {showChangePassword && (
        <ChangePasswordModal onClose={() => setShowChangePassword(false)} />
      )}
    </header>
  );
}
