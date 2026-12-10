create table profiles (
  id uuid primary key references auth.users on delete cascade,
  username text unique not null check (char_length(username) between 2 and 16),
  country text
);

create table scores (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles(id) default auth.uid(),
  game text not null,
  score int not null check (score >= 0),
  duration_ms int not null,
  created_at timestamptz default now()
);

alter table profiles enable row level security;
alter table scores enable row level security;

create policy "read profiles" on profiles for select using (true);
create policy "insert own profile" on profiles for insert with check (auth.uid() = id);
create policy "update own profile" on profiles for update using (auth.uid() = id);
create policy "read scores" on scores for select using (true);

create function submit_score(p_game text, p_score int, p_duration_ms int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_score > greatest(p_duration_ms, 1000) / 1000.0 * 200 then
    raise exception 'score rejected';
  end if;
  insert into scores (user_id, game, score, duration_ms)
  values (auth.uid(), p_game, p_score, p_duration_ms);
end $$;

create view leaderboard as
select s.game, p.username, p.country, max(s.score) as best
from scores s join profiles p on p.id = s.user_id
group by s.game, p.username, p.country;

alter publication supabase_realtime add table scores;
