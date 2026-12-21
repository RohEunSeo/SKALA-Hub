# SKALA Hub

## 서비스
SKALA 부트캠프 교육생(340명, 5개월) 슬랙 정보공유 채널 아카이빙 플랫폼.
1인 바이브코딩 → 코드 단순하게, 핵심 한국어 주석, 환경변수 하드코딩 금지.

## 개발 목표 및 역량 방향

이 프로젝트는 단순 구현을 넘어 **LLM/AI 엔지니어 취업 역량 확보**를 목표로 합니다.

### 우선 적용할 역량
1. **RAG 파이프라인** - pgvector 기반 벡터 검색, 청크 전략, 유사도 임계값 튜닝
2. **프롬프트 엔지니어링** - few-shot, CoT, system prompt 구조화
3. **AI Agent 설계** - 다단계 추론, 도구 사용, MCP 연동
4. **LLMOps** - 응답 품질 평가, 비용 모니터링, 프롬프트 버전 관리
5. **FastAPI 백엔드** - 비동기 처리, 스트리밍 응답

### 개발해야 할 역량 (채용공고 기준 우선순위):
- LLM API 활용 (★★★★★) 필수
- RAG 파이프라인 (★★★★★) 필수
- 프롬프트 엔지니어링 (★★★★★) 필수
- AI Agent / Agentic AI (★★★★☆) 필수
- LangChain / LlamaIndex (★★★★☆) 강우대
- Docker / 컨테이너 (★★★★☆) 필수
- 클라우드 AWS/GCP (★★★★☆) 필수
- FastAPI 백엔드 (★★★☆☆) 중요
- 벡터 DB pgvector/Weaviate (★★★☆☆) 강우대
- MLOps / LLMOps (★★★☆☆) 우대
- Fine-tuning (★★★☆☆) 우대
- MCP / A2A 프로토콜 (★★☆☆☆) 신규 트렌드
- 멀티모달 (★★☆☆☆) — CV 강점과 연결 가능한 차별화 포인트

### 코드 작성 원칙
- 기능 구현 시 위 역량 중 하나 이상을 의도적으로 포함시킬 것
- RAG, Agent 등 LLM 관련 로직은 별도 모듈로 분리하여 포트폴리오화 가능하게 구성

## 기술 스택
- 프론트: Vue.js 3 (Vite + Pinia + Vue Router 4) → Vercel 배포
- 백엔드: Spring Boot 4 (Java 21) → Render 배포
- DB: Supabase (PostgreSQL)
- AI 분류: Claude Haiku API

## 환경변수 (.env)

SLACK_CLIENT_ID=
SLACK_CLIENT_SECRET=
SLACK_USER_TOKEN=
SLACK_BOT_TOKEN=
SLACK_CHANNEL_ID=C0BHGGH7PT3
SLACK_GWANGJU_CHANNEL_ID=
SLACK_SIGNING_SECRET=
SLACK_ADMIN_DM_USER_ID=
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
SUPABASE_DB_PASSWORD=
CLAUDE_API_KEY=
JWT_SECRET=
JWT_EXPIRATION=86400000
FRONTEND_URL=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=


## DB 구조 (Supabase, 마이그레이션 SQL은 backend/*.sql)

users → 교육생 계정 (slack_id PK, name, cohort, campus, class_num, role, profile_img, google_id/google_email - 구글 계정 연동, 교육 종료 후 슬랙 로그인 불가 대비)
posts → 슬랙 게시글 (slack_ts UK, user_name, is_instructor, content, category, tags[], reaction_count, reply_count, is_deleted, is_pinned, is_excluded_from_ranking)
replies → 스레드 댓글 (post_id FK → posts)
bookmarks → 저장하기 (user_id FK → users, post_id FK → posts, UNIQUE 조합)
link_previews → 링크 모음 카드용 메타데이터 (제목/출처/이모지/admin_creators 등 관리자 수동 보정값)
announcements / announcement_reads → 관리자 전체 공지 + 유저별 읽음 추적
notifications → 개인 알림 (BOOKMARK_RECEIVED, WEEKLY_TOP3 - 백엔드 자동 발생만 존재, 관리자 수동 작성 없음)
satisfaction_surveys → 만족도 조사 응답 (user_id UNIQUE = 유저당 1회, rating 1~5, reasons text[] 선택지 key, comment 선택). 선택지 문구는 frontend/src/config/surveyReasons.js(key 추가 시 백엔드 ALLOWED_REASONS도). 관리자 화면엔 이름 없이 반 정보만


## 카테고리 (frontend/src/constants/categories.js가 원본)

상위 6개: 개발 툴·환경 / 학습 자료 / 자격증·취업 / 교육생 서비스 / 교수님 게시글 / 기타
- 학습 자료 하위태그: 영상 / 블로그·글 / 깃허브·코드
- 교육생 서비스 하위태그: 캠퍼스 생활 편의 / SKCT·SQLD / 학습 및 스터디매칭 / 개발 생산성 및 툴 / 기타 (+ 관리자 전용 태그: 사이트 / 앱·툴 / Extension)
- 기타 하위태그: 인사이트·경험 공유 / 오류 해결 / 분실물 / 맛집 / 그 외
교수님 판단: user_name에 "교수" 또는 "전임" 포함 시 자동 분류
카테고리/태그를 추가하거나 이름을 바꿀 땐 categories.js 한 곳만 고치면 됨 (Sidebar/CategoryFilter/Home 공용).


## Slack API

Channel ID: C0BHGGH7PT3 (판교, private 채널 → groups:history 권한 필요), 광주 캠퍼스는 SLACK_GWANGJU_CHANNEL_ID로 별도 채널 연동
conversations.history → 전체 게시글 수집 (페이지네이션)
conversations.replies → 스레드 댓글 수집
users.info → 유저 이름 조회 (캐싱 필수)
chat.postMessage / chat.update / chat.delete → 관리자가 동기화 안내용 봇 댓글을 스레드에 남김 (SlackBotReplyService)
이미지 url_private → 백엔드 프록시로 제공
슬랙 딥링크 → https://theskala.slack.com/archives/C0BHGGH7PT3/p{ts}


## 게시글 표시 방식 (슬랙 원본 그대로)

본문 텍스트: 슬랙 원문 그대로 표시
본문 이모지: 슬랙 텍스트 내 이모지(:white_check_mark: 등) → 실제 이모지로 변환
반응 이모지: 개별 구분 없이 총 반응 수 합산만 표시
링크: 하늘색(#1264A3) 하이라이트 텍스트 + 클릭 가능
링크 미리보기: attachments 데이터로 카드 렌더링 (제목/설명/썸네일)
인라인 코드: 연한 빨간 배경(#F7E0D9) + 빨간 텍스트(#E01E5A) + 모노스페이스
코드 블록: 연한 회색 배경(#F8F8F8) + 테두리 + 모노스페이스 (슬랙 스타일 그대로)
이미지: 백엔드가 Storage에서 내려줘서 미리보기 표시 (gif 포함, 움직임 유지). 옮겨 둔 기록이 없으면 예전처럼 슬랙 프록시
파일 첨부: 파일명 + 파일 형식 아이콘 표시. 정보 공유 글의 첨부는 Supabase Storage(post-files)에 옮겨 둬서 사이트에서 바로 내려받을 수 있음(슬랙 비활성화 후에도 열림).
  옮기지 못한 파일(50MB 초과 등)만 "* 이 파일은 용량 등의 이유로 사이트에서 내려받을 수 없습니다." 문구 표시
댓글: 댓글 수 표시 + 클릭하면 펼치기
슬랙에서 보기: 새 탭으로 해당 메시지 위치로 바로 이동


## 동기화 전략

게시글 저장/분류/봇 댓글은 전부 스케줄러/수동 방식 (SlackSyncService)
- 스케줄러: 5분마다 증분 동기화(SLACK_SYNC_INTERVAL_MS), 매일 새벽 4시 전체 재수집
- SLACK_SYNC_ENABLED=false로 자동 스케줄러만 끌 수 있음 (기본값 true) - 교육 종료 후 채널에 새 글이 더 이상
  안 올라올 때 사용 예정. /admin의 수동 동기화 버튼들은 이 값과 무관하게 항상 동작함
- 관리자 수동: /admin에서 가벼운 동기화 / 전체 재수집 / 링크 미리보기 재수집 버튼 3종 직접 실행 가능
- Slack Events API(실시간 webhook)는 관리자 개인 DM 알림 전용으로만 사용 (SlackEventsController, POST /api/slack/events) -
  새 글이 올라오는 즉시 SLACK_ADMIN_DM_USER_ID로 "새 글 감지" DM 발송, 이후 스케줄러가 실제로 동기화/분류를 마치면
  성공/실패·전체 누적 순번·분류 카테고리를 담은 DM을 한 번 더 발송(SlackDmNotificationService). 게시글 저장 자체는
  이 웹훅에서 하지 않고 여전히 스케줄러 경로로만 이루어짐


## 배포 (3곳 모두 main 머지 시 자동)

| 대상 | 무엇 | 언제 올라가나 |
|---|---|---|
| Vercel | frontend/ | **main 머지 시 자동** |
| Render | backend/ (Spring) | **main 머지 시 자동** |
| **Cloud Run** | **ai/ (RAG 서버)** | **main 머지 시 자동** — GitHub Actions(`.github/workflows/deploy-ai.yml`), `ai/**`·`deploy/**` 변경 시 트리거 |

2026-10-12부터 Cloud Run도 자동 배포된다. 그전엔 GitHub을 안 보고 수동(`./deploy/deploy-ai.sh`)
배포뿐이라, save_proposal(저장 제안)을 추가하고 머지까지 했는데 AI 서버만 어제 코드로 남아
"폴더에 저장할까요?"가 운영에서 안 뜬 적이 있다 — 그 사건이 계기가 돼 자동화했다.
**단, `dev-v5` 같은 다른 브랜치에 push해서는 안 돌고 `main`에 머지될 때만 돈다.**
로컬 수동 배포(`./deploy/deploy-ai.sh`)는 그대로 남아있어 급할 때 쓸 수 있다.

- 프론트 환경변수 `VITE_AI_API_BASE_URL` 이 비면 챗봇 UI가 통째로 숨는다 (베타 on/off 스위치).
  Vite는 빌드 시점에 값을 박으므로 Vercel에서 바꾸면 **재배포**해야 반영된다.
- `backend/*.sql` 마이그레이션은 Supabase SQL 편집기에서 **직접** 돌린다. 자동 적용 안 됨.
- 첨부 다운로드(PostFileController)는 Render 환경변수 `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`가 있어야 동작한다. 없거나 틀려서 보관함이 안 열리면(서버가 시작 때와 10분마다 확인) 옮겨 둔 파일도 예전 슬랙 프록시 방식으로 보인다. 상태는 `/api/health`의 `storage` 필드(ok | not-configured | failed:http-숫자)로 볼 수 있다.
- AI 서버 환경변수는 `deploy/make-env.sh` 가 루트 .env에서 필요한 키만 추려 올린다
  (슬랙 토큰·service_role 키는 일부러 제외).

## 컬러 시스템

메인: #4A3F8F
서브: #6C5CE7
배경: #FAFAFA
카드: #FFFFFF
텍스트: #1A1A2E
보조텍스트: #636E72
링크: #1264A3 (슬랙 링크 색상)
인라인코드: #F7E0D9 배경 / #E01E5A 텍스트
코드블록: #F8F8F8 배경


## 디자인
`design/`은 gitignore 처리되어 로컬 전용이며 실제 UI보다 뒤처져 있음(참고용 아님).
새 화면/컴포넌트를 만들 땐 기존 Vue 컴포넌트(특히 AppLayout, Sidebar, PostCard)의 스타일·클래스 패턴을 그대로 따라가는 게 기준.
맥 Finder 폴더 카드(홈 카테고리 / 커리큘럼)는 components/FolderCard.vue 한 곳에서 관리 (호버 시 문서가 올라오는 효과 포함, 색은 utils/folderColors.js).


## 프로젝트 구조

skala-hub/
├── frontend/src/
│ ├── views/       # HomeView, FeedView, PostDetailView, MyPageView, AdminView
│ ├── components/  # PostCard, Sidebar, LinkGalleryCard, SortFilter, NotificationBell 등
│ ├── stores/       # auth, posts, bookmarks, home, mypage, notifications, toast, ui
│ ├── router/
│ └── api/
├── backend/src/main/java/com/skalahub/
│ ├── controller/   # Admin, AdminAnnouncement, Announcement, Auth, Bookmark, Home, Link, MyPage, Notification, Post, Health, FileProxy
│ ├── service/
│ ├── repository/
│ ├── entity/       # User, Post, Reply, Bookmark, LinkPreview, Announcement, AnnouncementRead, Notification, SyncFailure
│ └── config/       # Security, CORS 설정
├── backend/*.sql    # 수동 적용 마이그레이션 스크립트
├── design/          # gitignore (로컬 전용 목업, 최신 아님)
├── CLAUDE.md
├── .env            # 환경변수 (gitignore)
└── .gitignore


## 관리자 기능 (role=admin만 접근, /admin)

동기화: 가벼운 동기화 / 전체 재수집 / 링크 미리보기 재수집 + 동기화 실패 목록 확인
슬랙 봇 댓글 관리: 성공/실패/대기 필터, 댓글 수정·삭제, 보류분 수동 전송
미분류 게시글 목록 + 일괄 분류
게시글 카테고리/태그/핀 고정 수동 수정 (개별 저장 + 여러 건 일괄 저장)
순위보드 제외/복원 (홈 화면 순위보드에서 처리, 게시글 자체는 삭제 안 됨 - is_excluded_from_ranking)
링크 모음 카드 수정(제목/출처/만든사람/유형태그/이모지) + 숨김/복원
공지 관리: 등록/수정/삭제, 프리셋, 카테고리·태그 딥링크
관리자 전용 화면 요소는 authStore.effectiveIsAdmin 하나로 통제 (관리자가 상단 토글로 일반 모드 미리보기 가능)


## 설계 판단 기준

기본값은 **"나중에 바꿀 수 있게"**다. 지금 가장 단순한 것보다 **교체 가능한 것**을 택한다.
외부 의존(LLM 모델, 벡터 저장소, 임베딩, 외부 API)은 환경변수로 빼고 **교체 지점을 한 함수에 모은다.**
→ 호출부에 공급자 이름(ChatAnthropic, FAISS 등)이 박히면 안 됨
선택지를 제시할 땐 "지금 단순한가"만이 아니라 **"6개월 뒤 운영은 어떻게 되나"**를 같이 쓴다.
쓰지 않을 **기능**은 미리 만들지 않는다 (교체 가능성 ≠ 기능 선반영)
설계 결정은 **왜 그렇게 했는지**를 아래 `## 최근 의사결정 로그`에 남긴다.


## 주의사항

.env → .gitignore 필수 (토큰 노출 절대 금지)
이 저장소는 **public** → rag-pipeline/, 교재 PDF, 교육생 실명 데이터 절대 커밋 금지
Slack 토큰 → 백엔드에서만 사용, 프론트 노출 금지
Supabase 동시접속 60개 제한 → DB 쿼리 최적화
Render 무료 플랜 콜드스타트 → 10분마다 핑 전송
Slack Rate Limit 분당 50회 → DB 캐싱으로 해결
웹 브라우저 테스트는 제외할 것, 테스트해야할 목록만 알려주면 내가 직접 테스트


## 최근 의사결정 로그
<!-- 왜 이 구조를 선택했는지, 나중에 "왜 이렇게 했지?" 할 것들 -->
- 예시
- 2026-08-25: Slack Events를 실시간 저장이 아닌 DM 알림 전용으로만 쓴 이유
  → 웹훅 응답 3초 제한 때문에 저장 로직 넣으면 타임아웃 위험
- 2026-08-20: Render 무료 플랜 유지 결정
  → 트래픽이 낮은 시간대 콜드스타트 감수, 10분 핑으로 해결
- 2026-09-16: 구글 계정 연동을 slack_id PK 교체 없이 매핑 컬럼(google_id/google_email) 추가로 구현한 이유
  → bookmarks/notifications/announcement_reads가 slack_id를 진짜 FK로 참조하고 JWT subject·모든 컨트롤러가
  slackId 기반이라 PK 자체를 바꾸면 범위가 너무 커짐. 구글 로그인 성공 시에도 결과적으로 동일한 slackId JWT를
  발급해 다른 테이블/컨트롤러는 전혀 손대지 않음
- 2026-09-16: 구글 연동/로그인을 전체 페이지 리다이렉트가 아닌 팝업(Google Identity Services 코드플로우)으로 구현
  → 팝업은 인가 코드를 프론트 JS로 직접 돌려주므로, 리다이렉트 왕복 중 Authorization 헤더가 사라지는 문제와
  이를 해결하기 위한 state JWT 티켓/CSRF 쿠키 장치가 통째로 불필요해짐 (평범한 인증된 fetch 요청으로 처리)
- 2026-12-16: 구글 계정 연동을 5반 베타에서 전체 공개로 전환 + 진입 팝업·관리자 공지로 독려
  → 슬랙 계정이 2027-01-03에 비활성화되면 처음 로그인부터 막혀 연동 자체가 불가능해짐. 진입 팝업은 D-day 칩 +
  "오늘 하루 보지 않음"(매일 다시 노출)이고, 상태별로 문구를 바꿈: 로그인 전 → "Slack으로 로그인하고 연동하기"(로그인 후
  마이페이지 연동 박스로 복귀, utils/afterLogin.js) / 미연동 → 연동 방법 / 연동 완료 → 수료 후 접속 방법.
  로그인 전에도 띄우는 이유: 한 번도 로그인 안 한 교육생이 가장 급함. 상단 D-day 띠도 만들었다가 우상단 고정 버튼과
  겹쳐서 뺌(사용자 판단). 같은 방문에 팝업 두 개가 연달아 뜨면 둘 다 안 읽으므로 진입 팝업이 뜬 방문엔 공지 팝업을
  건너뜀(ui.sitePopupShown). Google 로그인은 숨기지 않고 "눈에 덜 띄게" 둠(composables/useGoogleLogin.js):
  기본은 작은 텍스트 링크, 이 브라우저에서 연동이 확인됐거나 비활성화 이후면 큰 버튼. 사용자는 "연동 안 한 사람에겐
  숨기자"를 제안했지만, 로그인 전엔 누가 연동했는지 몰라 브라우저 기록에 기대야 하고 그러면 다른 기기·시크릿 창에서
  연동해 둔 사람이 버튼을 못 찾음. 미연동 계정은 서버가 거절하고, 안내창에서 "Slack으로 로그인하고 연동하기"로 유도
- 2026-12-18: 만족도 조사를 사이트가 먼저 묻는 팝업 + 자체 DB(satisfaction_surveys)로 추가 (SatisfactionPopup.vue)
  → 기존엔 💬 문의하기 안 Tally 폼 별점뿐이라, 사용자가 직접 열지 않으면 만족도를 모을 수 없었음. 구글 폼 링크 대신
  자체 저장을 택한 이유: 사이트 밖으로 나가면 응답률이 떨어지고 중복 응답을 못 막으며, 관리자 화면에서 평균·분포를
  바로 보기 위해. 처음엔 "서로 다른 날 3번째 방문부터, 3일 뒤·최대 3번, 그만 보기"로
  덜 묻게 만들었으나, 사용자가 "응답자를 최대한 모으고 싶다"며 **제출할 때까지 매 방문마다** 다시 묻기로 바꿈(그만 보기 삭제).
  닫을 수 없게 막지는 않음(억지 응답은 별점이 오염됨) - 닫으면 이번 방문만 닫히고 다음 방문에 다시 뜸. 들어와서 4초 뒤,
  한 방문에 팝업 하나(진입 > 공지 > 만족도, ui.popupShownThisVisit), 제출 시 끝. 질문은 별점 + 선택지 칩(여러 개, 4~5점 "도움이 된 것" / 1~3점 "아쉬운 점") + 자유 의견 한 칸(선택).
  처음엔 자유 의견만 뒀다가 칩을 추가: 빈 칸은 대부분 건너뛰고, 칩은 관리자 화면에서 기능별로 셀 수 있음.
  관리자 화면엔 이름 대신 반 정보만 보여 솔직한 의견을 유도

- 2026-12-18: 수료일 하루만 뜨는 축하 화면 추가 (CelebrationOverlay.vue, 날짜·문구는 config/celebration.js)
  → 들어올 때마다(새로고침 포함) 뜨고 "오늘 하루 보지 않음"을 눌러야 그날 끝, 색종이·박수 이모지(라이브러리 없이 CSS 애니메이션). 떠 있는 동안
  진입 팝업은 닫힐 때까지 기다렸다 뜨고(ui.celebrationOpen), 공지·만족도 팝업은 그 방문엔 비켜줌.
  만족도 조사 문구에서 "서비스 개선" 표현은 뺌 - 수료 후엔 기능 추가 계획이 거의 없어서 소감을 묻는 쪽으로

- 2026-12-18: "한 방문에 팝업 하나"를 완화 - 진입 팝업이 뜨는 방문엔 만족도 조사(미응답자) → 진입 팝업 순서로 둘 다 띄움
  → 진입 팝업이 매일 떠서 만족도 조사가 거의 안 떴음. 구글 연동을 마친 사람(로그아웃 상태면 이 브라우저에서 연동이 확인된 적 있는 경우)에겐
  진입 팝업을 띄우지 않음. 만족도는 계속 로그인한 사람에게만

- 2026-12-21: 수료 축하 화면을 "매 방문"에서 "브라우저당 한 번(1/3까지) + 홈 칩으로 다시 보기"로 변경, 4층 공지를 전체 공개로 전환
  → 매 방문 노출은 만족도·구글 팝업까지 겹쳐 번거롭고, 이미 못 본 사람이 많았음. 4층 공지는 비공개로 둘 내용이 없다고 판단(AdviceAccess·categories.js의
  FOURTH_FLOOR_PUBLIC 스위치로 되돌릴 수 있음). 챗봇은 4층 공지를 아직 색인하지 않음
- 2026-12-21: 구글 연동/로그인이 안 될 때 원인별 안내 카드 추가(utils/googleAuth.js, Toast의 type:'error')
  → 팝업 차단·구글 스크립트 차단(광고 차단 확장 등) 시 아무 반응이 없어 "버튼이 안 눌린다"로 보였음(교육생 제보). 크롬은 클릭으로 연 팝업은 차단하지 않아 재현은
  개발자 도구 Request conditions로 accounts.google.com/gsi/client 를 막아서 함. 로컬 슬랙 로그인 터널(loca.lt)이 장애일 땐 dev.sh가 자동 재연결하고, 장기 장애면
  cloudflared 임시 터널 + 슬랙 앱 Redirect URL 추가로 우회

- 2026-12-21: 구글 연동/로그인에 "이동했다가 돌아오기" 대체 경로 추가 (GoogleCallbackView.vue, utils/googleAuth.js의 startGoogleRedirect)
  → 팝업·구글 스크립트가 막힌 환경(원인을 사용자가 알 수 없음)에서도 연동·수료 후 구글 로그인이 되게 하려고. 기본은 기존 팝업 그대로, 팝업이 안 열리면(차단·스크립트 없음·광고 차단 확장) 안내 없이 자동으로 구글 화면으로 이동(fallbackToGoogleRedirect).
  백엔드는 redirect_uri를 {FRONTEND_URL}/auth/google/callback 한 값만 허용(GoogleAuthService), 구글 콘솔 "승인된 리디렉션 URI"에 로컬·배포 주소 등록 필요.
  광고 차단 목록(EasyList·EasyPrivacy·AdGuard 등)을 직접 뒤져 보니 gsi/client를 일반 사이트에서 막는 규칙은 없어서(AdGuard는 특정 35개 사이트 한정),
  "광고 차단 끄기" 안내는 뺌. 이메일 수동 입력은 안 함 - 로그인도 구글 인증이 필요해 연동만 수동으로 해도 로그인 단계에서 똑같이 막힘

- 2026-12-22: 정보 공유 글의 슬랙 첨부(이미지·파일 200개, 241MB)를 Supabase Storage(post-files, 비공개)로 이전 (post_files 표, PostFileController, 1회성 스크립트는 저장소 밖 files-backup/)
  → 지금까지 사진·파일이 슬랙에 그때그때 접속(관리자 토큰 프록시)해서 보였는데, 2027-01-03에 슬랙 계정이 비활성화되면 토큰이 죽어 한꺼번에 깨질 수 있음. DB(bytea)에 넣으면
  339MB로 무료 한도(500MB)에 가까워져 Storage를 택함. posts.files(슬랙 원본 JSON)는 동기화 때 다시 써져서 거기에 우리 ID를 적지 않고 슬랙 파일 ID로 post_files를 찾음(PostFileIndex).
  50MB 넘는 챗봇 시연 영상 1개는 제외(사용자 결정). 교수님 조언 글 첨부는 기존대로 advice_files

- 2026-12-22: 정보 공유에 "📎 파일 모음" 탭 추가 (FileBoard.vue, FileListController GET /api/files)
  → 슬랙이 닫히면 첨부를 찾을 방법이 "그 글을 찾아 여는 것"뿐이라 문서만 한곳에 모음. 이미지(170개)는 한 화면에 잔뜩 불러오면 Supabase 전송량(무료 월 5GB, 12/22 기준 57% 사용)을
  한꺼번에 쓰므로 뺌. 25MB 넘는 파일(설치 파일 28MB)도 한 번 받을 때 전송량을 크게 써서 목록에서 뺌(글에서는 여전히 받을 수 있음).
  전송량의 큰 원인은 사진이 아니라 링크 모음 탭이 링크 있는 글 150~200개를 매번 통째로 읽는 것(DB 통계 확인) - 방문자가 몰릴 때만 문제라 보류, 1/3 이후 SLACK_SYNC_ENABLED=false로 바닥 사용량도 줄일 예정

## 미완성/보류 기능
- 광주 캠퍼스 채널 연동 (SLACK_GWANGJU_CHANNEL_ID 설정 필요)
- 알림 관리자 수동 작성 기능 (현재 백엔드 자동만 존재)
- 모바일 반응형 개선