-- 만족도 조사 응답 - 사이트가 먼저 묻는 팝업(별점 + 선택지 + 자유 의견)의 결과. 유저당 1회만 (UNIQUE user_id)
-- ⚠️ 백엔드가 ddl-auto=validate라 이 테이블이 없으면 서버가 뜨지 않는다 → 백엔드 배포(main 머지) 전에 Supabase SQL 편집기에서 먼저 실행

CREATE TABLE IF NOT EXISTS satisfaction_surveys (
    id BIGSERIAL PRIMARY KEY,
    user_id varchar(50) NOT NULL UNIQUE REFERENCES users(slack_id),
    rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
    reasons text[] NOT NULL DEFAULT '{}',           -- 선택지 key 목록 (4~5점: 도움 된 기능 / 1~3점: 아쉬운 점). 라벨은 frontend/src/config/surveyReasons.js
    comment text,                                   -- 선택: 더 하고 싶은 말
    created_at timestamp NOT NULL DEFAULT now()
);

-- 관리자 화면 최신순 목록용
CREATE INDEX IF NOT EXISTS idx_satisfaction_surveys_created_at ON satisfaction_surveys (created_at DESC);

-- 다른 테이블과 같이 RLS 켜기 - Supabase 공개 키(anon)로 직접 읽고 쓰지 못하게.
-- 백엔드는 postgres 계정으로 붙어 RLS를 우회하므로 기능에는 영향 없음
ALTER TABLE public.satisfaction_surveys ENABLE ROW LEVEL SECURITY;
