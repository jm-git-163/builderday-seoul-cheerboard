-- 실시간 응원·질문판: 글(posts)과 공감(post_votes)
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  room text not null default 'seoul'
    check (char_length(room) between 1 and 32 and room ~ '^[a-z0-9-]+$'),
  kind text not null check (kind in ('cheer', 'question')),
  nickname text not null default '' check (char_length(nickname) <= 20),
  body text not null check (char_length(btrim(body)) between 1 and 140),
  votes integer not null default 0,
  created_at timestamptz not null default now()
);

create index posts_room_created_idx on public.posts (room, created_at desc);
create index posts_room_votes_idx on public.posts (room, votes desc);

create table public.post_votes (
  post_id uuid not null references public.posts (id) on delete cascade,
  voter_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (post_id, voter_id)
);

alter table public.posts enable row level security;
alter table public.post_votes enable row level security;

-- 누구나 읽기 가능
create policy "anyone can read posts"
  on public.posts for select
  to anon, authenticated
  using (true);

-- 누구나 새 글 쓰기 가능(공감 수는 0으로만 시작)
create policy "anyone can add posts"
  on public.posts for insert
  to anon, authenticated
  with check (votes = 0);

-- 글을 쓸 때 정할 수 있는 칸을 room/kind/nickname/body로만 제한
revoke insert, update, delete, truncate on public.posts from anon, authenticated;
grant insert (room, kind, nickname, body) on public.posts to anon, authenticated;
grant select on public.posts to anon, authenticated;

-- post_votes는 직접 접근 금지(정책 없음 + 권한 회수), 공감은 함수로만
revoke all on public.post_votes from anon, authenticated;

create or replace function public.upvote(p_post_id uuid, p_voter_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_votes integer;
begin
  insert into public.post_votes (post_id, voter_id)
  values (p_post_id, p_voter_id)
  on conflict do nothing;

  if not found then
    select votes into new_votes from public.posts where id = p_post_id;
    return new_votes;
  end if;

  update public.posts
     set votes = votes + 1
   where id = p_post_id
  returning votes into new_votes;

  return new_votes;
end;
$$;

revoke all on function public.upvote(uuid, uuid) from public;
grant execute on function public.upvote(uuid, uuid) to anon, authenticated;

-- 실시간 반영
alter publication supabase_realtime add table public.posts;
