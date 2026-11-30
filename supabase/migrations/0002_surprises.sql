-- 0002: birthday surprise, gift, "open when" letters, morning notes, live hugs,
-- reactions, weather and "our song". Same rules as 0001: RLS on, no policies.

-- Notes: one table for the small pieces of writing the frame shows.
--   reason  → one of the "N reasons I love you" (birthday surprise), ordered by sort_order
--   letter  → an "Open when…" envelope (title = "Open when you miss me")
--   morning → a good-morning note; each is shown on one day (shown_on), in order
--   gift    → the gift she unwraps on her birthday (at most one is used: the newest)
--   quiz    → a love-quiz question: title = question, options = choices, body = the right choice
--   scratch → a scratch card: image_path and/or body revealed by scratching
--   secret  → a hidden note unlocked by the catch-the-hearts game, in order
--   question→ a daily question she answers on the frame (answers table)
create table if not exists public.notes (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('reason', 'letter', 'morning', 'gift', 'quiz', 'scratch', 'secret', 'question')),
  options     jsonb,
  title       text,
  body        text not null default '',
  image_path  text,
  audio_path  text,
  sort_order  int  not null default 0,
  opened_at   timestamptz,
  shown_on    date,
  created_at  timestamptz not null default now()
);
create index if not exists notes_kind_order_idx on public.notes (kind, sort_order, created_at);

-- Her answers to daily questions (and the quiz result).
create table if not exists public.answers (
  id         uuid primary key default gen_random_uuid(),
  note_id    uuid references public.notes (id) on delete cascade,
  answer     text not null,
  created_at timestamptz not null default now()
);
create index if not exists answers_note_idx on public.answers (note_id, created_at desc);

-- Live moments sent from Telegram (/hug, /kiss, /miss). The frame plays new ones once.
create table if not exists public.live_events (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('hug', 'kiss', 'miss')),
  note       text,
  created_at timestamptz not null default now()
);
create index if not exists live_events_created_idx on public.live_events (created_at desc);

-- Her emoji reaction to a message.
alter table public.messages add column if not exists reaction   text;
alter table public.messages add column if not exists reacted_at timestamptz;

-- New settings.
alter table public.settings add column if not exists sender_name         text not null default 'Sayantan';
alter table public.settings add column if not exists surprise_audio_path text;
alter table public.settings add column if not exists song_path           text;
alter table public.settings add column if not exists song_title          text;
alter table public.settings add column if not exists song_mode           text not null default 'birthday'
  check (song_mode in ('off', 'birthday', 'daily'));
alter table public.settings add column if not exists song_time           time not null default '20:00';
alter table public.settings add column if not exists weather_city        text;
alter table public.settings add column if not exists weather_lat         double precision;
alter table public.settings add column if not exists weather_lon         double precision;
alter table public.settings add column if not exists quiz_reward         text;

-- New feature switches default to on.
update public.settings
set features = '{"surprise": true, "gift": true, "letters": true, "morning_note": true, "on_this_day": true,
                 "weather": true, "song": true, "hugs": true, "reactions": true,
                 "quiz": true, "game": true, "scratch": true, "timeline": true, "question": true}'::jsonb || features
where id = 1;
alter table public.settings alter column features set default
  '{"birthday_mode": true, "night_mode": true, "thinking_of_you": true, "countdown": true,
    "surprise": true, "gift": true, "letters": true, "morning_note": true, "on_this_day": true,
    "weather": true, "song": true, "hugs": true, "reactions": true,
    "quiz": true, "game": true, "scratch": true, "timeline": true, "question": true}'::jsonb;

alter table public.notes       enable row level security;
alter table public.live_events enable row level security;
alter table public.answers     enable row level security;
revoke all on public.notes, public.live_events, public.answers from anon, authenticated;
