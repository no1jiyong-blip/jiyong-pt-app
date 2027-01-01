-- ════════════════════════════════════════════════════════════════
-- PT Coach Pro — 최종 통합 스키마 (Final Consolidated Schema)
--
-- 기존에 흩어져 있던 SUPABASE_FINAL / V2 / V3 / V4 / V5 SQL을 전부
-- 합쳐서, 한 번만 실행하면 되는 최종 버전으로 정리한 파일입니다.
--
-- 이미 일부 테이블/컬럼이 존재해도, 존재하지 않아도 안전하게
-- 반복 실행할 수 있도록 전부 IF NOT EXISTS 로 작성했습니다.
-- (즉, 여러 번 실행해도 데이터가 지워지거나 에러가 나지 않습니다)
--
-- 실행 방법: Supabase 대시보드 → SQL Editor → 새 쿼리 → 전체 붙여넣기 → Run
-- ════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

-- ─── 1. members : 회원 정보 ───────────────────────────────────
create table if not exists members (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null,
  phone               text,
  goal                text,
  start_date          date,
  session_start_date  date,
  total_sessions      integer default 0,
  used_sessions       integer default 0,
  notes               text,
  gender              text check (gender in ('male', 'female')),
  birth_date          date,
  trainer_assessment  text,
  weekly_mission      text,
  created_at          timestamptz default now()
);
alter table members add column if not exists gender text check (gender in ('male', 'female'));
alter table members add column if not exists birth_date date;
alter table members add column if not exists trainer_assessment text;
alter table members add column if not exists weekly_mission text;
-- 'rehab_senior'(시니어·재활) / 'strength'(근력·퍼포먼스) — 기존 회원은 전부 'strength' 기본값으로 유지
alter table members add column if not exists program_track text not null default 'strength'
  check (program_track in ('rehab_senior', 'strength'));
-- 수강 만료일 — 미설정 가능, 회원 상세 "정보·만료" 세그먼트의 D-day/임박 표시용
alter table members add column if not exists membership_end_date date;
-- 운동 목표 및 방향성 — 한 줄 goal과 별개로, 트레이너가 자유롭게 적는 여러 줄 메모
-- (goal_direction = 단기 목표, goal_direction_long = 장기 목표)
alter table members add column if not exists goal_direction text;
alter table members add column if not exists goal_direction_long text;
-- 카톡 알림 설정 — 실제 발송 API 연동 전까지는 켜져 있어도 전송되지 않음(lib/kakaoNotify.ts 참고)
alter table members add column if not exists notify_day_before boolean not null default false;
alter table members add column if not exists notify_same_day_complete boolean not null default false;
-- 재등록 상담 상태(CS) — 세션/수강기간의 "홀딩"과는 별개로, 재등록 안내 대화가
-- 어느 단계인지만 표시하는 상담용 플래그
alter table members add column if not exists renewal_status text not null default 'not_contacted';
alter table members drop constraint if exists members_renewal_status_check;
alter table members add constraint members_renewal_status_check
  check (renewal_status in ('not_contacted', 'in_discussion', 'confirmed', 'on_hold'));
-- 회원 목록 활성/비활성 — 트레이너가 회원 상세에서 명시적으로 전환하는 플래그.
-- 잔여 세션 0(만료)과는 별개 개념이라 재등록 전에 회원이 목록에서 사라지지 않음
alter table members add column if not exists is_active boolean not null default true;
alter table members disable row level security;

-- ─── 2. users : 로그인 계정 ────────────────────────────────────
create table if not exists users (
  id          uuid primary key default gen_random_uuid(),
  username    text not null unique,
  password    text, -- 더 이상 안 씀 (인증은 Supabase Auth가 담당, users/README.md 참고)
  role        text not null check (role in ('trainer', 'member')),
  member_id   uuid references members(id) on delete cascade,
  created_at  timestamptz default now()
);
alter table users alter column password drop not null;
alter table users disable row level security;

-- ─── 3. sessions : PT 수업 일정/기록 ───────────────────────────
create table if not exists sessions (
  id              uuid primary key default gen_random_uuid(),
  member_id       uuid not null references members(id) on delete cascade,
  session_number  integer,
  date            date not null,
  time            text,
  status          text not null default 'scheduled' check (status in ('scheduled', 'completed', 'cancelled')),
  title           text,
  trainer_note    text,
  feedback        text,
  video_url       text,
  created_at      timestamptz default now()
);
alter table sessions add column if not exists video_url text;
-- 트레이너 전용 비공개 특이사항 — 회원 화면 컴포넌트에서 조회·렌더링하지 않음(trainer_assessment와 동일한 방식)
alter table sessions add column if not exists private_note text;
-- 세션 구분 태그: 'test'(테스트/평가) / 'care'(케어·재활) — 선택 사항, 레거시(신규 입력은 care_note 사용)
alter table sessions add column if not exists session_type text check (session_type in ('test', 'care'));
-- 근육 케어(이완/케어) 내역 — 트레이너 전용, private_note와 동일하게 회원 화면에는 노출하지 않음
alter table sessions add column if not exists care_note text;
alter table sessions disable row level security;
create index if not exists idx_sessions_member on sessions(member_id, date desc);

-- ─── 4. exercise_records : 수업별 운동 기록 ────────────────────
create table if not exists exercise_records (
  id             uuid primary key default gen_random_uuid(),
  session_id     uuid not null references sessions(id) on delete cascade,
  exercise_name  text not null,
  weight         numeric,
  reps           integer,
  sets           integer,
  description    text,
  created_at     timestamptz default now()
);
alter table exercise_records add column if not exists description text;
-- 종목별 수행 점수(0~100, 트레이너 입력) · 종목별 짧은 피드백(트레이너 전용, 회원에게 노출 안 함)
alter table exercise_records add column if not exists score integer check (score between 0 and 100);
alter table exercise_records add column if not exists feedback text;
alter table exercise_records disable row level security;
create index if not exists idx_exercise_records_session on exercise_records(session_id);

-- ─── 5. homework : 이주의 숙제 ─────────────────────────────────
create table if not exists homework (
  id            uuid primary key default gen_random_uuid(),
  member_id     uuid not null references members(id) on delete cascade,
  week_start    date not null,
  content       text not null,
  is_completed  boolean not null default false,
  created_at    timestamptz default now()
);
alter table homework disable row level security;
create index if not exists idx_homework_member on homework(member_id, week_start desc);

-- ─── 6. personal_logs : 회원 개인 운동 일지 ────────────────────
create table if not exists personal_logs (
  id                uuid primary key default gen_random_uuid(),
  member_id         uuid not null references members(id) on delete cascade,
  log_date          date not null,
  exercise_name     text not null,
  reps              integer,
  sets              integer,
  memo              text,
  workout_memo      text,
  condition_score   smallint check (condition_score between 1 and 10),
  created_at        timestamptz default now()
);
alter table personal_logs add column if not exists workout_memo text;
alter table personal_logs add column if not exists condition_score smallint check (condition_score between 1 and 10);
alter table personal_logs add column if not exists weight numeric; -- 세트 중 최고 무게 (상세 기록 모달의 "직전 기록" 프리필·"최고 Xkg" 요약용)
alter table personal_logs disable row level security;
create index if not exists idx_personal_logs_member on personal_logs(member_id, log_date desc);

-- ─── 7. benchmark_data : ACSM 성별/연령별 1RM 벤치마크 ─────────
create table if not exists benchmark_data (
  id                  uuid primary key default gen_random_uuid(),
  gender              text not null check (gender in ('male', 'female')),
  age_group           text not null check (age_group in ('20s', '30s', '40s', '50s', '60+')),
  exercise_name       text not null,
  beginner_kg         numeric not null,
  intermediate_kg     numeric not null,
  advanced_kg         numeric not null,
  elite_kg            numeric not null,
  core_ratio_target   numeric default 0.35,
  balance_threshold   numeric default 0.90,
  created_at          timestamptz default now(),
  unique (gender, age_group, exercise_name)
);
alter table benchmark_data add column if not exists core_ratio_target numeric default 0.35;
alter table benchmark_data add column if not exists balance_threshold numeric default 0.90;
alter table benchmark_data disable row level security;

-- ─── 8. session_quality : 코어/밸런스 점수 (트레이너 입력) ─────
create table if not exists session_quality (
  id            uuid primary key default gen_random_uuid(),
  session_id    uuid not null references sessions(id) on delete cascade,
  core_score    integer check (core_score between 1 and 10),
  left_score    integer check (left_score between 1 and 10),
  right_score   integer check (right_score between 1 and 10),
  balance_note  text,
  created_at    timestamptz default now(),
  unique (session_id)
);
-- 초기 평가/테스트로 어떤 테스트를 진행했는지 간단히 적어두는 메모 (예: "토마스 테스트, Y밸런스")
alter table session_quality add column if not exists test_note text;
alter table session_quality disable row level security;

-- ─── 9. body_measurements : 인바디 측정 이력 ───────────────────
create table if not exists body_measurements (
  id                   uuid primary key default gen_random_uuid(),
  member_id            uuid not null references members(id) on delete cascade,
  measured_at          date not null default current_date,
  weight_kg            numeric(5,1),
  skeletal_muscle_kg   numeric(4,1),
  body_fat_kg          numeric(4,1),
  body_fat_pct         numeric(4,1),
  whr                  numeric(4,3),
  bmr_kcal             integer,
  note                 text,
  created_at           timestamptz default now()
);
alter table body_measurements disable row level security;
create index if not exists idx_body_measurements_member on body_measurements(member_id, measured_at desc);

-- ─── 10. registration_events : 등록·결제 이력 (CRM) + 재등록률 집계 겸용 ───
-- 트레이너가 세션 수정 모달에서 총 등록 횟수를 늘릴 때마다, 또는 회원 상세의
-- "등록·결제 이력"에서 새 등록/재등록을 추가할 때마다 한 줄씩 기록됨.
-- 이 테이블 도입 이전 시점의 재등록은 소급 기록되지 않음.
create table if not exists registration_events (
  id                 uuid primary key default gen_random_uuid(),
  member_id          uuid not null references members(id) on delete cascade,
  event_date         date not null default current_date,
  sessions_added     integer not null,
  -- 'new' = 신규 등록, 'renewal' = 재등록 (세션 수정 모달의 빠른 조정은 전부 재등록으로 기록)
  registration_type  text not null default 'renewal' check (registration_type in ('new', 'renewal')),
  -- 이 등록 건 기준 수강 기간 스냅샷 — 미입력 가능
  period_start       date,
  period_end         date,
  memo               text,
  -- 이 행의 sessions_added가 members.total_sessions에 실제 반영되었는지 —
  -- true면 수정 시 차이만큼 total_sessions을 함께 조정하고 삭제 시 되돌림,
  -- false(순수 과거 이력 보완용 기록)면 total_sessions을 절대 건드리지 않음
  reflects_total     boolean not null default true,
  -- 결제·정산 정보 — 전부 미입력 가능(과거 이력 보완 시 모를 수 있음)
  amount             numeric,
  payment_method     text check (payment_method in ('card', 'transfer', 'cash', 'other')),
  settlement_status  text not null default 'paid' check (settlement_status in ('paid', 'unpaid', 'refunded')),
  created_at         timestamptz default now()
);
alter table registration_events disable row level security;
create index if not exists idx_registration_events_member on registration_events(member_id, event_date desc);

-- 기존에 이미 만들어진 테이블에도 안전하게 반영 (여러 번 실행해도 무해)
alter table registration_events add column if not exists registration_type text not null default 'renewal';
alter table registration_events drop constraint if exists registration_events_registration_type_check;
alter table registration_events add constraint registration_events_registration_type_check
  check (registration_type in ('new', 'renewal'));
alter table registration_events add column if not exists period_start date;
alter table registration_events add column if not exists period_end date;
alter table registration_events add column if not exists memo text;
alter table registration_events add column if not exists reflects_total boolean not null default true;
alter table registration_events add column if not exists amount numeric;
alter table registration_events add column if not exists payment_method text;
alter table registration_events drop constraint if exists registration_events_payment_method_check;
alter table registration_events add constraint registration_events_payment_method_check
  check (payment_method is null or payment_method in ('card', 'transfer', 'cash', 'other'));
alter table registration_events add column if not exists settlement_status text not null default 'paid';
alter table registration_events drop constraint if exists registration_events_settlement_status_check;
alter table registration_events add constraint registration_events_settlement_status_check
  check (settlement_status in ('paid', 'unpaid', 'refunded'));

-- ─── 11. member_adjustment_logs : 홀딩(일시정지/기간연장) · 수동 회차 조정 이력 ───
-- "회차 충전·조정"에서 총/사용 횟수를 직접 바꾸거나, 회원 상세의 "홀딩 등록"으로
-- 수강 기간을 연장할 때마다 한 줄씩 기록되는 감사 로그(조회 전용)
create table if not exists member_adjustment_logs (
  id            uuid primary key default gen_random_uuid(),
  member_id     uuid not null references members(id) on delete cascade,
  log_date      date not null default current_date,
  kind          text not null check (kind in ('hold', 'session_adjust')),
  change_value  text not null,
  reason        text,
  created_at    timestamptz default now()
);
-- 트레이너 전용 조회/쓰기 — rls-policies.sql 11번 항목에서 "트레이너 전체 접근"
-- 정책을 건다. RLS를 disable 상태로 두면 Supabase 대시보드의 "Enable RLS"
-- 린터 경고를 보고 실수로 enable만 누르는 순간 정책 없이 전부 막혀버리므로,
-- 처음부터 enable + 정책 조합으로 만들어 그 사고를 원천 차단한다
alter table member_adjustment_logs enable row level security;
create index if not exists idx_member_adjustment_logs_member on member_adjustment_logs(member_id, log_date desc);

-- ─── 12. member_status_images : 회원 상태 이미지(트레이너 전용) ───
-- 실제 파일은 Supabase Storage의 member-status-images 버킷에 저장되고,
-- 이 테이블은 날짜·메모와 함께 그 경로(storage_path)만 들고 있다
create table if not exists member_status_images (
  id            uuid primary key default gen_random_uuid(),
  member_id     uuid not null references members(id) on delete cascade,
  storage_path  text not null,
  captured_at   date not null default current_date,
  memo          text,
  -- 회원당 최대 1장만 true — 운동일지 탭 상단 썸네일에 쓰이는 "대표" 지정
  is_primary    boolean not null default false,
  created_at    timestamptz default now()
);
-- 트레이너 전용 조회/쓰기 — rls-policies.sql 12번 항목에서 "트레이너 전체 접근"
-- 정책을 건다(위 member_adjustment_logs와 같은 이유로 disable 대신 enable+정책 조합)
alter table member_status_images enable row level security;
create index if not exists idx_member_status_images_member on member_status_images(member_id, captured_at desc);

-- 기존에 이미 만들어진 테이블에도 안전하게 반영 (여러 번 실행해도 무해)
alter table member_status_images add column if not exists is_primary boolean not null default false;
-- 회원당 대표 이미지는 최대 1장만 허용 (부분 유니크 인덱스)
drop index if exists idx_member_status_images_one_primary;
create unique index idx_member_status_images_one_primary on member_status_images(member_id) where is_primary;

-- 상태 이미지 전용 비공개 스토리지 버킷 — 트레이너만 업로드/조회/삭제 가능하도록
-- rls-policies.sql에서 storage.objects에 정책을 건다 (반드시 그 스크립트까지 실행할 것)
insert into storage.buckets (id, name, public)
values ('member-status-images', 'member-status-images', false)
on conflict (id) do nothing;

-- ─── 13. notification_logs : 카톡 알림 문구 발송/복사 로그 ───
-- 1단계(현재)는 실제 발송 API가 없어 "문구 복사" 버튼을 누를 때마다
-- status='copied'로 한 줄 기록된다. 나중에 알림톡 API/웹훅을 연동하면
-- 같은 테이블에 status='sent'|'failed'로 실제 발송 결과를 남기면 된다
-- (lib/kakaoNotify.ts가 그 연동 지점).
create table if not exists notification_logs (
  id           uuid primary key default gen_random_uuid(),
  member_id    uuid not null references members(id) on delete cascade,
  notify_type  text not null check (notify_type in ('day_before', 'same_day_complete')),
  channel      text not null default 'kakao',
  status       text not null default 'copied' check (status in ('copied', 'pending', 'sent', 'failed')),
  message      text not null,
  created_at   timestamptz default now()
);
alter table notification_logs disable row level security;
create index if not exists idx_notification_logs_member on notification_logs(member_id, created_at desc);

-- ════════════════════════════════════════════════════════════════
-- 14. ACSM 벤치마크 기준값 시딩 (실제 서비스 로직에 필요한 참조 데이터,
--     회원 더미 데이터 아님 — 근력 비교 차트가 이 값을 기준으로 동작합니다)
-- ════════════════════════════════════════════════════════════════
insert into benchmark_data (gender, age_group, exercise_name, beginner_kg, intermediate_kg, advanced_kg, elite_kg) values
  ('male', '20s', '벤치프레스', 60, 85, 110, 140),
  ('male', '20s', '스쿼트', 80, 110, 145, 180),
  ('male', '20s', '데드리프트', 100, 135, 175, 215),
  ('male', '20s', '케이블 로우', 50, 70, 90, 115),
  ('male', '20s', '랫풀다운', 55, 75, 95, 120),
  ('male', '20s', '풀업머신', 50, 70, 95, 120),
  ('male', '20s', '체스트프레스', 55, 75, 100, 125),
  ('male', '20s', '숄더프레스', 35, 50, 70, 90),
  ('male', '20s', '레그익스텐션', 50, 70, 90, 115),
  ('male', '20s', '레그컬', 40, 55, 75, 95),
  ('male', '20s', '힙어브덕션', 50, 70, 90, 115),
  ('male', '20s', '힙어덕션', 50, 70, 90, 115),
  ('male', '20s', '글루트머신', 80, 110, 140, 175),
  ('male', '20s', '레그프레스', 140, 195, 250, 320),
  ('female', '20s', '벤치프레스', 25, 40, 55, 70),
  ('female', '20s', '스쿼트', 40, 60, 80, 105),
  ('female', '20s', '데드리프트', 50, 75, 100, 130),
  ('female', '20s', '케이블 로우', 25, 40, 55, 70),
  ('female', '20s', '랫풀다운', 25, 40, 55, 70),
  ('female', '20s', '풀업머신', 25, 40, 60, 75),
  ('female', '20s', '체스트프레스', 25, 40, 55, 70),
  ('female', '20s', '숄더프레스', 15, 25, 40, 55),
  ('female', '20s', '레그익스텐션', 25, 40, 55, 70),
  ('female', '20s', '레그컬', 20, 30, 45, 60),
  ('female', '20s', '힙어브덕션', 30, 45, 65, 80),
  ('female', '20s', '힙어덕션', 30, 45, 65, 80),
  ('female', '20s', '글루트머신', 50, 75, 100, 130),
  ('female', '20s', '레그프레스', 80, 120, 160, 210),
  ('male', '30s', '벤치프레스', 55, 80, 105, 130),
  ('male', '30s', '스쿼트', 75, 105, 135, 170),
  ('male', '30s', '데드리프트', 95, 130, 165, 200),
  ('male', '30s', '케이블 로우', 50, 65, 85, 110),
  ('male', '30s', '랫풀다운', 50, 70, 90, 115),
  ('male', '30s', '풀업머신', 45, 65, 90, 115),
  ('male', '30s', '체스트프레스', 50, 70, 95, 120),
  ('male', '30s', '숄더프레스', 32, 47, 65, 85),
  ('male', '30s', '레그익스텐션', 47, 65, 85, 108),
  ('male', '30s', '레그컬', 38, 52, 70, 90),
  ('male', '30s', '힙어브덕션', 47, 65, 85, 108),
  ('male', '30s', '힙어덕션', 47, 65, 85, 108),
  ('male', '30s', '글루트머신', 75, 105, 135, 165),
  ('male', '30s', '레그프레스', 130, 185, 240, 305),
  ('female', '30s', '벤치프레스', 22, 37, 52, 65),
  ('female', '30s', '스쿼트', 37, 57, 75, 100),
  ('female', '30s', '데드리프트', 47, 70, 95, 122),
  ('female', '30s', '케이블 로우', 22, 37, 52, 65),
  ('female', '30s', '랫풀다운', 22, 37, 52, 65),
  ('female', '30s', '풀업머신', 22, 37, 55, 70),
  ('female', '30s', '체스트프레스', 22, 37, 52, 65),
  ('female', '30s', '숄더프레스', 14, 22, 37, 50),
  ('female', '30s', '레그익스텐션', 22, 37, 52, 65),
  ('female', '30s', '레그컬', 18, 27, 42, 55),
  ('female', '30s', '힙어브덕션', 27, 42, 60, 75),
  ('female', '30s', '힙어덕션', 27, 42, 60, 75),
  ('female', '30s', '글루트머신', 47, 70, 95, 122),
  ('female', '30s', '레그프레스', 75, 113, 150, 195)
on conflict (gender, age_group, exercise_name) do nothing;

-- ════════════════════════════════════════════════════════════════
-- 12. 트레이너 프로필 행 부트스트랩
--     (더미 데이터 아님. 단, 이것만으로는 로그인이 안 됩니다 —
--      Supabase Auth 쪽에 admin@ptcoachpro.internal 계정을 만들고
--      이 행의 id를 그 계정 id로 연결해야 함. supabase/README.md의
--      "인증 설정" 섹션 참고)
-- ════════════════════════════════════════════════════════════════
insert into users (username, role)
values ('admin', 'trainer')
on conflict (username) do nothing;

-- ════════════════════════════════════════════════════════════════
-- 15. FK CASCADE 보정
--     "create table if not exists"는 이미 존재하는 테이블에는 영향을
--     주지 않기 때문에, 이 파일에 on delete cascade를 나중에 추가해도
--     예전에 이미 만들어진 운영 DB 테이블에는 반영되지 않았음.
--     그 결과 회원을 삭제하려 하면 sessions 등에서 참조 중이라는
--     FK 에러가 났음 (2026-10 발견). 아래에서 모든 관련 제약을
--     명시적으로 cascade로 다시 걸어줌 — 여러 번 실행해도 안전함.
-- ════════════════════════════════════════════════════════════════
alter table users drop constraint if exists users_member_id_fkey;
alter table users add constraint users_member_id_fkey
  foreign key (member_id) references members(id) on delete cascade;

alter table sessions drop constraint if exists sessions_member_id_fkey;
alter table sessions add constraint sessions_member_id_fkey
  foreign key (member_id) references members(id) on delete cascade;

alter table exercise_records drop constraint if exists exercise_records_session_id_fkey;
alter table exercise_records add constraint exercise_records_session_id_fkey
  foreign key (session_id) references sessions(id) on delete cascade;

alter table homework drop constraint if exists homework_member_id_fkey;
alter table homework add constraint homework_member_id_fkey
  foreign key (member_id) references members(id) on delete cascade;

alter table personal_logs drop constraint if exists personal_logs_member_id_fkey;
alter table personal_logs add constraint personal_logs_member_id_fkey
  foreign key (member_id) references members(id) on delete cascade;

alter table session_quality drop constraint if exists session_quality_session_id_fkey;
alter table session_quality add constraint session_quality_session_id_fkey
  foreign key (session_id) references sessions(id) on delete cascade;

alter table body_measurements drop constraint if exists body_measurements_member_id_fkey;
alter table body_measurements add constraint body_measurements_member_id_fkey
  foreign key (member_id) references members(id) on delete cascade;

alter table registration_events drop constraint if exists registration_events_member_id_fkey;
alter table registration_events add constraint registration_events_member_id_fkey
  foreign key (member_id) references members(id) on delete cascade;

alter table member_adjustment_logs drop constraint if exists member_adjustment_logs_member_id_fkey;
alter table member_adjustment_logs add constraint member_adjustment_logs_member_id_fkey
  foreign key (member_id) references members(id) on delete cascade;

alter table member_status_images drop constraint if exists member_status_images_member_id_fkey;
alter table member_status_images add constraint member_status_images_member_id_fkey
  foreign key (member_id) references members(id) on delete cascade;

alter table notification_logs drop constraint if exists notification_logs_member_id_fkey;
alter table notification_logs add constraint notification_logs_member_id_fkey
  foreign key (member_id) references members(id) on delete cascade;

-- ─── 16. 검증 ──────────────────────────────────────────────────
select table_name
from information_schema.tables
where table_schema = 'public'
  and table_name in (
    'members','users','sessions','exercise_records','homework',
    'personal_logs','benchmark_data','session_quality','body_measurements',
    'registration_events','member_adjustment_logs','member_status_images',
    'notification_logs'
  )
order by table_name;
-- ✅ 위 12개 테이블이 전부 나오면 정상입니다.
