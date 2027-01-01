# PT Coach Pro

신지용 트레이너 전용 PT 회원 관리 앱. Claude Code는 이 파일을 세션 시작 시
자동으로 읽습니다 — 매번 프로젝트 설명을 다시 할 필요 없습니다.

## 스택

Next.js 16 (App Router) + TypeScript + Tailwind CSS v4 + Supabase + Recharts.
패키지 매니저는 **npm**입니다 (`package-lock.json` 기준).
`.claude/settings.json`에 SessionStart 훅이 등록되어 있어 새 세션이 시작될 때
`npm install`이 자동으로 실행됩니다 — 수동으로 안 돌려도 됩니다.

## 디렉토리 구조

```
app/
├── layout.tsx               # 전체 레이아웃
├── page.tsx                 # 루트 → /login 리다이렉트
├── login/page.tsx           # 로그인 페이지
├── member/page.tsx          # 회원 메인 (4탭: HOME/WORKOUT/GROWTH/MISSION)
└── trainer/
    ├── page.tsx             # 트레이너 메인 (회원 목록 + 캘린더)
    └── member/[id]/page.tsx # 트레이너 회원 관리 상세 (4탭: 회원정보/운동일지/미션·소견/인바디)

components/
├── member/                  # 회원 앱 4탭 + BottomNav, SmartCalendar 등
├── shared/                  # 차트/카드 등 회원·트레이너 공용 컴포넌트
├── trainer/                 # LiveRecordModal, RosterCard, Calendar
└── ui/                      # shadcn 스타일 기본 UI 프리미티브

lib/
├── supabase.ts               # Supabase 클라이언트 (anon key, 클라이언트 전용)
├── supabase-admin.ts         # service role 키 클라이언트 — 서버 전용, 절대 브라우저로 안 나감
├── auth.ts                   # Supabase Auth 기반 로그인/세션 관리
├── types.ts                  # 모든 TypeScript 인터페이스 + 비즈니스 로직
└── utils.ts

app/api/auth/
├── create-member/route.ts         # 트레이너가 회원 추가 시 Supabase Auth 계정도 함께 생성 (서버 전용)
└── reset-member-password/route.ts # 트레이너가 회원 비밀번호를 대신 재설정 (서버 전용, service role 필요)

app/api/
├── parse-inbody/route.ts          # 인바디 결과지 사진 → Claude Vision으로 7개 수치 추출 (서버 전용, ANTHROPIC_API_KEY 필요)
└── body-measurements/route.ts     # 회원 본인이 "사진으로 기록하기"로 저장할 때 쓰는 전용 경로
                                    # (body_measurements는 RLS상 회원 쓰기 금지라서 service role로 우회하되,
                                    #  토큰으로 본인 확인 후 서버에서 직접 조회한 member_id로만 저장)

supabase/
├── schema.sql                # ⭐ 최종 통합 스키마 — 이 파일만 실행하면 됨
├── rls-policies.sql          # RLS 정책 (트레이너 전체 접근 / 회원 본인 데이터만)
├── README.md                 # 실행 방법
└── legacy/                   # 예전 SUPABASE_FINAL/V2~V5/DUMMY SQL (기록용, 실행 X)
```

## 환경변수 (`.env.local`, git에는 안 올라감)

```env
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...    # 서버 전용! NEXT_PUBLIC_ 접두사 절대 붙이지 말 것
ANTHROPIC_API_KEY=...            # 서버 전용! 인바디 사진 자동 인식(/api/parse-inbody)에 필요
```

Vercel에 배포할 때도 동일한 값 4개를 Environment Variables에 등록해야 합니다
(service role 키는 Supabase 대시보드 → Settings → API Keys →
"Legacy anon, service_role API keys" 탭에서 확인 가능. ANTHROPIC_API_KEY는
https://console.anthropic.com/ 에서 발급).

`@anthropic-ai/sdk` 패키지를 새로 추가했습니다 — 로컬에서 한 번
`npm install`을 실행해야 `node_modules`에 설치됩니다 (이 샌드박스는 npm
레지스트리 접근이 막혀 있어 설치를 대신 실행할 수 없었음). Vercel은 배포 시
자동으로 설치하므로 별도 조치가 필요 없습니다.

## 데이터베이스 & 인증

10개 테이블: `users`, `members`, `sessions`, `exercise_records`, `homework`,
`personal_logs`, `benchmark_data`, `session_quality`, `body_measurements`,
`registration_events`(재등록 발생 로그 — 통계 탭 재등록률 집계용).
스키마 변경이 필요하면 `supabase/schema.sql`을 직접 수정하고, 실행 방법은
`supabase/README.md` 참고.

**인증은 Supabase Auth 기반**입니다 (2026-09 전환 완료). `username`은 실제
이메일이 아니라서 `{username}@ptcoachpro.internal` 형태의 가짜 이메일로
Supabase Auth 계정을 만듭니다. `users` 테이블의 `id`는 Supabase Auth의
`auth.users.id`와 동일한 값 — 즉 이 둘은 1:1로 연결되어 있습니다.
`users.password` 컬럼은 더 이상 쓰지 않음 (nullable로 남겨둠, 실제 비밀번호는
Supabase Auth가 관리).

- 로그인/세션: `lib/auth.ts` (`login`, `getCurrentUser`, `logout` 전부 비동기)
- 회원 추가 시 Auth 계정 생성: 클라이언트에서 직접 안 하고
  `app/api/auth/create-member` API route를 통해서만 처리 (service role
  키가 필요한 작업이라 서버에서만 실행)
- **RLS 활성화됨** (`supabase/rls-policies.sql`): 트레이너는 전체 테이블
  접근 가능, 회원은 본인 `member_id`에 연결된 데이터만 조회 가능. 새 테이블을
  추가하거나 회원이 접근해야 하는 새 데이터가 생기면 이 파일에 정책을
  추가해야 함 — 안 하면 기본적으로 전부 차단됩니다.
  - 예외: `body_measurements`는 RLS상 "트레이너가 입력, 회원은 조회만"으로
    막혀 있지만, 회원이 "사진으로 기록하기"로 인바디를 자가 기록할 수 있게
    `app/api/body-measurements/route.ts`가 service role로 우회합니다. RLS
    정책 자체를 바꾼 게 아니라, 토큰으로 본인 확인 + 서버가 직접 조회한
    `member_id`로만 쓰기를 제한하는 API route 레이어를 추가한 것입니다.
- **비밀번호 변경/재설정**: 회원·트레이너 둘 다 각자 화면 헤더의 ⚙️ 아이콘으로
  본인 비밀번호를 직접 바꿀 수 있음 (`lib/auth.ts`의 `changePassword`,
  `components/shared/ChangePasswordModal.tsx`). 회원이 비밀번호를 잊으면
  트레이너가 회원 상세 페이지("회원 정보" 탭)에서 대신 재설정 가능
  (`app/api/auth/reset-member-password`). 더 이상 Supabase 대시보드에
  직접 들어가서 비밀번호를 바꿔줄 필요 없음.

## 테스트 계정

| 역할 | 아이디 | 비밀번호 |
|------|--------|----------|
| 트레이너 | `admin` | (트레이너 본인만 아는 값으로 변경됨 — 이 문서엔 기록하지 않음) |

## 디자인 시스템

### 컬러 토큰
```css
--volt: #D3FF52          /* 핵심 액센트 (형광 연두) */
--pt-0 ~ --pt-7          /* 배경 깊이 (검정 → 짙은 회색) */
--ink-0 ~ --ink-4        /* 텍스트 (흰색 → 어두운 회색) */
--danger: #ff3b3b
--info: #4488ff
--warn: #ff8c00
```

### 폰트
- **Bebas Neue Italic** — 대형 타이틀 (`.font-italic-display`)
- **Barlow Condensed** — 레이블, 배지 (`.font-cond`)
- **JetBrains Mono** — 숫자, 코드 (인라인 style로 적용)

### 핵심 CSS 클래스
```css
.pt-card          /* 글래스모피즘 카드 */
.btn-volt         /* Volt Green 버튼 */
.btn-ghost        /* 테두리 버튼 */
.tap-haptic       /* 터치 피드백 */
.section-bar      /* Volt 세로 바 (섹션 헤더) */
.anim-tab-slide   /* 탭 전환 애니메이션 */
.progress-track   /* 진행률 바 트랙 */
.progress-fill    /* 진행률 바 채움 */
```

## 화면 구조

**회원 앱 (4탭)**: HOME(세션 현황/캘린더/다음 수업) · WORKOUT(NEXT WORKOUT +
개인 운동 기록 + 히스토리) · GROWTH(STRENGTH/BODY/ANALYSIS 서브탭) ·
MISSION(트레이너 소견 + 숙제).

**트레이너 메인** (`/trainer`): 탭 없이 단일 스크롤. 캘린더 + 오늘 예정 수업 +
전체 회원 목록.

**트레이너 회원 상세** (`/trainer/member/[id]`): 4탭 구조 — 회원 정보(기본
정보/세션 차감·수정/비밀번호 재설정) · 운동 일지(PT 수업 추가·출석 처리/숙제
관리/운동 기록 피드/STRENGTH DASHBOARD) · 미션·소견(트레이너 소견/미션 입력) ·
인바디(인바디 입력/ACSM 목표 갭).

## 주요 비즈니스 로직

- **1RM 계산 (Brzycki 공식)**: `lib/types.ts`의 `calcOneRM(weight, reps)`
- **성별 SBD 분기**: 남성 = 스쿼트/데드리프트/벤치프레스, 여성 = 스쿼트/데드리프트/숄더프레스
- **풀업 역산**: 보조 무게가 낮을수록 강함 (`100 - minWeight`)
- **출석 완료 처리**: `sessions.status = "completed"` + `members.used_sessions + 1`을 함께 처리
- **ACSM 체지방률 등급**: 성별·연령대별 Elite/Good/Fair/Poor 기준 (`components/shared/BodyMetrics.tsx`)
- **인바디 사진 자동 인식**: `components/shared/InBodyPhotoCapture.tsx`(회원 화면 `BodyMetrics.tsx` / 트레이너 화면
  `BodyTab` 공용) → `/api/parse-inbody`(Claude Vision)로 7개 수치 추출 → 확인 모달에서 수정 → 저장.
  회원 저장은 `/api/body-measurements`를 통해서만 (RLS 우회 + 본인 확인), 트레이너는 직접 insert.

## 로컬 실행

```bash
npm install
npm run dev
# http://localhost:3000
```

`npm run build`로 프로덕션 빌드 검증, `npm run lint`로 ESLint 검사 가능
(둘 다 이미 정상 동작 확인됨).

## 코드 규칙

1. CSS 변수(`--volt`, `--pt-*`, `--ink-*`) 유지 — 디자인 시스템 이탈 금지
2. Named export 사용 — `export function ComponentName()`
3. `.map()` 렌더링 시 `key` 필수
4. `any` 금지 — `lib/types.ts` 인터페이스 활용
5. 글래스모피즘 유지 — `backdropFilter: "blur(16px)"` + 반투명 배경

## Git 워크플로

작업 완료 후 자동으로 커밋 + push합니다. 커밋 메시지는 변경 내용을 한국어로
요약: `feat: ...` / `fix: ...` / `style: ...` / `refactor: ...` / `chore: ...`

## 자주 발생하는 이슈

| 증상 | 원인 | 해결 |
|------|------|------|
| "회원 정보를 불러올 수 없다" | Supabase 프로젝트 일시정지 or `.env.local` 누락 | 대시보드에서 Restore 클릭 또는 `.env.local` 재생성 |
| `Export X doesn't exist` | named export 누락 | `export function X()` 형태 확인 |
| NEXT WORKOUT 미표시 | 예정 세션이 과거 날짜 | `nextSession` nullable 처리 + 항상 렌더 |
| 상태 이미지 업로드 실패: "사진 저장 공간 설정이 아직 완료되지 않았어요" | `member-status-images` 스토리지 버킷 미생성(`supabase/schema.sql`의 `insert into storage.buckets` 미실행) | Supabase SQL Editor에서 `supabase/schema.sql` 재실행(버킷 생성) 후 `supabase/rls-policies.sql`까지 실행(트레이너 전용 정책 적용). 콘솔에 `[statusImageStorage]` 로그로 버킷없음/권한거부가 구분되어 남음 |
| 상태 이미지 업로드 실패: "접근 권한이 없어요"(버킷은 있는데도) | `member_status_images`/`member_adjustment_logs` 테이블이 원래 RLS disable로 설계됐는데, Supabase 대시보드의 "Enable RLS" 린터 경고를 보고 enable만 누르면 정책이 없어 전부 차단됨(`new row violates row-level security policy` 에러) | `supabase/schema.sql`+`supabase/rls-policies.sql`을 최신 버전으로 재실행(두 테이블에 "트레이너 전체 접근" 정책 추가됨). 브라우저 콘솔(F12 또는 우클릭→검사→Console)에서 실제 테이블명이 찍힌 원본 에러를 보면 바로 확인 가능 |

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
