"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { TopProgressBar, InlineSpinner } from "@/components/shared/LoadingUI";

export default function Home() {
  const router = useRouter();

  useEffect(() => {
    getCurrentUser().then((user) => {
      if (!user) {
        router.replace("/login");
      } else if (user.role === "trainer") {
        router.replace("/trainer");
      } else {
        router.replace("/member");
      }
    });
  }, [router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-pt-0">
      <TopProgressBar />
      <InlineSpinner label="불러오는 중" size={22} />
    </div>
  );
}
