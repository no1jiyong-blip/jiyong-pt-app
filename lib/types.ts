/* ════════════════════════════════════════════════════════════
   PT MEMBER · 데이터 타입 + 비즈니스 로직
   ════════════════════════════════════════════════════════════ */

export interface User {
  id: string;
  username: string;
  role: "trainer" | "member";
  member_id: string | null;
  created_at: string;
}

export interface Member {
  id: string;
  name: string;
  phone: string | null;
  goal: string | null;
  start_date: string | null;
  session_start_date: string | null;
  total_sessions: number;
  used_sessions: number;
  notes: string | null;
  gender: "male" | "female" | null;
  birth_date: string | null;
  trainer_assessment: string | null;
  weekly_mission: string | null;
  // 'rehab_senior' = 시니어·재활 트랙 (근력 기록 없이 출석·숙제·컨디션 중심),
  // 'strength' = 근력·퍼포먼스 트랙 (기존 3대 중량 중심 화면) — 기존 회원 기본값
  program_track: "rehab_senior" | "strength";
  // 수강 만료일 — 미설정(null) 가능, 설정 시 D-day/임박 표시에 사용
  membership_end_date: string | null;
  // 운동 목표 및 방향성 — 한 줄 goal과 별개의 여러 줄 메모 (단기/장기 구분)
  goal_direction: string | null;
  goal_direction_long: string | null;
  // 카톡 알림 설정 — 실제 발송 API 연동 전까지는 켜져 있어도 전송되지 않음
  notify_day_before: boolean;
  notify_same_day_complete: boolean;
  // 재등록 상담 상태(CS) — 세션/수강기간의 "홀딩"과는 별개 개념
  renewal_status: "not_contacted" | "in_discussion" | "confirmed" | "on_hold";
  // 회원 목록 노출 여부 — 트레이너가 명시적으로 전환하는 플래그. 잔여 세션이
  // 0이 됐다고 자동으로 false가 되지 않음(재등록 누락 방지) — 기본값 true
  is_active: boolean;
  created_at: string;
}

export interface BodyMeasurement {
  id: string;
  member_id: string;
  measured_at: string;
  weight_kg: number | null;
  skeletal_muscle_kg: number | null;
  body_fat_kg: number | null;
  body_fat_pct: number | null;
  whr: number | null;
  bmr_kcal: number | null;
  note: string | null;
  created_at: string;
}

export interface Session {
  id: string;
  member_id: string;
  session_number: number | null;
  date: string;
  time: string | null;
  status: "scheduled" | "completed" | "cancelled";
  title: string | null;
  trainer_note: string | null;
  feedback: string | null;
  video_url: string | null;
  // 트레이너 전용 비공개 특이사항 — 회원 화면에는 절대 노출하지 않음
  private_note: string | null;
  // 'test' = 테스트/평가, 'care' = 케어·재활 (선택, 레거시 — 신규 입력은 care_note 사용)
  session_type: "test" | "care" | null;
  // 근육 케어(이완/케어) 내역 — 트레이너 전용, 회원 화면에는 노출하지 않음
  care_note: string | null;
  created_at: string;
}

export interface ExerciseRecord {
  id: string;
  session_id: string;
  exercise_name: string;
  weight: number | null;
  reps: number | null;
  sets: number | null;
  // 종목별 작은 특이사항 — 트레이너 전용 (예: "TFL 단축, 좌측 약화")
  description: string | null;
  // 종목별 수행 점수(0~100) — 트레이너 운동일지 피드에만 표시
  score: number | null;
  // 종목별 짧은 피드백 — 트레이너 전용, 회원 화면에는 절대 노출하지 않음
  feedback: string | null;
  created_at: string;
}

export interface Homework {
  id: string;
  member_id: string;
  week_start: string;
  content: string;
  is_completed: boolean;
  created_at: string;
}

/* 등록·결제 이력(CRM) — 트레이너가 세션 수(총 등록 횟수)를 늘릴 때마다, 또는 회원
   상세의 "등록·결제 이력"에서 새 등록/재등록을 추가할 때마다 한 줄씩 기록된다.
   통계 탭의 "재등록률" 집계에도 함께 쓰인다. 이 테이블 도입 이전 데이터는 없음(소급 불가) */
export interface RegistrationEvent {
  id: string;
  member_id: string;
  event_date: string; // 'YYYY-MM-DD' — 결제일/등록일
  sessions_added: number;
  registration_type: "new" | "renewal";
  period_start: string | null;
  period_end: string | null;
  memo: string | null;
  // true면 sessions_added가 members.total_sessions에 실제 반영된 상태 —
  // 수정 시 차이만큼 total_sessions을 함께 조정하고 삭제 시 되돌린다.
  // false는 과거 이력만 보완 기록한 행(total_sessions 영향 없음)
  reflects_total: boolean;
  amount: number | null;
  payment_method: "card" | "transfer" | "cash" | "other" | null;
  settlement_status: "paid" | "unpaid" | "refunded";
  created_at: string;
}

/* 홀딩(일시정지/기간연장)·수동 회차 조정 감사 로그 — 조회 전용.
   "회차 충전·조정"에서 총/사용 횟수를 바꾸거나 "홀딩 등록"으로 수강기간을
   연장할 때마다 한 줄씩 쌓인다 */
export interface MemberAdjustmentLog {
  id: string;
  member_id: string;
  log_date: string;
  kind: "hold" | "session_adjust";
  change_value: string;
  reason: string | null;
  created_at: string;
}

/* 회원 상태 이미지(트레이너 전용) — 실제 파일은 Supabase Storage의
   member-status-images 버킷(비공개)에 있고, storage_path는 그 경로 */
export interface MemberStatusImage {
  id: string;
  member_id: string;
  storage_path: string;
  captured_at: string;
  memo: string | null;
  // 회원당 최대 1장만 true — 운동일지 탭 상단 썸네일에 쓰이는 "대표" 지정
  is_primary: boolean;
  created_at: string;
}

/* 카톡 알림 문구 발송/복사 로그 — 1단계(현재)는 "문구 복사" 버튼을 누를 때마다
   status='copied'로 기록된다. 알림톡 API/웹훅을 연동하면 같은 테이블에
   status='sent'|'failed'로 실제 발송 결과를 남기면 된다 */
export interface NotificationLog {
  id: string;
  member_id: string;
  notify_type: "day_before" | "same_day_complete";
  channel: string;
  status: "copied" | "pending" | "sent" | "failed";
  message: string;
  created_at: string;
}

export interface PersonalLog {
  id: string;
  member_id: string;
  log_date: string;
  exercise_name: string;
  reps: number | null;
  sets: number | null;
  weight: number | null;          // 세트 중 최고 무게
  memo: string | null;
  workout_memo: string | null;   // 카드 대표 메모 (예: 하체운동)
  condition_score: number | null; // 컨디션 1-10
  created_at: string;
}

export interface BenchmarkData {
  id: string;
  gender: "male" | "female";
  age_group: "20s" | "30s" | "40s" | "50s" | "60+";
  exercise_name: string;
  beginner_kg: number;
  intermediate_kg: number;
  advanced_kg: number;
  elite_kg: number;
  core_ratio_target?: number;  // 3대 운동 대비 코어 목표 비율 (기본 0.35)
  balance_threshold?: number;  // 좌우 균형 임계값 (기본 0.90)
}

export interface SessionQuality {
  id: string;
  session_id: string;
  core_score: number | null;     // 1-10: 높을수록 자세 유지 잘됨
  left_score: number | null;     // 1-10: 좌측 근력
  right_score: number | null;    // 1-10: 우측 근력
  balance_note: string | null;   // 트레이너 코멘트
  test_note: string | null;      // 진행한 테스트 간단 메모 (예: "토마스 테스트, Y밸런스")
  created_at: string;
}


/* ─── Brzycki 1RM 공식 ─────────────────────────── */
export function calcOneRM(weight: number, reps: number): number {
  if (weight <= 0 || reps <= 0) return 0;
  if (reps === 1) return Math.round(weight);
  if (reps >= 37) return Math.round(weight);
  return Math.round(weight * (36 / (37 - reps)));
}


/* ─── 운동 종목 카테고리 (v2 정식 체계) ──────────── */
export const EXERCISE_GROUPS = {
  big3: ["스쿼트", "데드리프트", "벤치프레스"],
  upper: [
    "케이블 로우",
    "랫풀다운",
    "풀업머신",
    "체스트프레스",
    "숄더프레스",
  ],
  lower: [
    "레그익스텐션",
    "레그컬",
    "힙어브덕션",
    "힙어덕션",
    "글루트머신",
    "레그프레스",
  ],
} as const;

export type ExerciseGroupKey = keyof typeof EXERCISE_GROUPS;

export const EXERCISE_GROUP_LABELS: Record<ExerciseGroupKey, string> = {
  big3: "3대 운동",
  upper: "상체 운동",
  lower: "하체 운동",
};

/* 모든 운동 종목 평면 리스트 (드롭다운/입력용) */
export const ALL_EXERCISES: readonly string[] = [
  ...EXERCISE_GROUPS.big3,
  ...EXERCISE_GROUPS.upper,
  ...EXERCISE_GROUPS.lower,
];


/* ─── 연령대 계산 ──────────────────────────────── */
export function getAgeGroup(birthDate: string | null): BenchmarkData["age_group"] | null {
  if (!birthDate) return null;
  const birth = new Date(birthDate);
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) age--;
  if (age < 30) return "20s";
  if (age < 40) return "30s";
  if (age < 50) return "40s";
  if (age < 60) return "50s";
  return "60+";
}

export function getAge(birthDate: string | null): number | null {
  if (!birthDate) return null;
  const birth = new Date(birthDate);
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) age--;
  return age;
}
