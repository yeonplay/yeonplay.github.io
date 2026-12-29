-- =====================================================================
-- OBS 오버레이용 "지금 재생 중" 설정
-- 사용법: Supabase → SQL Editor → New query → 전체 붙여넣기 → Run
-- 여러 번 실행해도 괜찮아요.
-- =====================================================================

-- 지금 재생 중인 곡 (한 줄만 씀: id = 1)
create table if not exists public.now_playing (
  id             integer primary key default 1 check (id = 1),
  playlist_id    uuid references public.playlists (id) on delete set null,
  playlist_title text,
  track_name     text,                       -- 사이트에 보이는 곡 이름 그대로
  video_id       text,
  is_playing     boolean not null default false,
  updated_at     timestamptz not null default now()
);
insert into public.now_playing (id) values (1) on conflict (id) do nothing;

alter table public.now_playing enable row level security;

-- 누구나 읽기 (OBS 오버레이는 로그인 없이 읽어요)
drop policy if exists "now_playing: public read" on public.now_playing;
create policy "now_playing: public read" on public.now_playing
  for select to anon, authenticated
  using (true);

-- 관리자만 쓰기
drop policy if exists "now_playing: admin insert" on public.now_playing;
create policy "now_playing: admin insert" on public.now_playing
  for insert to authenticated
  with check (public.is_admin());

drop policy if exists "now_playing: admin update" on public.now_playing;
create policy "now_playing: admin update" on public.now_playing
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Data API 권한 (2026-05-30 이후 프로젝트는 꼭 필요)
grant select on table public.now_playing to anon, authenticated;
grant insert, update on table public.now_playing to authenticated;

-- 실시간 알림(Realtime)에 등록 → 오버레이가 새로고침 없이 바로 바뀜
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'now_playing'
  ) then
    alter publication supabase_realtime add table public.now_playing;
  end if;
end $$;

-- 확인용
select * from public.now_playing;

-- =====================================================================
-- OBS 오버레이 옵션 (관리 페이지에서 바꾸면 방송 화면에 바로 반영)
-- =====================================================================
create table if not exists public.overlay_settings (
  id         integer primary key default 1 check (id = 1),
  settings   jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
insert into public.overlay_settings (id) values (1) on conflict (id) do nothing;

alter table public.overlay_settings enable row level security;

drop policy if exists "overlay_settings: public read" on public.overlay_settings;
create policy "overlay_settings: public read" on public.overlay_settings
  for select to anon, authenticated using (true);

drop policy if exists "overlay_settings: admin insert" on public.overlay_settings;
create policy "overlay_settings: admin insert" on public.overlay_settings
  for insert to authenticated with check (public.is_admin());

drop policy if exists "overlay_settings: admin update" on public.overlay_settings;
create policy "overlay_settings: admin update" on public.overlay_settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

grant select on table public.overlay_settings to anon, authenticated;
grant insert, update on table public.overlay_settings to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'overlay_settings'
  ) then
    alter publication supabase_realtime add table public.overlay_settings;
  end if;
end $$;

select * from public.overlay_settings;

-- ------------------------------------------------------------
-- 재생 위치·곡 길이 (오버레이 재생 바·남은 시간용, 2026-12-23 추가)
-- 이미 위 내용을 실행한 경우 이 부분만 실행해도 돼요.
-- ------------------------------------------------------------
alter table public.now_playing add column if not exists position real;   -- 보낸 순간의 재생 위치(초)
alter table public.now_playing add column if not exists duration real;   -- 곡 길이(초)
