"use client";

import { useMemo, useState } from "react";
import { Search, Check, X as XIcon, Loader2, Shuffle, ChevronLeft, ChevronRight, ChevronDown } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { Member, RegistrationEvent, Session } from "@/lib/types";
import { getTodayISO, addDaysISO, addMonthsISO } from "@/lib/utils";
import { matchesMemberNameOrChosung } from "@/lib/koreanSearch";
import { calculateRemainingSessions } from "@/lib/sessionQuota";
import { toKoreanErrorMessage } from "@/lib/errorMessages";
import { PAYMENT_METHOD_LABEL, SETTLEMENT_STATUS_LABEL } from "@/lib/registrationLabels";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/trainer/DateField";
import { MODAL_INPUT, modalCtaClass } from "@/lib/uiPresets";

interface Props {
  members: Member[];
  sessions: Session[];
  registrationEvents: RegistrationEvent[];
  onUpdate: () => void;
  // 회원 상세 "등록·정산에서 이어서 처리" 링크로 넘어왔을 때, 검색 없이
  // 바로 그 회원이 선택된 채로 시작할 수 있게 하는 딥링크용 초기값
  initialMemberId?: string | null;
}

type FormMode = "register" | "adjust";
type AdjustMode = "hold" | "count";
type HoldMode = "extend" | "direct";
type SettlementFilter = "all" | RegistrationEvent["settlement_status"];

// 앱 전역 모달 프리셋(lib/uiPresets)을 이 파일 기존 코드가 쓰던 이름 그대로 재사용
const FLAT_INPUT = MODAL_INPUT;
const ctaClass = modalCtaClass;

/* [통합 등록·정산] 화면 — 회원 상세를 거치지 않고 이 한 화면에서 회원을 검색해
   바로 등록·결제·홀딩·회차 조정을 연속 처리한다. DB 저장 로직은 회원 상세의
   등록·정산(RegistrationHistorySection)·홀딩(HoldModal)·세션 수정(SessionEditModal)과
   완전히 같은 테이블·같은 필드를 그대로 쓴다 — 데이터 소스가 둘로 갈라지지 않는다 */
export function IntegratedRegistrationSection({ members, sessions, registrationEvents, onUpdate, initialMemberId }: Props) {
  const today = getTodayISO();
  const [month, setMonth] = useState(today.slice(0, 7)); // "YYYY-MM"
  const [memberQuery, setMemberQuery] = useState("");
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(initialMemberId ?? null);
  const [formMode, setFormMode] = useState<FormMode>("register");
  const [toast, setToast] = useState<string | null>(null);
  const [listFilter, setListFilter] = useState<SettlementFilter>("all");
  const [showNewMemberModal, setShowNewMemberModal] = useState(false);
  // "재등록" 버튼용 회원 선택 시트 — 검색창에 회원이 이미 선택돼 있으면 건너뛰고,
  // 없으면 이 시트(빠른 선택 칩 + 검색)에서 고른 뒤 바로 재등록 폼을 연다
  const [showRenewalPicker, setShowRenewalPicker] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const [showMonthDetail, setShowMonthDetail] = useState(false);

  const selectedMember = members.find((m) => m.id === selectedMemberId) ?? null;

  const searchResults = useMemo(() => {
    const q = memberQuery.trim();
    if (!q) return [];
    return members
      .filter((m) => matchesMemberNameOrChosung(m.name, q) || (m.phone ?? "").includes(q))
      .slice(0, 8);
  }, [members, memberQuery]);

  const pickerResults = useMemo(() => {
    const q = pickerQuery.trim();
    if (!q) return [];
    return members
      .filter((m) => matchesMemberNameOrChosung(m.name, q) || (m.phone ?? "").includes(q))
      .slice(0, 8);
  }, [members, pickerQuery]);

  const memberNameById = useMemo(() => new Map(members.map((m) => [m.id, m.name])), [members]);

  // 회원별 잔여 회차 — 스케줄 탭(RosterCard)과 동일한 소진 기준(완료+결석)으로
  // 계산해 "재등록 임박"·"종료·0회" 빠른 선택 칩의 판단 기준으로 쓴다
  const memberRemainingById = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of members) {
      const memberSessions = sessions.filter((s) => s.member_id === m.id);
      const { usedCount } = calculateRemainingSessions(m.total_sessions, memberSessions);
      map.set(m.id, Math.max(m.total_sessions - usedCount, 0));
    }
    return map;
  }, [members, sessions]);

  // 검색어를 입력하기 전에도 재등록을 걸어야 할 회원을 바로 찾을 수 있게,
  // 잔여 1~5회(재등록 임박)와 잔여 0회(종료·만료)로 나눠 빠른 선택 칩을 보여준다
  const renewalSoonMembers = useMemo(
    () =>
      members
        .filter((m) => {
          const r = memberRemainingById.get(m.id) ?? 0;
          return r >= 1 && r <= 5;
        })
        .sort((a, b) => (memberRemainingById.get(a.id) ?? 0) - (memberRemainingById.get(b.id) ?? 0))
        .slice(0, 12),
    [members, memberRemainingById]
  );
  const endedMembers = useMemo(
    () =>
      members
        .filter((m) => m.total_sessions > 0 && (memberRemainingById.get(m.id) ?? 0) === 0)
        .slice(0, 12),
    [members, memberRemainingById]
  );
  // 두 그룹을 한 줄 가로 스크롤로 합쳐서 상단 높이를 줄인다 — 0회(가장 급함)를 앞에 둔다
  const quickPickMembers = useMemo(() => [...endedMembers, ...renewalSoonMembers], [endedMembers, renewalSoonMembers]);

  // "재등록" 버튼 — 이미 회원이 선택돼 있으면 바로 재등록 폼을 열고,
  // 아니면 회원 선택 시트를 띄워 고른 직후 폼이 열리게 한다
  const handleRenewalClick = () => {
    if (selectedMember) {
      setFormMode("register");
      return;
    }
    setShowRenewalPicker(true);
  };
  const pickMemberForRenewal = (id: string) => {
    setSelectedMemberId(id);
    setFormMode("register");
    setShowRenewalPicker(false);
    setPickerQuery("");
  };
  // 재등록 모달을 완전히 닫는다 — 모달 안에서 "다른 회원 선택"으로 돌아갈
  // 때는 selectedMemberId만 비우고 showRenewalPicker는 true로 둬서 모달은 유지한다
  const closeMemberWorkspace = () => {
    setShowRenewalPicker(false);
    setSelectedMemberId(null);
    setMemberQuery("");
    setPickerQuery("");
  };

  // 월 이동 — "YYYY-MM" 문자열을 월 단위로 ±delta, 일(day)이 없는 1일 기준
  // 계산이라 달의 일수 차이에 영향받지 않는다
  const shiftMonth = (ym: string, delta: number) => {
    const [y, m] = ym.split("-").map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  };
  const formatMonthTitle = (ym: string) => {
    const [y, m] = ym.split("-");
    return `${y}년 ${Number(m)}월`;
  };

  // 월 요약 — 완료(정산완료)·미수·환불을 셋 다 같은 기준(건수+금액)으로 집계해
  // "건수엔 포함되는데 금액엔 빠지는" 식의 불일치가 나지 않게 한다
  const monthEvents = useMemo(
    () => registrationEvents.filter((ev) => ev.event_date.startsWith(month)),
    [registrationEvents, month]
  );
  const monthPaidEvents = monthEvents.filter((ev) => ev.settlement_status === "paid");
  const monthUnpaidEvents = monthEvents.filter((ev) => ev.settlement_status === "unpaid");
  const monthRefundedEvents = monthEvents.filter((ev) => ev.settlement_status === "refunded");
  const monthPaidTotal = monthPaidEvents.reduce((sum, ev) => sum + (ev.amount ?? 0), 0);
  const monthUnpaidTotal = monthUnpaidEvents.reduce((sum, ev) => sum + (ev.amount ?? 0), 0);
  const monthRefundedTotal = monthRefundedEvents.reduce((sum, ev) => sum + (ev.amount ?? 0), 0);

  // "상세내역 보기" 아코디언용 — 신규·재등록 합계는 완료분(monthPaidTotal)을
  // 그대로 둘로 쪼갠 값이라 더하면 항상 헤드라인 매출과 일치한다
  const monthNewPaidTotal = monthPaidEvents
    .filter((ev) => ev.registration_type === "new")
    .reduce((sum, ev) => sum + (ev.amount ?? 0), 0);
  const monthRenewalPaidTotal = monthPaidEvents
    .filter((ev) => ev.registration_type === "renewal")
    .reduce((sum, ev) => sum + (ev.amount ?? 0), 0);
  const monthByMethod = useMemo(() => {
    const map = new Map<NonNullable<RegistrationEvent["payment_method"]>, number>();
    for (const ev of monthPaidEvents) {
      if (!ev.payment_method) continue;
      map.set(ev.payment_method, (map.get(ev.payment_method) ?? 0) + (ev.amount ?? 0));
    }
    return map;
  }, [monthPaidEvents]);
  const monthIssueEvents: RegistrationEvent[] = useMemo(
    () => [...monthUnpaidEvents, ...monthRefundedEvents].sort((a, b) => b.event_date.localeCompare(a.event_date)),
    [monthUnpaidEvents, monthRefundedEvents]
  );
  // "상세내역 보기" 안의 결제자별 내역 — 완료(정산완료)분만 최신순으로, 누가
  // 얼마를 냈는지 한 줄씩 보여준다(환불·미수는 위 monthIssueEvents가 따로 담당)
  const monthPaidEventsSorted = useMemo(
    () => [...monthPaidEvents].sort((a, b) => b.event_date.localeCompare(a.event_date)),
    [monthPaidEvents]
  );

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((v) => (v === msg ? null : v)), 2600);
  };

  const sortedEvents = useMemo(
    () => [...registrationEvents].sort((a, b) => b.event_date.localeCompare(a.event_date) || b.created_at.localeCompare(a.created_at)),
    [registrationEvents]
  );
  const filteredEvents = listFilter === "all" ? sortedEvents : sortedEvents.filter((ev) => ev.settlement_status === listFilter);

  return (
    <div className="section-stack mt-12 flex flex-col gap-6 pb-28">
      <section className="px-6 flex flex-col gap-4">
        <h2 className="font-cond font-bold text-ink-0" style={{ fontSize: 17 }}>
          통합 등록·정산
        </h2>

        {/* 회원 검색 + 재등록/신규 회원을 최상단 한 줄로 — 기존 회원 결제·조정은
            검색에서 회원을 선택하면 그 자리에서 작업 폼이 열린다 */}
        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0 flex items-center gap-2 rounded-xl px-3.5 bg-white/[0.04]" style={{ height: 48 }}>
            <Search size={15} className="text-ink-3 shrink-0" />
            <input
              value={memberQuery}
              onChange={(e) => { setMemberQuery(e.target.value); setSelectedMemberId(null); }}
              placeholder="이름 또는 연락처로 검색"
              className="flex-1 min-w-0 bg-transparent outline-none font-cond text-sm text-ink-0 placeholder:text-ink-4"
            />
            {memberQuery && (
              <button onClick={() => setMemberQuery("")} className="tap-haptic text-ink-4 hover:text-ink-1 shrink-0">
                <XIcon size={14} />
              </button>
            )}
          </div>
          <button
            onClick={handleRenewalClick}
            className="tap-haptic shrink-0 flex items-center justify-center rounded-xl px-3.5 font-cond font-bold text-sm text-ink-2 bg-white/[0.04]"
            style={{ height: 48 }}
          >
            재등록
          </button>
          <button
            onClick={() => setShowNewMemberModal(true)}
            className="tap-haptic shrink-0 flex items-center justify-center rounded-xl px-3.5 font-cond font-bold text-sm text-ink-2 bg-white/[0.04]"
            style={{ height: 48 }}
          >
            신규 회원
          </button>
        </div>

        {/* 월 요약 — 화살표로 월을 이동하고, 월 매출(완료 금액)을 메인으로
            가장 크게 강조. 미수·환불은 같은 기준(건수+금액)으로 집계하되
            보조 캡션으로 작게 내려 위계를 분리한다. "상세내역 보기"를 펼치면
            신규/재등록 합계·결제수단별 합계·환불·미수 개별 항목을 볼 수 있다 */}
        <div className="rounded-2xl bg-white/[0.04] flex flex-col gap-2 px-4 py-3.5">
          <div className="flex items-center justify-between">
            <button
              onClick={() => setMonth((m) => shiftMonth(m, -1))}
              aria-label="이전 달"
              className="tap-haptic p-1 text-ink-3 hover:text-ink-0"
            >
              <ChevronLeft size={16} />
            </button>
            <span className="font-cond font-bold text-ink-0 text-sm">{formatMonthTitle(month)}</span>
            <button
              onClick={() => setMonth((m) => shiftMonth(m, 1))}
              aria-label="다음 달"
              className="tap-haptic p-1 text-ink-3 hover:text-ink-0"
            >
              <ChevronRight size={16} />
            </button>
          </div>
          <div className="flex flex-col items-center gap-1">
            <span className="font-display tabular-nums leading-none text-white" style={{ fontSize: 28 }}>
              {monthPaidTotal.toLocaleString()}원
            </span>
            {(monthUnpaidEvents.length > 0 || monthRefundedEvents.length > 0) && (
              <span className="text-[11px] font-cond text-ink-4 leading-none tabular-nums">
                {monthUnpaidEvents.length > 0 && (
                  <span style={{ color: "var(--warn)" }}>미수 {monthUnpaidTotal.toLocaleString()}원</span>
                )}
                {monthUnpaidEvents.length > 0 && monthRefundedEvents.length > 0 && " · "}
                {monthRefundedEvents.length > 0 && (
                  <span style={{ color: "var(--danger)" }}>환불 {monthRefundedTotal.toLocaleString()}원</span>
                )}
              </span>
            )}
          </div>

          <div className="flex items-center justify-between mt-1">
            <button
              onClick={() => setShowMonthDetail((v) => !v)}
              className="tap-haptic flex items-center gap-1 font-cond text-[11px] text-ink-3 hover:text-ink-1"
            >
              상세내역 보기
              <ChevronDown size={12} style={{ transform: showMonthDetail ? "rotate(180deg)" : undefined, transition: "transform 0.15s" }} />
            </button>
            <span className="font-cond text-[11px] text-ink-4 leading-none tabular-nums">
              완료 {monthPaidEvents.length}건
            </span>
          </div>

          {showMonthDetail && (
            <div className="flex flex-col gap-3 pt-3 mt-1" style={{ borderTop: "1px solid rgba(255,255,255,0.08)" }}>
              {monthEvents.length === 0 ? (
                <p className="text-ink-4 font-cond text-xs text-center py-1">이 달 등록·결제 내역이 없습니다</p>
              ) : (
                <>
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-[12px] font-cond">
                      <span className="text-ink-3">신규 합계</span>
                      <span className="text-ink-0 tabular-nums">{monthNewPaidTotal.toLocaleString()}원</span>
                    </div>
                    <div className="flex items-center justify-between text-[12px] font-cond">
                      <span className="text-ink-3">재등록 합계</span>
                      <span className="text-ink-0 tabular-nums">{monthRenewalPaidTotal.toLocaleString()}원</span>
                    </div>
                  </div>

                  {monthByMethod.size > 0 && (
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[10px] font-cond font-bold text-ink-4 uppercase tracking-wider">결제수단별</span>
                      {[...monthByMethod.entries()].map(([pm, total]: [NonNullable<RegistrationEvent["payment_method"]>, number]) => (
                        <div key={pm} className="flex items-center justify-between text-[12px] font-cond">
                          <span className="text-ink-3">{PAYMENT_METHOD_LABEL[pm]}</span>
                          <span className="text-ink-0 tabular-nums">{total.toLocaleString()}원</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {monthPaidEventsSorted.length > 0 && (
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[10px] font-cond font-bold text-ink-4 uppercase tracking-wider">결제자별 내역</span>
                      <div className="rounded-xl overflow-hidden divide-y divide-white/[0.06]" style={{ background: "rgba(255,255,255,0.02)" }}>
                        {monthPaidEventsSorted.map((ev: RegistrationEvent) => (
                          <div key={ev.id} className="flex flex-col gap-1 px-3 py-2.5 min-w-0">
                            <div className="flex items-baseline justify-between gap-2 min-w-0">
                              <span className="font-cond font-semibold text-sm text-white truncate">
                                {memberNameById.get(ev.member_id) ?? "알 수 없음"}
                              </span>
                              <span className="font-cond font-bold text-sm tabular-nums shrink-0 text-ink-0">
                                {(ev.amount ?? 0).toLocaleString()}원
                              </span>
                            </div>
                            <div className="flex items-center gap-1 text-[11px] font-cond text-neutral-400 min-w-0">
                              <span className="shrink-0">{ev.registration_type === "new" ? "신규" : "재등록"} · +{ev.sessions_added}회</span>
                              <span className="shrink-0">·</span>
                              <span className="tabular-nums shrink-0">{ev.event_date.slice(5).replace("-", "/")}</span>
                              <span className="shrink-0">·</span>
                              <span className="truncate">{ev.payment_method ? PAYMENT_METHOD_LABEL[ev.payment_method] : "결제수단 미입력"}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {monthIssueEvents.length > 0 && (
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[10px] font-cond font-bold text-ink-4 uppercase tracking-wider">환불·미수 항목</span>
                      {monthIssueEvents.map((ev) => (
                        <div key={ev.id} className="flex items-center justify-between gap-2 text-[12px] font-cond">
                          <span className="text-ink-2 truncate">{memberNameById.get(ev.member_id) ?? "알 수 없음"}</span>
                          <span
                            className="tabular-nums shrink-0 whitespace-nowrap"
                            style={{ color: ev.settlement_status === "unpaid" ? "var(--warn)" : "var(--danger)" }}
                          >
                            {SETTLEMENT_STATUS_LABEL[ev.settlement_status]} · {(ev.amount ?? 0).toLocaleString()}원
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* 검색 결과를 탭하면 선택 즉시 재등록 모달이 열려 작업을 이어간다
            (인라인 폼은 더 이상 쓰지 않음 — 아래 회원 워크스페이스 모달 참고) */}
        {!selectedMember && searchResults.length > 0 && (
          <div className="rounded-xl divide-y divide-white/[0.06] overflow-hidden" style={{ background: "#1C1C1E" }}>
            {searchResults.map((m) => (
              <button
                key={m.id}
                onClick={() => { setSelectedMemberId(m.id); setMemberQuery(""); setFormMode("register"); }}
                className="tap-haptic w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left active:bg-white/[0.03]"
              >
                <span className="font-cond font-semibold text-sm text-ink-0 truncate">{m.name}</span>
                <span className="text-[11px] font-cond text-ink-4 tabular-nums shrink-0">{m.phone || "연락처 미입력"}</span>
              </button>
            ))}
          </div>
        )}

        {!selectedMember && memberQuery.trim() && searchResults.length === 0 && (
          <p className="text-ink-3 font-cond text-xs text-center py-2">검색 결과가 없습니다</p>
        )}
      </section>

      {/* 최근 통합 정산 내역 */}
      <section className="px-6 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-cond font-bold text-ink-0" style={{ fontSize: 15 }}>
            최근 통합 정산 내역
          </h3>
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {([
            ["all", "전체"],
            ["paid", "완료"],
            ["unpaid", "미수"],
            ["refunded", "환불"],
          ] as [SettlementFilter, string][]).map(([key, label]) => {
            const active = listFilter === key;
            return (
              <button
                key={key}
                onClick={() => setListFilter(key)}
                className="tap-haptic shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 font-cond font-bold text-[11px] leading-none transition-colors"
                style={active ? { background: "var(--ink-0)", color: "var(--pt-0)" } : { background: "transparent", color: "var(--ink-3)" }}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="rounded-2xl overflow-hidden" style={{ background: "#1C1C1E" }}>
          {filteredEvents.length === 0 ? (
            <div className="text-center py-9">
              <p className="text-ink-3 font-cond text-sm">해당하는 정산 내역이 없습니다</p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {filteredEvents.slice(0, 50).map((ev) => (
                <SettlementRow key={ev.id} event={ev} memberName={memberNameById.get(ev.member_id) ?? "알 수 없음"} onUpdate={onUpdate} />
              ))}
            </div>
          )}
        </div>
      </section>

      {toast && (
        <div
          className="fixed left-1/2 z-50 flex w-[calc(100%-32px)] max-w-md -translate-x-1/2 items-center gap-2.5 rounded-2xl px-4 py-3.5 anim-fade-slide"
          style={{
            bottom: "calc(124px + env(safe-area-inset-bottom))",
            background: "#19191F",
            border: "1px solid rgba(255,255,255,0.08)",
            boxShadow: "0 12px 32px rgba(0,0,0,0.4)",
          }}
        >
          <Check size={16} style={{ color: "var(--volt)" }} className="shrink-0" />
          <span className="font-cond text-sm text-ink-0">{toast}</span>
        </div>
      )}

      {/* 회원 워크스페이스 모달 — "재등록" 버튼, 상단 검색 결과 탭, 빠른 선택
          칩 중 무엇으로 들어오든 이 모달 하나로 모인다. 신규 회원 등록
          모달과 같은 구조(z-50 중앙, 최대 높이 스크롤)를 쓰고, 회원을
          고르기 전엔 검색·빠른 선택을, 고른 뒤엔 재등록/추가결제·홀딩·조정
          폼을 같은 박스 안에서 그대로 이어서 보여준다 */}
      {(showRenewalPicker || selectedMember) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4"
          onClick={(e) => e.target === e.currentTarget && closeMemberWorkspace()}
        >
          <div
            className="w-full md:max-w-sm bg-pt-3 anim-fade-slide flex flex-col gap-3 p-4 box-border rounded-3xl"
            style={{ maxHeight: "85vh" }}
          >
            <div className="flex items-center justify-between shrink-0">
              <span className="font-cond font-bold text-ink-0 text-sm truncate">
                {selectedMember ? `${selectedMember.name} · 재등록/추가결제` : "재등록할 회원 선택"}
              </span>
              <button onClick={closeMemberWorkspace} className="tap-haptic text-ink-4 hover:text-ink-1 shrink-0">
                <XIcon size={16} />
              </button>
            </div>

            <div className="flex flex-col gap-3 overflow-y-auto">
              {!selectedMember ? (
                <>
                  <div className="flex items-center gap-2 rounded-xl px-3.5 bg-white/[0.04] shrink-0" style={{ height: 44 }}>
                    <Search size={14} className="text-ink-3 shrink-0" />
                    <input
                      autoFocus
                      value={pickerQuery}
                      onChange={(e) => setPickerQuery(e.target.value)}
                      placeholder="이름 또는 연락처로 검색"
                      className="flex-1 min-w-0 bg-transparent outline-none font-cond text-sm text-ink-0 placeholder:text-ink-4"
                    />
                    {pickerQuery && (
                      <button onClick={() => setPickerQuery("")} className="tap-haptic text-ink-4 hover:text-ink-1 shrink-0">
                        <XIcon size={14} />
                      </button>
                    )}
                  </div>

                  {pickerQuery.trim() ? (
                    pickerResults.length > 0 ? (
                      <div className="rounded-xl divide-y divide-white/[0.06] overflow-hidden" style={{ background: "#1C1C1E" }}>
                        {pickerResults.map((m) => (
                          <button
                            key={m.id}
                            onClick={() => pickMemberForRenewal(m.id)}
                            className="tap-haptic w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left active:bg-white/[0.03]"
                          >
                            <span className="font-cond font-semibold text-sm text-ink-0 truncate">{m.name}</span>
                            <span className="text-[11px] font-cond text-ink-4 tabular-nums shrink-0">{m.phone || "연락처 미입력"}</span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="text-ink-3 font-cond text-xs text-center py-2">검색 결과가 없습니다</p>
                    )
                  ) : quickPickMembers.length > 0 ? (
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[10px] font-cond font-bold text-ink-4 uppercase tracking-wider">빠른 선택</span>
                      <div className="flex flex-wrap gap-1.5">
                        {quickPickMembers.map((m) => {
                          const remaining = memberRemainingById.get(m.id) ?? 0;
                          return (
                            <button
                              key={m.id}
                              onClick={() => pickMemberForRenewal(m.id)}
                              className="tap-haptic shrink-0 whitespace-nowrap flex items-center gap-1.5 rounded-full pl-3 pr-2.5 py-1.5 bg-white/[0.04]"
                            >
                              <span className="font-cond font-semibold text-xs text-ink-0">{m.name}</span>
                              <span className="font-cond font-bold text-[11px] tabular-nums" style={{ color: "var(--volt)" }}>
                                {remaining}회
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <p className="text-ink-3 font-cond text-xs text-center py-2">이름 또는 연락처를 검색해 주세요</p>
                  )}
                </>
              ) : (
                <>
                  <SelectedMemberRow
                    member={selectedMember}
                    sessions={sessions}
                    onClear={() => { setSelectedMemberId(null); setMemberQuery(""); setShowRenewalPicker(true); }}
                  />

                  <div className="flex items-center gap-1 rounded-xl p-1 bg-white/[0.04] shrink-0">
                    {([
                      ["register", "등록·결제"],
                      ["adjust", "홀딩·회차 조정"],
                    ] as [FormMode, string][]).map(([key, label]) => {
                      const active = formMode === key;
                      return (
                        <button
                          key={key}
                          onClick={() => setFormMode(key)}
                          className={`tap-haptic flex-1 rounded-lg py-2 font-cond font-bold text-xs transition-colors ${
                            active ? "bg-white/[0.12] text-white" : "text-neutral-400"
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>

                  {formMode === "register" ? (
                    <RegisterForm member={selectedMember} onSaved={(msg) => { showToast(msg); onUpdate(); }} />
                  ) : (
                    <AdjustForm member={selectedMember} onSaved={(msg) => { showToast(msg); onUpdate(); }} />
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {showNewMemberModal && (
        <NewMemberWithPaymentModal
          onClose={() => setShowNewMemberModal(false)}
          onSaved={(msg) => { showToast(msg); onUpdate(); }}
        />
      )}
    </div>
  );
}

function SelectedMemberRow({ member, sessions, onClear }: { member: Member; sessions: Session[]; onClear: () => void }) {
  const memberSessions = useMemo(() => sessions.filter((s) => s.member_id === member.id), [sessions, member.id]);
  const { usedCount } = calculateRemainingSessions(member.total_sessions, memberSessions);
  const remaining = Math.max(member.total_sessions - usedCount, 0);
  return (
    <div className="rounded-xl flex items-center justify-between gap-2 px-3.5 py-2.5 bg-white/[0.06]">
      <div className="flex items-center gap-2 min-w-0">
        <span className="font-cond font-bold text-sm text-ink-0 truncate">{member.name}</span>
        <span className="text-[11px] font-cond text-ink-3 tabular-nums shrink-0 whitespace-nowrap">
          {remaining}/{member.total_sessions}회 · {member.start_date || "시작일 미설정"} ~ {member.membership_end_date || "만료일 미설정"}
        </span>
      </div>
      <button onClick={onClear} className="tap-haptic text-ink-4 hover:text-ink-1 shrink-0">
        <XIcon size={14} />
      </button>
    </div>
  );
}

/* 등록·결제 폼 — 회원 상세(RegistrationHistorySection.addRegistration)와
   완전히 동일한 검증·저장 로직을 쓴다. 저장 성공 시 폼만 초기화하고
   선택된 회원은 유지해 저장 결과를 바로 확인할 수 있게 한다 */
function RegisterForm({ member, onSaved }: { member: Member; onSaved: (msg: string) => void }) {
  const [paymentDate, setPaymentDate] = useState(getTodayISO());
  const [sessionsAdded, setSessionsAdded] = useState("10");
  const [kind, setKind] = useState<"new" | "renewal">("renewal");
  const [periodStart, setPeriodStart] = useState(member.start_date ?? "");
  const [periodEnd, setPeriodEnd] = useState(member.membership_end_date ?? "");
  const [amount, setAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<NonNullable<RegistrationEvent["payment_method"]>>("card");
  const [settlementStatus, setSettlementStatus] = useState<RegistrationEvent["settlement_status"]>("paid");
  const [memo, setMemo] = useState("");
  const [reflectsTotal, setReflectsTotal] = useState(true);
  const [saving, setSaving] = useState(false);

  const resetForm = () => {
    setPaymentDate(getTodayISO());
    setSessionsAdded("10");
    setKind("renewal");
    setPeriodStart(member.start_date ?? "");
    setPeriodEnd(member.membership_end_date ?? "");
    setAmount("");
    setPaymentMethod("card");
    setSettlementStatus("paid");
    setMemo("");
    setReflectsTotal(true);
  };

  const validateForm = (): string | null => {
    if (!paymentDate) return "결제일을 선택해 주세요.";
    const added = Number(sessionsAdded);
    if (!added || added <= 0) return "추가 회차를 1회 이상 입력해 주세요.";
    const amountNum = amount.trim() === "" ? null : Number(amount);
    if (amountNum === null || Number.isNaN(amountNum) || amountNum < 0) return "결제 금액을 입력해 주세요.";
    if (periodStart && periodEnd && periodEnd < periodStart) return "수강 만료일은 시작일 이후로 선택해 주세요.";
    return null;
  };

  const save = async () => {
    const validationError = validateForm();
    if (validationError) { alert(validationError); return; }
    const added = Number(sessionsAdded);
    setSaving(true);
    try {
      const { error: evError } = await supabase.from("registration_events").insert({
        member_id: member.id,
        event_date: paymentDate,
        sessions_added: added,
        registration_type: kind,
        period_start: periodStart || null,
        period_end: periodEnd || null,
        amount: amount ? Number(amount) : null,
        payment_method: paymentMethod,
        settlement_status: settlementStatus,
        memo: memo.trim() || null,
        reflects_total: reflectsTotal,
      });
      if (evError) { alert(`저장 실패: ${toKoreanErrorMessage(evError)}`); return; }

      if (reflectsTotal) {
        const memberUpdate: { total_sessions: number; start_date?: string; membership_end_date?: string } = {
          total_sessions: member.total_sessions + added,
        };
        if (periodStart) memberUpdate.start_date = periodStart;
        if (periodEnd) memberUpdate.membership_end_date = periodEnd;
        const { error: memberError } = await supabase.from("members").update(memberUpdate).eq("id", member.id);
        if (memberError) { alert(`회원 정보 반영 실패: ${toKoreanErrorMessage(memberError)}`); return; }
      }

      resetForm();
      onSaved(`${member.name}님 등록·결제 내역이 저장됐어요.`);
    } finally {
      setSaving(false);
    }
  };

  const amountNum = amount.trim() === "" ? null : Number(amount);
  const saveLabel = saving
    ? "저장 중..."
    : amountNum !== null && !Number.isNaN(amountNum) && amountNum > 0
    ? `${amountNum.toLocaleString()}원 저장하기`
    : "재등록 저장하기";

  return (
    <div className="rounded-2xl flex flex-col gap-4 p-4" style={{ background: "#1C1C1E" }}>
      {/* DB registration_type 값(new/renewal)은 그대로 두고, 회원 상세 화면에서
          늘 "기존 회원"을 다루는 이 폼의 실제 쓰임에 맞게 라벨만 재등록/추가
          결제로 통일한다 — history 목록의 "신규/재등록" 표기는 과거 기록
          그대로라 건드리지 않는다 */}
      <div className="grid grid-cols-2 gap-2">
        {([["renewal", "재등록"], ["new", "추가 결제"]] as [typeof kind, string][]).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setKind(key)}
            className={`tap-haptic rounded-xl py-2.5 font-cond font-bold text-xs ${kind === key ? "bg-white/[0.12] text-white" : "text-neutral-400"}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="flex flex-col gap-1.5">
          <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">결제일</label>
          <DateField value={paymentDate} onChange={setPaymentDate} placeholder="결제일 선택" className={FLAT_INPUT} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">추가 회차</label>
          <Input
            type="number"
            inputMode="numeric"
            value={sessionsAdded}
            onChange={(e) => setSessionsAdded(e.target.value.replace(/[^0-9]/g, ""))}
            onFocus={(e) => e.target.select()}
            className={FLAT_INPUT}
          />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">결제 금액</label>
        <Input
          type="number"
          inputMode="numeric"
          placeholder="예: 600000"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ""))}
          onFocus={(e) => e.target.select()}
          className={FLAT_INPUT}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">결제 수단</label>
        <div className="relative">
          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
            className={`pt-input appearance-none ${FLAT_INPUT}`}
            style={{ colorScheme: "dark" }}
          >
            {(Object.keys(PAYMENT_METHOD_LABEL) as (keyof typeof PAYMENT_METHOD_LABEL)[]).map((key) => (
              <option key={key} value={key}>{PAYMENT_METHOD_LABEL[key]}</option>
            ))}
          </select>
          <ChevronDown size={14} className="absolute right-4 top-1/2 -translate-y-1/2 text-ink-3 pointer-events-none" />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">정산 상태</label>
        <div className="grid grid-cols-3 gap-2">
          {(Object.keys(SETTLEMENT_STATUS_LABEL) as RegistrationEvent["settlement_status"][]).map((s) => (
            <button
              key={s}
              onClick={() => setSettlementStatus(s)}
              className={`tap-haptic rounded-xl py-2 font-cond font-bold text-xs ${
                settlementStatus === s ? "bg-white/[0.12] text-white" : "text-neutral-400"
              }`}
            >
              {SETTLEMENT_STATUS_LABEL[s]}
            </button>
          ))}
        </div>
      </div>

      <label className="flex items-center gap-2 cursor-pointer">
        <input type="checkbox" checked={reflectsTotal} onChange={(e) => setReflectsTotal(e.target.checked)} className="w-4 h-4 accent-white" />
        <span className="text-xs font-cond text-ink-2">총 회차에 반영·수강기간도 함께 갱신</span>
      </label>
      {!reflectsTotal && (
        <p className="text-[10px] font-cond text-ink-4 leading-relaxed -mt-2">
          체크 해제 시 이력만 남기고 현재 회원 데이터(총 회차·수강기간)는 건드리지 않습니다. 과거 이력을 보완 기록할 때만 해제하세요.
        </p>
      )}

      <div className="grid grid-cols-2 gap-2">
        <div className="flex flex-col gap-1.5">
          <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">수강 시작일</label>
          <DateField value={periodStart} onChange={setPeriodStart} placeholder="시작일 선택" className={FLAT_INPUT} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">수강 만료일</label>
          <DateField value={periodEnd} onChange={setPeriodEnd} placeholder="만료일 선택" className={FLAT_INPUT} />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">메모</label>
        <Input placeholder="예: 12개월 패키지 10% 할인" value={memo} onChange={(e) => setMemo(e.target.value)} className={FLAT_INPUT} />
      </div>

      <button onClick={save} disabled={saving} className={ctaClass(saving, "w-full")}>
        {saving && <Loader2 size={15} className="animate-spin" />}
        {saveLabel}
      </button>
    </div>
  );
}

/* 홀딩·회차 조정 폼 — 회원 상세의 홀딩(HoldModal)과 회차 수동 조정
   (SessionEditModal.saveSessionCounts)을 한 폼 안에 모았다. 둘 다
   member_adjustment_logs에 같은 방식으로 감사 로그를 남긴다 */
function AdjustForm({ member, onSaved }: { member: Member; onSaved: (msg: string) => void }) {
  const [adjustMode, setAdjustMode] = useState<AdjustMode>("hold");
  const [holdMode, setHoldMode] = useState<HoldMode>("extend");
  const [extendDays, setExtendDays] = useState("7");
  const [directStart, setDirectStart] = useState(member.start_date ?? "");
  const [directEnd, setDirectEnd] = useState(member.membership_end_date ?? "");
  const [totalSessions, setTotalSessions] = useState(String(member.total_sessions));
  const [usedSessions, setUsedSessions] = useState(String(member.used_sessions));
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const resetHoldInputs = () => {
    setExtendDays("7");
    setDirectStart(member.start_date ?? "");
    setDirectEnd(member.membership_end_date ?? "");
    setReason("");
  };
  const resetCountInputs = () => {
    setTotalSessions(String(member.total_sessions));
    setUsedSessions(String(member.used_sessions));
    setReason("");
  };

  const saveHold = async () => {
    setSaving(true);
    try {
      if (holdMode === "extend") {
        const days = Number(extendDays);
        if (!days || days <= 0) { alert("연장할 일수를 입력해 주세요."); return; }
        const oldEnd = member.membership_end_date;
        const newEnd = addDaysISO(oldEnd ?? getTodayISO(), days);
        const { error } = await supabase.from("members").update({ membership_end_date: newEnd }).eq("id", member.id);
        if (error) { alert(`저장 실패: ${toKoreanErrorMessage(error)}`); return; }
        await supabase.from("member_adjustment_logs").insert({
          member_id: member.id,
          kind: "hold",
          change_value: `만료일 ${oldEnd ?? "미설정"} → ${newEnd} (+${days}일 홀딩)`,
          reason: reason.trim() || null,
        });
      } else {
        const startChanged = directStart !== (member.start_date ?? "");
        const endChanged = directEnd !== (member.membership_end_date ?? "");
        if (!startChanged && !endChanged) { alert("바뀐 날짜가 없습니다."); return; }
        const { error } = await supabase
          .from("members")
          .update({ start_date: directStart || null, membership_end_date: directEnd || null })
          .eq("id", member.id);
        if (error) { alert(`저장 실패: ${toKoreanErrorMessage(error)}`); return; }
        const parts: string[] = [];
        if (startChanged) parts.push(`시작일 ${member.start_date ?? "미설정"} → ${directStart || "미설정"}`);
        if (endChanged) parts.push(`만료일 ${member.membership_end_date ?? "미설정"} → ${directEnd || "미설정"}`);
        await supabase.from("member_adjustment_logs").insert({
          member_id: member.id,
          kind: "hold",
          change_value: parts.join(", "),
          reason: reason.trim() || null,
        });
      }
      resetHoldInputs();
      onSaved(`${member.name}님 홀딩 내역이 저장됐어요.`);
    } finally {
      setSaving(false);
    }
  };

  const saveCounts = async () => {
    const total = Number(totalSessions);
    const used = Number(usedSessions);
    if (!Number.isFinite(total) || total < 0) { alert("총 등록 횟수를 확인해 주세요."); return; }
    if (!Number.isFinite(used) || used < 0) { alert("사용 횟수를 확인해 주세요."); return; }
    setSaving(true);
    try {
      const { error } = await supabase
        .from("members")
        .update({ total_sessions: total, used_sessions: used })
        .eq("id", member.id);
      if (error) { alert(`저장 실패: ${toKoreanErrorMessage(error)}`); return; }

      const sessionsAdded = total - member.total_sessions;
      if (sessionsAdded > 0) {
        await supabase.from("registration_events").insert({ member_id: member.id, sessions_added: sessionsAdded });
      }

      const totalChanged = total !== member.total_sessions;
      const usedChanged = used !== member.used_sessions;
      if (totalChanged || usedChanged) {
        const parts: string[] = [];
        if (totalChanged) parts.push(`총 횟수 ${member.total_sessions} → ${total}`);
        if (usedChanged) parts.push(`사용 횟수 ${member.used_sessions} → ${used}`);
        await supabase.from("member_adjustment_logs").insert({
          member_id: member.id,
          kind: "session_adjust",
          change_value: parts.join(", "),
          reason: reason.trim() || null,
        });
      }
      resetCountInputs();
      onSaved(`${member.name}님 회차 조정이 저장됐어요.`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl flex flex-col gap-4 p-4" style={{ background: "#1C1C1E" }}>
      <div className="grid grid-cols-2 gap-2">
        {([["hold", "홀딩(기간 연장)"], ["count", "회차 직접 조정"]] as [AdjustMode, string][]).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setAdjustMode(key)}
            className={`tap-haptic rounded-xl py-2.5 font-cond font-bold text-xs ${
              adjustMode === key ? "bg-white/[0.12] text-white" : "text-neutral-400"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {adjustMode === "hold" ? (
        <>
          <div className="flex items-center gap-1.5 rounded-xl p-1 bg-white/[0.04]">
            {([["extend", "연장 일수로"], ["direct", "날짜 직접 입력"]] as [HoldMode, string][]).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setHoldMode(key)}
                className={`tap-haptic flex-1 rounded-lg py-2 font-cond font-bold text-[11px] ${
                  holdMode === key ? "bg-white/[0.12] text-white" : "text-neutral-400"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {holdMode === "extend" ? (
            <div className="flex flex-col gap-1.5">
              <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">연장 일수</label>
              <Input
                type="number"
                inputMode="numeric"
                value={extendDays}
                onChange={(e) => setExtendDays(e.target.value.replace(/[^0-9]/g, ""))}
                onFocus={(e) => e.target.select()}
                className={FLAT_INPUT}
              />
              <p className="text-[10px] font-cond text-ink-4">
                현재 만료일({member.membership_end_date || "미설정"})에서 입력한 일수만큼 뒤로 미룹니다.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1.5">
                <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">수강 시작일</label>
                <DateField value={directStart} onChange={setDirectStart} placeholder="시작일 선택" className={FLAT_INPUT} />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">수강 만료일</label>
                <DateField value={directEnd} onChange={setDirectEnd} placeholder="만료일 선택" className={FLAT_INPUT} />
              </div>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">사유 (선택)</label>
            <Input placeholder="예: 부상으로 2주 홀딩" value={reason} onChange={(e) => setReason(e.target.value)} className={FLAT_INPUT} />
          </div>

          <button onClick={saveHold} disabled={saving} className={ctaClass(saving, "w-full")}>
            {saving && <Loader2 size={15} className="animate-spin" />}
            {saving ? "저장 중..." : "홀딩 저장"}
          </button>
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1.5">
              <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">총 등록 횟수</label>
              <Input
                type="number"
                inputMode="numeric"
                value={totalSessions}
                onChange={(e) => setTotalSessions(e.target.value.replace(/[^0-9]/g, ""))}
                onFocus={(e) => e.target.select()}
                className={FLAT_INPUT}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">사용 횟수</label>
              <Input
                type="number"
                inputMode="numeric"
                value={usedSessions}
                onChange={(e) => setUsedSessions(e.target.value.replace(/[^0-9]/g, ""))}
                onFocus={(e) => e.target.select()}
                className={FLAT_INPUT}
              />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">사유 (선택 — 홀딩·회차 조정 이력에 함께 기록됩니다)</label>
            <Input placeholder="예: 입력 실수 정정, 이벤트 보너스 1회 지급" value={reason} onChange={(e) => setReason(e.target.value)} className={FLAT_INPUT} />
          </div>
          <button onClick={saveCounts} disabled={saving} className={ctaClass(saving, "w-full")}>
            {saving && <Loader2 size={15} className="animate-spin" />}
            {saving ? "저장 중..." : "회차 조정 저장"}
          </button>
        </>
      )}
    </div>
  );
}

/* 최근 통합 정산 내역의 한 행 — 원탭으로 정산 상태를 바로 바꿀 수 있다 */
function SettlementRow({ event, memberName, onUpdate }: { event: RegistrationEvent; memberName: string; onUpdate: () => void }) {
  const [updating, setUpdating] = useState(false);
  const [showStatusMenu, setShowStatusMenu] = useState(false);

  const changeStatus = async (next: RegistrationEvent["settlement_status"]) => {
    setShowStatusMenu(false);
    if (next === event.settlement_status || updating) return;
    setUpdating(true);
    try {
      const { error } = await supabase.from("registration_events").update({ settlement_status: next }).eq("id", event.id);
      if (error) { alert(`변경 실패: ${toKoreanErrorMessage(error)}`); return; }
      onUpdate();
    } finally {
      setUpdating(false);
    }
  };

  const statusColor =
    event.settlement_status === "paid" ? "var(--ink-3)" : event.settlement_status === "unpaid" ? "var(--warn)" : "var(--danger)";

  return (
    <div className="flex flex-col gap-1.5 px-4 py-3 min-w-0">
      {/* 1행 — 회원명·구분·회차(좌상) ↔ 결제 금액(우상) */}
      <div className="flex items-center justify-between gap-3 min-w-0">
        <div className="flex items-baseline gap-1.5 min-w-0">
          <span className="font-cond font-bold text-sm text-ink-0 truncate">{memberName}</span>
          <span className="font-cond text-ink-3 text-xs shrink-0">
            {event.registration_type === "new" ? "신규" : "재등록"}
          </span>
          <span className="font-cond font-bold text-xs tabular-nums text-ink-2 shrink-0">
            +{event.sessions_added}회
          </span>
        </div>
        <span className="font-display tabular-nums leading-none shrink-0 whitespace-nowrap text-ink-0" style={{ fontSize: 16 }}>
          {event.amount != null ? `${event.amount.toLocaleString()}원` : "금액 미입력"}
        </span>
      </div>

      {/* 2행 — 날짜·수단(좌하) ↔ 현재 정산 상태 1개(우하, 탭하면 변경 시트) */}
      <div className="flex items-center justify-between gap-3 min-w-0">
        <div className="flex items-center gap-1 min-w-0 text-[11px] font-cond text-ink-3">
          <span className="tabular-nums shrink-0">{event.event_date}</span>
          <span className="text-ink-4 shrink-0">·</span>
          <span className="truncate">{event.payment_method ? PAYMENT_METHOD_LABEL[event.payment_method] : "결제수단 미입력"}</span>
        </div>
        <button
          onClick={() => setShowStatusMenu(true)}
          disabled={updating}
          className="tap-haptic shrink-0 flex items-center gap-0.5 font-cond font-bold text-[11px] leading-none"
          style={{ color: statusColor }}
        >
          {updating && <Loader2 size={11} className="animate-spin mr-0.5" />}
          {SETTLEMENT_STATUS_LABEL[event.settlement_status]}
          <ChevronRight size={11} />
        </button>
      </div>

      {showStatusMenu && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70"
          onClick={(e) => e.target === e.currentTarget && setShowStatusMenu(false)}
        >
          <div className="w-full md:max-w-sm bg-pt-3 anim-fade-slide flex flex-col gap-1 p-2 safe-pb box-border" style={{ borderRadius: "24px 24px 0 0" }}>
            <span className="px-4 pt-2 pb-1 font-cond text-ink-4 text-[11px]">{memberName} · 정산 상태 변경</span>
            {(Object.keys(SETTLEMENT_STATUS_LABEL) as RegistrationEvent["settlement_status"][]).map((s) => (
              <button
                key={s}
                onClick={() => changeStatus(s)}
                className="tap-haptic w-full flex items-center justify-between px-4 py-3.5 rounded-xl font-cond font-semibold text-sm text-ink-1 active:bg-white/[0.04]"
              >
                {SETTLEMENT_STATUS_LABEL[s]}
                {event.settlement_status === s && <Check size={16} className="text-volt" />}
              </button>
            ))}
            <button
              onClick={() => setShowStatusMenu(false)}
              className="tap-haptic w-full text-center px-4 py-3.5 rounded-xl font-cond font-semibold text-sm text-ink-3 mt-1"
              style={{ background: "rgba(255,255,255,0.04)" }}
            >
              닫기
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* 신규 회원 등록 + 첫 결제 통합 모달 — 회원 계정 생성(app/api/auth/create-member)과
   registration_events 첫 등록 이력을 한 번에 저장한다. 계정은 이미 만들어졌는데
   결제 이력 저장만 실패하는 경우, 계정을 되돌리지 않고 에러로 구체적으로 알려서
   통합 등록·정산에서 이력만 다시 추가할 수 있게 한다 */
function NewMemberWithPaymentModal({ onClose, onSaved }: { onClose: () => void; onSaved: (msg: string) => void }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [goal, setGoal] = useState("");
  const [totalSessions, setTotalSessions] = useState("20");
  const [startDate, setStartDate] = useState(getTodayISO());
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [notes, setNotes] = useState("");
  const [gender, setGender] = useState<"male" | "female" | "">("");
  const [birthDate, setBirthDate] = useState("");
  const [programTrack, setProgramTrack] = useState<"rehab_senior" | "strength">("strength");
  const [membershipEndDate, setMembershipEndDate] = useState("");
  const [paymentDate, setPaymentDate] = useState(getTodayISO());
  const [amount, setAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<NonNullable<RegistrationEvent["payment_method"]>>("card");
  const [settlementStatus, setSettlementStatus] = useState<RegistrationEvent["settlement_status"]>("paid");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleTotalSessionsChange = (raw: string) => {
    const digitsOnly = raw.replace(/[^0-9]/g, "");
    setTotalSessions(digitsOnly === "" ? "" : String(Number(digitsOnly)));
  };

  const generatePassword = () => {
    setPassword(String(Math.floor(100000 + Math.random() * 900000)));
  };

  const validateForm = (): string | null => {
    if (!name.trim() || !username.trim() || !password.trim()) return "이름, 아이디, 비밀번호는 필수입니다.";
    if (password.trim().length < 6) return "비밀번호는 최소 6자 이상이어야 합니다 (Supabase 인증 정책).";
    const total = Number(totalSessions);
    if (!total || total <= 0) return "총 세션을 1회 이상 입력해 주세요.";
    if (membershipEndDate && membershipEndDate < startDate) return "만료일은 시작일 이후로 선택해 주세요.";
    if (!paymentDate) return "결제일을 선택해 주세요.";
    const amountNum = amount.trim() === "" ? null : Number(amount);
    if (amountNum === null || Number.isNaN(amountNum) || amountNum < 0) return "결제 금액을 입력해 주세요.";
    return null;
  };

  const save = async () => {
    const validationError = validateForm();
    if (validationError) { setError(validationError); return; }
    setSaving(true);
    setError("");
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) { setError("세션이 만료되었습니다. 다시 로그인해주세요"); return; }

      const total = Number(totalSessions);
      const res = await fetch("/api/auth/create-member", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          goal: goal.trim(),
          startDate,
          totalSessions: total,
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
      if (!res.ok) { setError(result.error ?? "회원 등록에 실패했습니다. 잠시 후 다시 시도해 주세요."); return; }

      const { error: evError } = await supabase.from("registration_events").insert({
        member_id: result.member.id,
        event_date: paymentDate,
        sessions_added: total,
        registration_type: "new",
        period_start: startDate || null,
        period_end: membershipEndDate || null,
        amount: amount ? Number(amount) : null,
        payment_method: paymentMethod,
        settlement_status: settlementStatus,
        memo: notes.trim() || null,
        reflects_total: false,
      });
      if (evError) {
        setError(`회원 계정은 생성됐지만 결제 이력 저장에 실패했어요: ${toKoreanErrorMessage(evError)} 아래쪽 회원 검색에서 ${name.trim()}님을 찾아 다시 등록해 주세요.`);
        onSaved(`${name.trim()}님 회원 등록은 완료됐어요.`);
        return;
      }

      onSaved(`${name.trim()}님 등록·첫 결제가 저장됐어요.`);
      onClose();
    } catch (e) {
      setError(toKoreanErrorMessage(e, "네트워크 연결을 확인한 뒤 다시 시도해 주세요."));
    } finally {
      setSaving(false);
    }
  };

  const amountNum = amount.trim() === "" ? null : Number(amount);
  const saveLabel = saving
    ? "등록 중..."
    : amountNum !== null && !Number.isNaN(amountNum) && amountNum > 0
    ? `${amountNum.toLocaleString()}원 저장하기`
    : "등록·결제 저장";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/85 backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full md:max-w-md max-h-[92vh] overflow-y-auto overflow-x-hidden bg-pt-3 anim-fade-slide flex flex-col gap-4 p-7 safe-pb box-border border border-white/10 rounded-3xl">
        <h3 className="font-display text-2xl text-ink-0 tracking-wider leading-none">
          신규 회원 등록
        </h3>

        <Input placeholder="이름 *" value={name} onChange={(e) => setName(e.target.value)} className={`w-full min-w-0 box-border ${FLAT_INPUT}`} />

        <div className="grid grid-cols-2 gap-3 w-full min-w-0 max-w-full overflow-hidden box-border">
          <Input
            placeholder="아이디 *"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className={`w-full min-w-0 max-w-full box-border ${FLAT_INPUT}`}
          />
          <div className="flex flex-col gap-1.5 min-w-0">
            <Input
              placeholder="비밀번호 *"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={`w-full min-w-0 max-w-full box-border ${FLAT_INPUT}`}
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
        <p className="text-[10px] font-cond text-ink-4 leading-none -mt-2.5">최소 6자 이상 (Supabase 인증 정책)</p>

        <div className="grid grid-cols-2 gap-3 w-full min-w-0 max-w-full overflow-hidden box-border">
          <div className="flex flex-col gap-2.5 min-w-0">
            <label className="text-xs font-cond text-ink-2 leading-none tracking-wide-2 uppercase">성별</label>
            <select
              value={gender}
              onChange={(e) => setGender(e.target.value as "male" | "female" | "")}
              className={`pt-input w-full min-w-0 max-w-full box-border ${FLAT_INPUT}`}
            >
              <option value="">선택안함</option>
              <option value="male">남성</option>
              <option value="female">여성</option>
            </select>
          </div>
          <div className="flex flex-col gap-2.5 min-w-0 overflow-hidden">
            <label className="text-xs font-cond text-ink-2 leading-none tracking-wide-2 uppercase">생년월일</label>
            <Input
              type="date"
              value={birthDate}
              onChange={(e) => setBirthDate(e.target.value)}
              className={`w-full min-w-0 max-w-full box-border ${FLAT_INPUT}`}
              style={{ colorScheme: "dark" }}
            />
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <label className="text-xs font-cond text-ink-2 leading-none tracking-wide-2 uppercase">프로그램 트랙</label>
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
                  className={`tap-haptic flex-1 rounded-xl py-2.5 font-cond font-bold text-sm transition-colors ${
                    active ? "bg-white/[0.12] text-white" : "bg-white/[0.04] text-neutral-400"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <Input placeholder="전화번호" value={phone} onChange={(e) => setPhone(e.target.value)} className={`w-full min-w-0 box-border ${FLAT_INPUT}`} />
        <Input placeholder="운동 목표" value={goal} onChange={(e) => setGoal(e.target.value)} className={`w-full min-w-0 box-border ${FLAT_INPUT}`} />

        <div className="grid grid-cols-2 gap-3 w-full min-w-0 max-w-full overflow-hidden box-border">
          <div className="flex flex-col gap-2.5 min-w-0">
            <label className="text-xs font-cond text-ink-2 leading-none tracking-wide-2 uppercase">총 세션</label>
            <div className="flex items-center gap-1 flex-wrap">
              {[10, 20, 30, 50].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setTotalSessions(String(n))}
                  className={`tap-haptic px-2 py-1 rounded-md font-cond font-bold text-[10px] leading-none transition-colors ${
                    totalSessions === String(n) ? "bg-white/[0.12] text-white" : "bg-white/[0.04] text-neutral-400"
                  }`}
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
              className={`w-full min-w-0 max-w-full box-border ${FLAT_INPUT}`}
            />
          </div>
          <div className="flex flex-col gap-2.5 min-w-0 overflow-hidden">
            <label className="text-xs font-cond text-ink-2 leading-none tracking-wide-2 uppercase">시작일</label>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className={`w-full min-w-0 max-w-full box-border ${FLAT_INPUT}`}
              style={{ colorScheme: "dark" }}
            />
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <label className="text-xs font-cond text-ink-2 leading-none tracking-wide-2 uppercase">만료일 (선택)</label>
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
                className="tap-haptic px-3 py-1.5 rounded-full font-cond font-bold text-[11px] leading-none transition-colors bg-white/[0.04]"
                style={{ color: "var(--ink-3)" }}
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
              className={`w-full min-w-0 max-w-full box-border ${FLAT_INPUT}`}
              style={{ colorScheme: "dark" }}
            />
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <Input placeholder="특이사항 / 부상 이력" value={notes} onChange={(e) => setNotes(e.target.value)} className={`w-full min-w-0 box-border ${FLAT_INPUT}`} />
          <p className="text-[10px] font-cond text-ink-4 leading-none">회원에게 보이지 않는 트레이너 전용 비공개 메모로 저장됩니다</p>
        </div>

        {/* 결제 정보 — 신규 등록과 첫 결제를 한 번에 기록 */}
        <div className="flex flex-col gap-3 rounded-xl p-3.5" style={{ background: "#1C1C1E" }}>
          <p className="text-[10px] font-cond font-bold text-ink-3 uppercase tracking-wider leading-none">결제 정보</p>
          <div className="grid grid-cols-2 gap-3 w-full min-w-0 max-w-full overflow-hidden box-border">
            <div className="flex flex-col gap-1.5 min-w-0">
              <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">결제일</label>
              <DateField value={paymentDate} onChange={setPaymentDate} placeholder="결제일 선택" className={FLAT_INPUT} />
            </div>
            <div className="flex flex-col gap-1.5 min-w-0">
              <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">결제 금액</label>
              <Input
                type="number"
                inputMode="numeric"
                placeholder="예: 600000"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ""))}
                onFocus={(e) => e.target.select()}
                className={`w-full min-w-0 max-w-full box-border ${FLAT_INPUT}`}
              />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">결제 수단</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
              className={`pt-input w-full min-w-0 max-w-full box-border ${FLAT_INPUT}`}
              style={{ colorScheme: "dark" }}
            >
              {(Object.keys(PAYMENT_METHOD_LABEL) as (keyof typeof PAYMENT_METHOD_LABEL)[]).map((key) => (
                <option key={key} value={key}>{PAYMENT_METHOD_LABEL[key]}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-[9px] font-cond text-ink-3 uppercase leading-none">정산 상태</label>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(SETTLEMENT_STATUS_LABEL) as RegistrationEvent["settlement_status"][]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSettlementStatus(s)}
                  className={`tap-haptic rounded-xl py-2 font-cond font-bold text-xs ${
                    settlementStatus === s ? "bg-white/[0.12] text-white" : "text-neutral-400"
                  }`}
                >
                  {SETTLEMENT_STATUS_LABEL[s]}
                </button>
              ))}
            </div>
          </div>
        </div>

        {error && (
          <div className="text-sm text-danger font-cond bg-danger-soft px-4 py-3 rounded-xl">
            {error}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 pt-2">
          <button onClick={save} disabled={saving} className={ctaClass(saving)}>
            {saving && <Loader2 size={15} className="animate-spin" />}
            {saveLabel}
          </button>
          <button
            onClick={onClose}
            className="tap-haptic h-[52px] rounded-2xl font-cond font-semibold text-[15px] bg-white/[0.06] text-neutral-300"
          >
            취소
          </button>
        </div>
      </div>
    </div>
  );
}
