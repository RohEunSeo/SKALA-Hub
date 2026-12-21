-- 정보 공유 글의 슬랙 첨부(이미지·파일)를 슬랙 계정 비활성화(2027-01-03) 뒤에도 보여 주려고 Supabase Storage에 옮겨 둔 기록.
-- 파일 본문은 Storage 버킷 post-files(비공개)에 있고, 이 표는 어느 글의 어느 슬랙 파일인지와 보관 경로만 가진다.
-- slack_file_id로 찾으므로 SlackSyncService가 posts.files를 다시 써도 연결이 유지된다.
create table if not exists post_files (
    id            bigserial primary key,
    post_id       bigint      not null references posts(id) on delete cascade,
    slack_file_id varchar(40) not null unique,
    name          text        not null,
    mimetype      text        not null,
    size_bytes    bigint      not null,
    storage_path  text        not null unique,
    created_at    timestamptz not null default now()
);
create index if not exists idx_post_files_post_id on post_files(post_id);
-- 서버(service_role)만 읽고 쓴다 - 브라우저가 anon 키로 직접 접근하지 못하게 RLS를 켠다
alter table post_files enable row level security;
