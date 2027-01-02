"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Settings, Search, Plus, Check, Shuffle, ChevronLeft, ChevronRight } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { getCurrentUser, logout } from "@/lib/auth";
import type { Member, Session, RegistrationEvent } from "@/lib/types";
import { getTodayISO, addDaysISO, daysUntilISO, addMonthsISO } from "@/lib/utils";
import { matchesMemberNameOrChosung } from "@/lib/koreanSearch";
import { resolveMemberAge, resolveAgeGroupLabel } from "@/lib/trainerStatistics";
import { toKoreanErrorMessage } from "@/lib/errorMessages";
import { Calendar } from "@/components/trainer/Calendar";
import { RosterCard } from "@/components/trainer/RosterCard";
import { IntegratedRegistrationSection } from "@/components/trainer/IntegratedRegistrationSection";
import { TrainerJournalSection } from "@/components/trainer/TrainerJournalSection";
import { ChangePasswordModal } from "@/components/shared/ChangePasswordModal";
import { TrainerBottomNav, type TrainerTabKey } from "@/components/trainer/TrainerBottomNav";
import { StatsDashboard } from "@/components/trainer/StatsDashboard";
import { Input } from "@/components/ui/input";
import { MODAL_INPUT, modalCtaClass, modalCancelClass, modalSegmentClass } from "@/lib/uiPresets";

/* 만료일 D-day 배지 — 설정 안 됨: 표시 안 함 / 지남: 만료 / 7일 이내: 임박 강조 / 그 외: 조용한 날짜 표기 */
function ExpiryBadge({ membershipEndDate }: { membershipEndDate: string | null }) {
  if (!membershipEndDate) return null;
  const dLeft = daysUntilISO(membershipEndDate);
  const label = dLeft < 0 ? "만료" : dLeft === 0 ? "D-DAY" : `D-${dLeft}`;
  const imminent = dLeft <= 7;
  return (
    <span
      className="inline-flex items-center px-1.5 py-0.5 rounded-md font-cond font-bold text-[9px] leading-none shrink-0"
      style={
        imminent
          ? { background: "rgba(255,59,59,0.1)", color: "var(--danger)" }
          : { background: "rgba(255,255,255,0.04)", color: "var(--ink-3)" }
      }
    >
      {label}
    </span>
  );
}

export default function TrainerDashboard() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TrainerTabKey>("schedule");
  const [members, setMembers] = useState<Member[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [registrationEvents, setRegistrationEvents] = useState<RegistrationEvent[]>([]);
  const [exerciseScores, setExerciseScores] = useState<{ session_id: string; score: number | null }[]>([]);
  const [selectedDate, setSelectedDate] = useState(getTodayISO());
  const [journalMemberId, setJournalMemberId] = useState<string | null>(null);
  const [journalFocusSessionId, setJournalFocusSessionId] = useState<string | null>(null);
  const [showAddSession, setShowAddSession] = useState(false);
  const [showAddMember, setShowAddMember] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [memberSearch, setMemberSearch] = useState("");
  const [trackFilter, setTrackFilter] = useState<"all" | "rehab_senior" | "strength">("all");
  const [imminentOnly, setImminentOnly] = useState(false);
  // 기본은 활성 회원만 — "비활성" 칩을 눌렀을 때만 명시적으로 비활성 처리된
  // 회원 목록으로 전환된다(잔여 0회만으로는 비활성으로 보지 않음)
  const [showInactive, setShowInactive] = useState(false);
  // 통계 탭의 성별/나이 분포 항목을 탭하면 회원 탭으로 넘어와 해당 조건으로 바로 좁혀볼 수 있게 함
  const [genderFilter, setGenderFilter] = useState<"all" | "male" | "female" | "unknown">("all");
  const [ageGroupFilter, setAgeGroupFilter] = useState<string | null>(null);
  // `회원` 탭 상단 뷰 전환 — 개별 회원 확인(목록) vs 한 화면 연속 등록·정산 처리
  const [membersView, setMembersView] = useState<"roster" | "registration">("roster");
  // 회원 상세 "통합 등록·정산에서 이어서 처리" 딥링크로 넘어왔을 때 미리 선택할 회원
  const [registrationPreselectId, setRegistrationPreselectId] = useState<string | null>(null);
  // 회원 리스트에서 바로 회차 충전/재등록 처리 — 상세 페이지로 이동하지 않고도 처리 가능하게 함

  const loadData = useCallback(async () => {
    const { data: m } = await supabase
      .from("members")
      .select("*")
      .order("created_at", { ascending: true });
    setMembers((m ?? []) as Member[]);

    const { data: s } = await supabase
      .from("sessions")
      .select("*")
      .order("date", { ascending: true });
    setSessions((s ?? []) as Session[]);

    /* 통계 탭의 재등록률 집계용 */
    const { data: reg } = await supabase.from("registration_events").select("*");
    setRegistrationEvents((reg ?? []) as RegistrationEvent[]);

    /* 통계 탭의 트랙별 평균 운동 점수 집계용 — 점수만 필요하므로 최소 컬럼만 조회 */
    const { data: ex } = await supabase.from("exercise_records").select("session_id, score");
    setExerciseScores((ex ?? []) as { session_id: string; score: number | null }[]);
  }, []);

  useEffect(() => {
    getCurrentUser().then((user) => {
      if (!user) {
        router.replace("/login");
        return;
      }
      if (user.role !== "trainer") {
        router.replace("/member");
        return;
      }
      loadData().finally(() => setLoading(false));
    });
  }, [router, loadData]);

  /* 회원 상세(캘린더·출석/등록·정산)에서 "운동일지 작성"/"스케줄에서
     관리·수정"/"통합 등록·정산에서 이어서 처리"로 넘어올 때의 딥링크 —
     /trainer?tab=journal&member=<id>&session=<id>,
     /trainer?tab=schedule&date=<date>,
     /trainer?tab=members&view=registration&member=<id>.
     useSearchParams 대신 window.location을 직접 읽어 Suspense 경계 없이도
     한 번만 처리하고, 처리 후 URL을 정리해 새로고침/뒤로가기 시 다시
     트리거되지 않게 한다 */
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const tab = params.get("tab");
    const memberParam = params.get("member");
    if (tab === "journal" && memberParam) {
      setActiveTab("journal");
      setJournalMemberId(memberParam);
      const sessionParam = params.get("session");
      if (sessionParam) setJournalFocusSessionId(sessionParam);
      window.history.replaceState(null, "", "/trainer");
    } else if (tab === "schedule") {
      setActiveTab("schedule");
      const dateParam = params.get("date");
      if (dateParam) setSelectedDate(dateParam);
      window.history.replaceState(null, "", "/trainer");
    } else if (tab === "members") {
      setActiveTab("members");
      if (params.get("view") === "registration") {
        setMembersView("registration");
        if (memberParam) setRegistrationPreselectId(memberParam);
      }
      window.history.replaceState(null, "", "/trainer");
    }
  }, []);

  const todaysSessions = useMemo(
    () =>
      sessions
        .filter((s) => s.date === selectedDate)
        .sort((a, b) => (a.time ?? "").localeCompare(b.time ?? "")),
    [sessions, selectedDate]
  );

  /* 운동일지 탭에 처음 진입했을 때 선택된 회원이 없으면 첫 활성 회원을 기본으로 띄워줌 */
  useEffect(() => {
    if (activeTab !== "journal" || journalMemberId || members.length === 0) return;
    const firstActive = members.find((m) => m.total_sessions - m.used_sessions > 0);
    setJournalMemberId((firstActive ?? members[0]).id);
  }, [activeTab, journalMemberId, members]);

  // 활성/비활성은 트레이너가 명시적으로 전환한 is_active 플래그만 본다 — 잔여
  // 세션이 0(만료)이어도 is_active가 false로 바뀌어 있지 않은 한 활성으로 남겨
  // 재등록을 깜빡하고 놓치지 않게 한다
  const activeMembers = useMemo(() => members.filter((m) => m.is_active !== false), [members]);
  const inactiveMembers = useMemo(() => members.filter((m) => m.is_active === false), [members]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    const currentYear = new Date().getFullYear();
    const pool = showInactive ? inactiveMembers : activeMembers;
    return pool.filter((m) => {
      if (trackFilter !== "all" && m.program_track !== trackFilter) return false;
      if (q && !matchesMemberNameOrChosung(m.name, q)) return false;
      if (!showInactive && imminentOnly) {
        const remaining = m.total_sessions - m.used_sessions;
        const expSoon = m.membership_end_date ? daysUntilISO(m.membership_end_date) <= 7 : false;
        if (remaining > 2 && !expSoon) return false;
      }
      if (genderFilter !== "all") {
        const g = m.gender ?? "unknown";
        if (g !== genderFilter) return false;
      }
      if (ageGroupFilter) {
        const age = resolveMemberAge(m.birth_date, currentYear);
        if (resolveAgeGroupLabel(age) !== ageGroupFilter) return false;
      }
      return true;
    });
  }, [activeMembers, inactiveMembers, showInactive, memberSearch, trackFilter, imminentOnly, genderFilter, ageGroupFilter]);

  const handleLogout = async () => {
    await logout();
    router.replace("/login");
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-pt-0">
        <p className="font-display text-3xl tracking-wide-3 text-volt anim-pulse">
          LOADING...
        </p>
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-pt-1">
      <div className="pt-container pb-36">
        {/* Header — 대분류 카테고리 줄 없이, 설정/로그아웃만 상시 노출 */}
        <header className="px-6 pt-10 pb-2 flex items-start justify-between gap-3 safe-pt">
          <div className="flex flex-col gap-3 min-w-0">
            <h1 className="font-display text-3xl text-ink-0 tracking-wider leading-none">
              {activeTab === "schedule" ? "스케줄 관리"
                : activeTab === "journal" ? "운동일지"
                : activeTab === "members" ? "회원 관리" : "통계"}
            </h1>
          </div>
          <div className="flex items-center gap-2 mt-1 shrink-0">
            <button
              onClick={() => setShowChangePassword(true)}
              className="w-12 h-12 rounded-full flex items-center justify-center text-ink-2 hover:text-ink-0 hover:bg-pt-3 transition-colors"
              aria-label="비밀번호 변경"
            >
              <Settings size={18} />
            </button>
            <button
              onClick={handleLogout}
              className="w-12 h-12 rounded-full flex items-center justify-center text-ink-2 hover:text-ink-0 hover:bg-pt-3 transition-colors"
              aria-label="로그아웃"
            >
              <LogOut size={18} />
            </button>
          </div>
        </header>

        {activeTab === "schedule" && (
          <div className="section-stack mt-12">
            {/* Calendar + Roster grid */}
            <div className="px-6 grid grid-cols-1 md:grid-cols-[340px_1fr] gap-8">
              {/* LEFT */}
              <div className="flex flex-col gap-5">
                <Calendar
                  sessions={sessions}
                  selectedDate={selectedDate}
                  onSelectDate={setSelectedDate}
                  onAddSession={() => setShowAddSession(true)}
                />
              </div>

              {/* RIGHT: Roster */}
              <section className="flex flex-col gap-6">
                <h2 className="flex items-baseline gap-2 font-cond font-bold leading-none text-ink-0" style={{ fontSize: 17 }}>
                  예정된 수업
                  <span className="font-cond font-bold leading-none text-ink-3" style={{ fontSize: 17 }}>
                    {todaysSessions.length}명
                  </span>
                </h2>

                {todaysSessions.length === 0 ? (
                  <div className="pt-card text-center py-12">
                    <p className="text-ink-3 font-cond">예정된 수업이 없습니다</p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-5">
                    {todaysSessions.map((s) => {
                      const m = members.find((mm) => mm.id === s.member_id);
                      if (!m) return null;
                      return (
                        <RosterCard
                          key={s.id}
                          member={m}
                          session={s}
                          onUpdate={loadData}
                          onOpenLiveRecord={() => {
                            setJournalMemberId(m.id);
                            setJournalFocusSessionId(s.id);
                            setActiveTab("journal");
                          }}
                        />
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {activeTab === "journal" && (
          <div className="section-stack mt-12">
            <TrainerJournalSection
              members={members}
              sessions={sessions}
              selectedMemberId={journalMemberId}
              onSelectMember={setJournalMemberId}
              focusSessionId={journalFocusSessionId}
              onFocusConsumed={() => setJournalFocusSessionId(null)}
              onUpdate={loadData}
            />
          </div>
        )}

        {activeTab === "members" && (
          <div className="mt-12">
            {/* 상단 뷰 전환 — 개별 회원 확인(회원 목록) ↔ 한 화면 연속 등록·정산 처리(통합 등록·정산) */}
            <div className="px-6 mb-6">
              <div className="flex items-center gap-1.5 rounded-xl p-1" style={{ background: "#141414", border: "1px solid rgba(255,255,255,0.06)" }}>
                {([
                  ["roster", "회원 목록"],
                  ["registration", "통합 등록·정산"],
                ] as [typeof membersView, string][]).map(([key, label]) => {
                  const active = membersView === key;
                  return (
                    <button
                      key={key}
                      onClick={() => setMembersView(key)}
                      className="tap-haptic flex-1 rounded-lg py-2.5 font-cond font-bold text-sm transition-colors"
                      style={active ? { background: "var(--ink-0)", color: "var(--pt-0)" } : { color: "var(--ink-3)" }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {membersView === "registration" ? (
              <IntegratedRegistrationSection
                members={members}
                sessions={sessions}
                registrationEvents={registrationEvents}
                onUpdate={loadData}
                initialMemberId={registrationPreselectId}
              />
            ) : (
            <div className="section-stack">
            <section className="px-6 flex flex-col gap-6">
              <div className="flex items-center justify-between gap-3">
                <h2 className="flex items-baseline gap-1.5 font-cond font-bold leading-none text-ink-0" style={{ fontSize: 17 }}>
                  활성 {activeMembers.length}명
                  <span className="font-cond font-semibold leading-none text-ink-4" style={{ fontSize: 12 }}>
                    전체 {members.length}명
                  </span>
                </h2>
                <button
                  onClick={() => setShowAddMember(true)}
                  className="tap-haptic shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-full font-cond font-bold text-[11px] leading-none bg-white/[0.04] text-ink-2"
                >
                  <Plus size={12} strokeWidth={3} />
                  새 회원
                </button>
              </div>

              {/* 검색 + 트랙 필터 — 굵은 외곽선 없이 가볍게 */}
              <div className="flex flex-col gap-2.5">
                <div
                  className="flex items-center gap-2 rounded-xl px-3.5 border border-white/[0.06]"
                  style={{ background: "#141414", height: 44 }}
                >
                  <Search size={15} className="text-ink-3 shrink-0" />
                  <input
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="이름으로 검색"
                    className="flex-1 bg-transparent outline-none font-cond text-sm text-ink-0 placeholder:text-ink-4"
                  />
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {([
                    ["all", "활성"],
                    ["rehab_senior", "시니어·재활"],
                    ["strength", "근력"],
                  ] as [typeof trackFilter, string][]).map(([key, label]) => {
                    const active = !showInactive && trackFilter === key;
                    return (
                      <button
                        key={key}
                        onClick={() => { setShowInactive(false); setTrackFilter(key); }}
                        className={`tap-haptic rounded-full px-3 py-1.5 font-cond font-bold text-[11px] leading-none transition-colors border ${active ? "" : "border-white/[0.06]"}`}
                        style={
                          active
                            ? { background: "var(--ink-0)", color: "var(--pt-0)" }
                            : { background: "transparent", color: "var(--ink-3)" }
                        }
                      >
                        {label}
                      </button>
                    );
                  })}
                  <button
                    onClick={() => setImminentOnly((v) => !v)}
                    disabled={showInactive}
                    className={`tap-haptic rounded-full px-3 py-1.5 font-cond font-bold text-[11px] leading-none transition-colors border disabled:opacity-40 ${imminentOnly ? "" : "border-white/[0.06]"}`}
                    style={
                      imminentOnly
                        ? { background: "rgba(255,59,59,0.1)", color: "var(--danger)", borderColor: "rgba(255,59,59,0.35)" }
                        : { background: "transparent", color: "var(--ink-3)" }
                    }
                  >
                    재등록 임박만
                  </button>
                  <button
                    onClick={() => setShowInactive((v) => !v)}
                    className={`tap-haptic rounded-full px-3 py-1.5 font-cond font-bold text-[11px] leading-none transition-colors border ${showInactive ? "" : "border-white/[0.06]"}`}
                    style={
                      showInactive
                        ? { background: "var(--ink-0)", color: "var(--pt-0)" }
                        : { background: "transparent", color: "var(--ink-3)" }
                    }
                  >
                    비활성 ({inactiveMembers.length})
                  </button>
                </div>

                {/* 통계 탭에서 넘어온 성별/나이 분포 필터 — 켜져 있을 때만 노출하고 한 번에 해제 가능 */}
                {(genderFilter !== "all" || ageGroupFilter) && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className="rounded-full px-3 py-1.5 font-cond font-bold text-[11px] leading-none"
                      style={{ background: "var(--ink-0)", color: "var(--pt-0)" }}
                    >
                      {genderFilter === "male" ? "남성" : genderFilter === "female" ? "여성" : genderFilter === "unknown" ? "성별 미입력" : null}
                      {genderFilter !== "all" && ageGroupFilter ? " · " : ""}
                      {ageGroupFilter}
                    </span>
                    <button
                      onClick={() => { setGenderFilter("all"); setAgeGroupFilter(null); }}
                      className="tap-haptic rounded-full px-3 py-1.5 font-cond font-bold text-[11px] leading-none text-ink-3 border border-white/[0.06]"
                    >
                      필터 해제
                    </button>
                  </div>
                )}
              </div>

              <div className="rounded-2xl overflow-hidden border border-white/[0.06]" style={{ background: "#141414" }}>
                {filteredMembers.length === 0 ? (
                  <div className="text-center py-9">
                    <p className="text-ink-3 font-cond text-sm">
                      {showInactive ? "비활성 회원이 없습니다" : "조건에 맞는 회원이 없습니다"}
                    </p>
                  </div>
                ) : (
                <div className="divide-y divide-white/[0.06]">
                  {filteredMembers.map((m) => {
                    const remaining = Math.max(0, m.total_sessions - m.used_sessions);
                    return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => router.push(`/trainer/member/${m.id}`)}
                      className="tap-haptic w-full flex items-center gap-3.5 px-4 py-2.5 text-left transition-colors active:bg-white/[0.03]"
                    >
                      <div className="flex-1 min-w-0 flex items-center gap-1.5 flex-wrap">
                        <p className="font-cond font-bold text-ink-0 text-sm leading-none truncate">
                          {m.name}
                        </p>
                        <span
                          className="inline-flex items-center px-1.5 py-0.5 rounded-md font-cond font-bold text-[9px] leading-none shrink-0"
                          style={
                            m.program_track === "rehab_senior"
                              ? { background: "rgba(255,255,255,0.05)", color: "var(--ink-3)" }
                              : { background: "rgba(255,255,255,0.05)", color: "var(--ink-2)" }
                          }
                        >
                          {m.program_track === "rehab_senior" ? "시니어·재활" : "근력"}
                        </span>
                        <ExpiryBadge membershipEndDate={m.membership_end_date} />
                      </div>
                      {/* 잔여 횟수 + 누적 진행 횟수 — 과한 색 강조 없이 차분한 톤으로.
                          불편·주의 부위/최근 수업은 회원 상세(정보·CS, 캘린더·출석)에서 확인 */}
                      <div className="shrink-0 flex flex-col items-end gap-0.5">
                        <span className="flex items-baseline gap-1">
                          <span className="font-cond font-bold tabular-nums leading-none text-ink-0" style={{ fontSize: 15 }}>
                            {remaining}
                          </span>
                          <span className="text-xs font-cond font-semibold text-ink-3 leading-none">회 남음</span>
                        </span>
                        <span className="text-[10px] font-cond text-ink-4 tabular-nums leading-none">
                          {m.used_sessions}회 진행 · 전체 {m.total_sessions}회
                        </span>
                      </div>
                    </button>
                    );
                  })}
                </div>
                )}
              </div>
            </section>
            </div>
            )}
          </div>
        )}

        {activeTab === "stats" && (
          <div className="mt-12">
            <StatsDashboard
              members={members}
              sessions={sessions}
              registrationEvents={registrationEvents}
              exerciseScores={exerciseScores}
              onSelectTrack={(track) => { setTrackFilter(track); setActiveTab("members"); }}
              onSelectGender={(g) => { setGenderFilter(g); setActiveTab("members"); }}
              onSelectAgeGroup={(label) => { setAgeGroupFilter(label); setActiveTab("members"); }}
              onViewImminentMembers={() => { setImminentOnly(true); setActiveTab("members"); }}
            />
          </div>
        )}
      </div>

      <TrainerBottomNav active={activeTab} onChange={setActiveTab} />

      {/* Modals */}
      {showAddSession && (
        <AddSessionModal
          members={members}
          sessions={sessions}
          defaultDate={selectedDate}
          onClose={() => setShowAddSession(false)}
          onSaved={loadData}
        />
      )}

      {showAddMember && (
        <AddMemberModal
          onClose={() => setShowAddMember(false)}
          onSaved={loadData}
        />
      )}

      {showChangePassword && (
        <ChangePasswordModal onClose={() => setShowChangePassword(false)} />
      )}
    </main>
  );
}

/* ─── Add Session Modal ──────────────────── */
// 회원 기록이 없는 신규 회원에게 보여줄 기본 추천 시간대
const DEFAULT_TIME_SUGGESTIONS = ["09:00", "10:00", "14:00", "19:00"];
// 전체 시간대 원탭 그리드 — 07시~21시, 1시간 단위(세밀한 조정은 -30분/+30분 스테퍼로)
const HOURLY_TIME_SLOTS = Array.from({ length: 15 }, (_, i) => `${String(i + 7).padStart(2, "0")}:00`);

const SLIM_FIELD_STYLE: React.CSSProperties = {
  minHeight: 0,
  height: 44,
  borderRadius: 12,
  border: "1px solid rgba(255,255,255,0.08)",
  background: "var(--pt-4)",
  padding: "0 14px",
  lineHeight: "44px",
  colorScheme: "dark",
};

// "HH:MM" 문자열에 분 단위를 더하고 하루 범위(00:00~23:30) 안에서 순환시킨다 — 시간 스테퍼용
function shiftTime(time: string, deltaMinutes: number): string {
  const [h, m] = time.split(":").map(Number);
  const total = ((h * 60 + m + deltaMinutes) % (24 * 60) + 24 * 60) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

// 넉넉한 터치 영역의 날짜 선택용 미니 캘린더 — 요일별로 바로 탭해서 고를 수 있다
function MiniDatePicker({ date, onSelectDate }: { date: string; onSelectDate: (d: string) => void }) {
  const [cal, setCal] = useState(() => {
    const [y, m] = date.split("-").map(Number);
    return new Date(y, (m || 1) - 1, 1);
  });
  const year = cal.getFullYear();
  const month = cal.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const pad = (n: number) => String(n).padStart(2, "0");
  const toISO = (day: number) => `${year}-${pad(month + 1)}-${pad(day)}`;
  const cells: (number | null)[] = [
    ...Array(firstDay).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  const today = getTodayISO();

  return (
    <div className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: "var(--pt-2)" }}>
      <div className="flex items-center justify-between">
        <span className="font-cond text-xs font-bold tabular-nums text-ink-1">{year}년 {month + 1}월</span>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setCal(new Date(year, month - 1, 1))} aria-label="이전 달" className="tap-haptic p-1 text-ink-3 hover:text-ink-0">
            <ChevronLeft size={13} />
          </button>
          <button type="button" onClick={() => setCal(new Date(year, month + 1, 1))} aria-label="다음 달" className="tap-haptic p-1 text-ink-3 hover:text-ink-0">
            <ChevronRight size={13} />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {["일", "월", "화", "수", "목", "금", "토"].map((d) => (
          <div key={d} className="text-center text-[9px] font-cond text-ink-4 opacity-50 leading-none py-0.5">{d}</div>
        ))}
        {cells.map((day, i) => {
          if (!day) return <div key={`e-${i}`} className="h-10" />;
          const iso = toISO(day);
          const active = iso === date;
          const isToday = iso === today;
          return (
            <button
              key={iso}
              type="button"
              onClick={() => onSelectDate(iso)}
              className="tap-haptic h-10 rounded-lg flex items-center justify-center font-cond text-xs font-bold tabular-nums transition-colors"
              style={
                active
                  ? { background: "#ffffff", color: "#111111" }
                  : { color: "var(--ink-1)", border: isToday ? "1px solid rgba(255,255,255,0.25)" : "1px solid transparent" }
              }
            >
              {day}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function AddSessionModal({
  members,
  sessions,
  defaultDate,
  onClose,
  onSaved,
}: {
  members: Member[];
  sessions: Session[];
  defaultDate: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [memberId, setMemberId] = useState(members[0]?.id ?? "");
  const [memberQuery, setMemberQuery] = useState("");
  const [date, setDate] = useState(defaultDate);
  const [time, setTime] = useState("10:00");
  const [saving, setSaving] = useState(false);

  // 이름 일부 또는 초성만 입력해도(예: "김민수" -> "ㄱㅁㅅ") 바로 걸러지도록 연결
  const filteredMembers = useMemo(
    () => members.filter((m) => matchesMemberNameOrChosung(m.name, memberQuery)),
    [members, memberQuery]
  );
  const selectedMember = members.find((m) => m.id === memberId) ?? null;

  // 선택한 회원이 과거에 가장 많이 참석한 시간대 상위 4개 — 취소 건은 제외.
  // 기록이 없는 신규 회원은 기본 추천 시간대로 대체
  const frequentTimes = useMemo(() => {
    if (!memberId) return [];
    const tally = new Map<string, number>();
    sessions.forEach((s) => {
      if (s.member_id !== memberId || !s.time || s.status === "cancelled") return;
      tally.set(s.time, (tally.get(s.time) ?? 0) + 1);
    });
    return [...tally.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([t, count]) => ({ time: t, count }));
  }, [sessions, memberId]);
  const timeSuggestions = frequentTimes.length > 0
    ? frequentTimes
    : DEFAULT_TIME_SUGGESTIONS.map((t) => ({ time: t, count: 0 }));

  // 선택한 날짜에 이미 다른 수업이 잡혀 있는 시간대 — 전체 시간대 그리드에서 흐리게 표시해 중복 등록 방지
  const bookedTimes = useMemo(() => {
    return new Set(
      sessions
        .filter((s) => s.date === date && s.status !== "cancelled" && s.time)
        .map((s) => s.time as string)
    );
  }, [sessions, date]);

  const save = async () => {
    if (!memberId) return;
    setSaving(true);
    try {
      const { data: existing } = await supabase
        .from("sessions")
        .select("session_number")
        .eq("member_id", memberId)
        .order("session_number", { ascending: false })
        .limit(1);

      const nextNum =
        existing && existing.length > 0
          ? (existing[0].session_number ?? 0) + 1
          : 1;

      const { error } = await supabase.from("sessions").insert({
        member_id: memberId,
        date,
        time,
        status: "scheduled",
        session_number: nextNum,
      });
      if (error) { alert(`저장 실패: ${toKoreanErrorMessage(error)}`); return; }

      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)" }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      {/* 바깥 테두리를 기존 volt 톤 대신 무채색으로 — glass-modal 클래스(공용)는 그대로 두고 이 모달만 인라인으로 덮어씀 */}
      <div
        className="glass-modal w-full max-w-md max-h-[88vh] overflow-y-auto p-6 flex flex-col gap-5 anim-fade-slide"
        style={{ border: "1px solid rgba(255,255,255,0.1)" }}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-2xl text-ink-0 tracking-wider leading-none">
            새 수업 일정
          </h3>
          {selectedMember && (
            <span
              className="shrink-0 rounded-full px-3 py-1 text-xs font-cond font-bold truncate"
              style={{ background: "rgba(255,255,255,0.12)", color: "#ffffff" }}
            >
              {selectedMember.name}
            </span>
          )}
        </div>

        <div className="flex flex-col gap-2.5">
          <label className="text-xs font-cond text-ink-2 leading-none tracking-wide-2 uppercase">
            회원
          </label>
          <input
            type="text"
            value={memberQuery}
            onChange={(e) => setMemberQuery(e.target.value)}
            placeholder="이름 또는 초성"
            className="pt-input-slim w-full"
            style={SLIM_FIELD_STYLE}
          />
          <div className="flex flex-col gap-1 max-h-[168px] overflow-y-auto rounded-xl" style={{ background: "var(--pt-2)" }}>
            {filteredMembers.length === 0 ? (
              <p className="py-3 text-center text-xs font-cond text-ink-4">일치하는 회원이 없습니다</p>
            ) : (
              filteredMembers.map((m) => {
                const active = m.id === memberId;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => { setMemberId(m.id); setMemberQuery(""); }}
                    className="tap-haptic flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm font-cond font-semibold text-left rounded-lg transition-colors"
                    style={
                      active
                        ? { background: "#222222", border: "1px solid rgba(255,255,255,0.12)", color: "var(--ink-0)" }
                        : { border: "1px solid transparent", color: "var(--ink-1)" }
                    }
                  >
                    {m.name}
                    {active && <Check size={14} className="shrink-0" style={{ color: "#ffffff" }} />}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* 날짜 — 빠른 선택 칩 + 터치 영역 넉넉한 미니 캘린더로 기본 date 인풋 의존도를 낮춤 */}
        <div className="flex flex-col gap-2.5 min-w-0">
          <label className="text-xs font-cond text-ink-2 leading-none tracking-wide-2 uppercase">
            날짜
          </label>
          <div className="flex items-center gap-1.5 flex-wrap">
            {([
              ["오늘", getTodayISO()],
              ["내일", addDaysISO(getTodayISO(), 1)],
              ["모레", addDaysISO(getTodayISO(), 2)],
              ["+1주", addDaysISO(getTodayISO(), 7)],
            ] as [string, string][]).map(([label, value]) => {
              const active = date === value;
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => setDate(value)}
                  className="tap-haptic rounded-full px-3 py-1.5 font-cond font-bold text-[11px] leading-none transition-colors"
                  style={
                    active
                      ? { background: "#ffffff", color: "#111111" }
                      : { background: "var(--pt-2)", color: "var(--ink-3)", border: "1px solid rgba(255,255,255,0.07)" }
                  }
                >
                  {label}
                </button>
              );
            })}
          </div>
          <MiniDatePicker date={date} onSelectDate={setDate} />
        </div>

        {/* 시간 — 자주 오는 시간(또는 추천 시간대) 우선 칩 + 전체 시간대 그리드 + ±30분 스테퍼 */}
        <div className="flex flex-col gap-2.5 min-w-0">
          <label className="text-xs font-cond text-ink-2 leading-none tracking-wide-2 uppercase">
            시간
          </label>

          <div className="flex flex-col gap-1.5">
            <span className="text-[10px] font-cond text-ink-4 uppercase tracking-wide-2">
              {frequentTimes.length > 0 ? "자주 오는 시간" : "추천 시간대"}
            </span>
            <div className="flex items-center gap-1.5 flex-wrap">
              {timeSuggestions.map(({ time: t, count }: { time: string; count: number }) => {
                const active = time === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTime(t)}
                    className="tap-haptic rounded-full px-3 py-1.5 font-cond font-bold text-xs tabular-nums transition-colors"
                    style={
                      active
                        ? { background: "#ffffff", color: "#111111" }
                        : { background: "var(--pt-2)", color: "var(--ink-2)", border: "1px solid rgba(255,255,255,0.07)" }
                    }
                  >
                    {t}{count > 0 ? ` · ${count}회` : ""}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {HOURLY_TIME_SLOTS.map((slot) => {
              const active = time === slot;
              const booked = bookedTimes.has(slot);
              return (
                <button
                  key={slot}
                  type="button"
                  disabled={booked}
                  onClick={() => setTime(slot)}
                  className="tap-haptic rounded-lg text-xs font-cond font-bold tabular-nums transition-colors disabled:opacity-35"
                  style={{
                    height: 34,
                    ...(active
                      ? { background: "#ffffff", color: "#111111" }
                      : { background: "var(--pt-2)", color: "var(--ink-3)", border: "1px solid rgba(255,255,255,0.07)" }),
                  }}
                >
                  {booked ? "예약됨" : slot}
                </button>
              );
            })}
          </div>

          {/* 미세 조정 — 그리드 시간에서 30분 단위로 당기거나 미룰 때 */}
          <div className="flex items-center justify-between gap-2 rounded-xl px-2" style={{ height: 44, background: "var(--pt-4)", border: "1px solid rgba(255,255,255,0.08)" }}>
            <button
              type="button"
              onClick={() => setTime((t) => shiftTime(t, -30))}
              className="tap-haptic rounded-lg px-3 py-1.5 font-cond font-bold text-xs text-ink-2 hover:text-ink-0"
            >
              -30분
            </button>
            <span className="font-cond text-base font-bold tabular-nums text-ink-0">{time}</span>
            <button
              type="button"
              onClick={() => setTime((t) => shiftTime(t, 30))}
              className="tap-haptic rounded-lg px-3 py-1.5 font-cond font-bold text-xs text-ink-2 hover:text-ink-0"
            >
              +30분
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button onClick={save} disabled={saving} className={modalCtaClass(saving)}>
            {saving ? "추가 중..." : "추가"}
          </button>
          <button onClick={onClose} className={modalCancelClass()}>
            취소
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─── Add Member Modal ── 성별/생년월일 신규 ─── */
function AddMemberModal({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [goal, setGoal] = useState("");
  // 문자열로 들고 있다가 제출 시점에만 숫자로 변환 — number state로 두면
  // "0" 뒤에 이어 입력할 때 일부 모바일 웹뷰에서 "020"처럼 앞자리 0이
  // 남는 문제가 있어, 입력마다 선행 0을 직접 정리해 준다
  const [totalSessions, setTotalSessions] = useState("20");
  const [startDate, setStartDate] = useState(getTodayISO());
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [notes, setNotes] = useState("");
  const [gender, setGender] = useState<"male" | "female" | "">("");
  const [birthDate, setBirthDate] = useState("");
  const [programTrack, setProgramTrack] = useState<"rehab_senior" | "strength">("strength");
  const [membershipEndDate, setMembershipEndDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleTotalSessionsChange = (raw: string) => {
    const digitsOnly = raw.replace(/[^0-9]/g, "");
    const normalized = digitsOnly === "" ? "" : String(Number(digitsOnly));
    setTotalSessions(normalized);
  };

  // 트레이너가 말로 쉽게 전달할 수 있도록 숫자 6자리로 자동 생성
  // (Supabase Auth 최소 길이 6자를 항상 만족)
  const generatePassword = () => {
    setPassword(String(Math.floor(100000 + Math.random() * 900000)));
  };

  const save = async () => {
    if (!name.trim() || !username.trim() || !password.trim()) {
      setError("이름, 아이디, 비밀번호는 필수입니다");
      return;
    }
    // Supabase Auth 프로젝트 기본 정책상 비밀번호는 최소 6자 이상이어야
    // 계정 생성이 통과된다 — 여기서 미리 막아야 "회원은 만들어졌는데 계정
    // 생성만 실패" 같은 혼란스러운 상황을 피할 수 있다
    if (password.trim().length < 6) {
      setError("비밀번호는 최소 6자 이상이어야 합니다 (Supabase 인증 정책)");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        setError("세션이 만료되었습니다. 다시 로그인해주세요");
        return;
      }

      const res = await fetch("/api/auth/create-member", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          goal: goal.trim(),
          startDate,
          totalSessions: Number(totalSessions) || 0,
          notes: notes.trim(),
          gender,
          birthDate,
          username: username.trim(),
          password: password.trim(),
          programTrack,
          membershipEndDate: membershipEndDate || null,
        }),
      });
      const result = await res.json();

      if (!res.ok) {
        setError(result.error ?? "회원 등록에 실패했습니다. 잠시 후 다시 시도해 주세요.");
        return;
      }

      onSaved();
      onClose();
    } catch (e) {
      setError(toKoreanErrorMessage(e, "네트워크 연결을 확인한 뒤 다시 시도해 주세요."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/85 backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full md:max-w-md max-h-[92vh] overflow-y-auto overflow-x-hidden bg-pt-3 anim-fade-slide flex flex-col gap-4 p-7 safe-pb box-border border border-white/10 rounded-3xl">
        <h3 className="font-display text-2xl text-ink-0 tracking-wider leading-none">
          새 회원 등록
        </h3>

        <Input
          placeholder="이름 *"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={MODAL_INPUT}
        />

        <div className="grid grid-cols-2 gap-3 w-full min-w-0 max-w-full overflow-hidden box-border">
          <Input
            placeholder="아이디 *"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className={`w-full min-w-0 max-w-full box-border ${MODAL_INPUT}`}
          />
          <div className="flex flex-col gap-1.5 min-w-0">
            <Input
              placeholder="비밀번호 *"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={`w-full min-w-0 max-w-full box-border ${MODAL_INPUT}`}
            />
            <button
              type="button"
              onClick={generatePassword}
              className="tap-haptic self-start flex items-center gap-1 text-[10px] font-cond font-bold text-ink-3 hover:text-volt"
            >
              <Shuffle size={10} />
              자동 생성
            </button>
          </div>
        </div>
        <p className="text-[10px] font-cond text-ink-4 leading-none -mt-2.5">
          최소 6자 이상 (Supabase 인증 정책)
        </p>

        {/* 성별 / 생년월일 — NEW */}
        <div className="grid grid-cols-2 gap-3 w-full min-w-0 max-w-full overflow-hidden box-border">
          <div className="flex flex-col gap-2.5 min-w-0">
            <label className="text-xs font-cond text-ink-2 leading-none tracking-wide-2 uppercase">
              성별
            </label>
            <select
              value={gender}
              onChange={(e) => setGender(e.target.value as "male" | "female" | "")}
              className={`pt-input w-full min-w-0 max-w-full box-border ${MODAL_INPUT}`}
            >
              <option value="">선택안함</option>
              <option value="male">남성</option>
              <option value="female">여성</option>
            </select>
          </div>
          <div className="flex flex-col gap-2.5 min-w-0 overflow-hidden">
            <label className="text-xs font-cond text-ink-2 leading-none tracking-wide-2 uppercase">
              생년월일
            </label>
            <Input
              type="date"
              value={birthDate}
              onChange={(e) => setBirthDate(e.target.value)}
              className={`w-full min-w-0 max-w-full box-border ${MODAL_INPUT}`}
              style={{ colorScheme: "dark" }}
            />
          </div>
        </div>

        {/* 프로그램 트랙 — NEW */}
        <div className="flex flex-col gap-2.5">
          <label className="text-xs font-cond text-ink-2 leading-none tracking-wide-2 uppercase">
            프로그램 트랙
          </label>
          <div className="flex items-center gap-1.5">
            {([
              ["rehab_senior", "시니어·재활"],
              ["strength", "근력"],
            ] as [typeof programTrack, string][]).map(([key, label]) => {
              const active = programTrack === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setProgramTrack(key)}
                  className={modalSegmentClass(active, "tap-haptic flex-1 rounded-xl py-2.5 font-cond font-bold text-sm transition-colors")}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <Input
          placeholder="전화번호"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          className={MODAL_INPUT}
        />
        <Input
          placeholder="운동 목표"
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          className={MODAL_INPUT}
        />

        <div className="grid grid-cols-2 gap-3 w-full min-w-0 max-w-full overflow-hidden box-border">
          <div className="flex flex-col gap-2.5 min-w-0">
            <label className="text-xs font-cond text-ink-2 leading-none tracking-wide-2 uppercase">
              총 세션
            </label>
            <div className="flex items-center gap-1 flex-wrap">
              {[10, 20, 30, 50].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setTotalSessions(String(n))}
                  className={modalSegmentClass(totalSessions === String(n), "tap-haptic px-2 py-1 rounded-md font-cond font-bold text-[10px] leading-none transition-colors")}
                >
                  {n}회
                </button>
              ))}
            </div>
            <Input
              type="number"
              inputMode="numeric"
              value={totalSessions}
              onChange={(e) => handleTotalSessionsChange(e.target.value)}
              onFocus={(e) => e.target.select()}
              className={`w-full min-w-0 max-w-full box-border ${MODAL_INPUT}`}
            />
          </div>
          <div className="flex flex-col gap-2.5 min-w-0 overflow-hidden">
            <label className="text-xs font-cond text-ink-2 leading-none tracking-wide-2 uppercase">
              시작일
            </label>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className={`w-full min-w-0 max-w-full box-border ${MODAL_INPUT}`}
              style={{ colorScheme: "dark" }}
            />
          </div>
        </div>

        {/* 만료일 — NEW: 기간 프리셋 선택 또는 날짜 직접 지정 */}
        <div className="flex flex-col gap-2.5">
          <label className="text-xs font-cond text-ink-2 leading-none tracking-wide-2 uppercase">
            만료일 (선택)
          </label>
          <div className="flex items-center gap-1.5">
            {([
              [3, "3개월"],
              [6, "6개월"],
              [12, "1년"],
            ] as [number, string][]).map(([months, label]) => (
              <button
                key={months}
                type="button"
                onClick={() => setMembershipEndDate(addMonthsISO(startDate, months))}
                className="tap-haptic px-3 py-1.5 rounded-full font-cond font-bold text-[11px] leading-none transition-colors border border-white/[0.06]"
                style={{ background: "transparent", color: "var(--ink-3)" }}
              >
                {label}
              </button>
            ))}
            {membershipEndDate && (
              <button
                type="button"
                onClick={() => setMembershipEndDate("")}
                className="tap-haptic px-3 py-1.5 rounded-full font-cond font-bold text-[11px] leading-none text-ink-4"
              >
                지우기
              </button>
            )}
          </div>
          <div className="w-full min-w-0 max-w-full overflow-hidden box-border">
            <Input
              type="date"
              value={membershipEndDate}
              onChange={(e) => setMembershipEndDate(e.target.value)}
              className={`w-full min-w-0 max-w-full box-border ${MODAL_INPUT}`}
              style={{ colorScheme: "dark" }}
            />
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <Input
            placeholder="특이사항 / 부상 이력"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className={MODAL_INPUT}
          />
          <p className="text-[10px] font-cond text-ink-4 leading-none">
            회원에게 보이지 않는 트레이너 전용 비공개 메모로 저장됩니다
          </p>
        </div>

        {error && (
          <div className="text-sm text-danger font-cond bg-danger-soft border border-danger px-4 py-3 rounded-xl">
            {error}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 pt-2">
          <button onClick={save} disabled={saving} className={modalCtaClass(saving)}>
            {saving ? "등록 중..." : "등록"}
          </button>
          <button onClick={onClose} className={modalCancelClass()}>
            취소
          </button>
        </div>
      </div>
    </div>
  );
}
