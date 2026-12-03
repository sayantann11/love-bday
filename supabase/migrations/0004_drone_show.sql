-- 0004: the drone-show portrait that opens her birthday. One row; the photo is a small data URL
-- (about 30 KB, prepared in the browser) so it never sits in the public repo or a public bucket.
create table if not exists public.drone_show (
  id          smallint primary key default 1 check (id = 1),
  photo       text,
  has_photo   boolean generated always as (photo is not null) stored,
  name        text not null default 'ISHU',
  updated_at  timestamptz not null default now()
);
insert into public.drone_show (id) values (1) on conflict (id) do nothing;

alter table public.drone_show enable row level security;
revoke all on public.drone_show from anon, authenticated;

update public.settings set features = '{"drone": true}'::jsonb || features where id = 1;
alter table public.settings alter column features set default
  '{"birthday_mode": true, "night_mode": true, "thinking_of_you": true, "countdown": true,
    "surprise": true, "gift": true, "letters": true, "morning_note": true, "on_this_day": true,
    "weather": true, "song": true, "hugs": true, "reactions": true,
    "quiz": true, "game": true, "scratch": true, "timeline": true, "question": true,
    "wishes": true, "advent": true, "selfie": true, "bedtime": true, "videos": true, "drone": true}'::jsonb;
