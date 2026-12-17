-- 글이 어느 슬랙 채널에서 왔는지. 기존 글과 자동 동기화로 들어오는 글은 DEFAULT(정보공유 채널)로 채워지고,
-- 공지 채널에서 1회성으로 복사한 "교수님 조언" 글만 다른 값을 가진다.
-- ⚠️ 백엔드가 ddl-auto=validate라 이 코드를 배포하기 전에 먼저 실행해야 한다
ALTER TABLE posts
  ADD COLUMN IF NOT EXISTS source_channel_id varchar(20) NOT NULL DEFAULT 'C0BHGGH7PT3';

-- 복사한 글의 첨부파일 보관함 (비공개 - 백엔드를 거쳐 로그인한 사용자에게만 제공)
INSERT INTO storage.buckets (id, name, public)
VALUES ('advice-files', 'advice-files', false)
ON CONFLICT DO NOTHING;

-- 조언 글 첨부파일 원본. DB에 두면 Render에 스토리지 키를 추가하지 않아도 됨 (전체 약 20MB)
CREATE TABLE IF NOT EXISTS advice_files (
  id       varchar(64) PRIMARY KEY,
  post_id  bigint NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  name     text NOT NULL,
  mimetype text NOT NULL,
  data     bytea NOT NULL
);
-- 정책 없이 RLS만 켜서 anon 키로는 읽을 수 없게 함 (백엔드는 DB 직접 연결)
ALTER TABLE advice_files ENABLE ROW LEVEL SECURITY;
