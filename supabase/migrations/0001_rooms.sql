create table rooms (
  id text primary key,
  data jsonb not null,
  version integer not null default 0,
  created_at timestamptz not null
);

alter table rooms enable row level security;
-- 정책을 만들지 않는다: 서비스 롤 키로만 접근하고 anon은 아무것도 읽지 못한다.
