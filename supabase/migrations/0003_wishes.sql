-- 0003: wishes from friends and family, birthday-week advent calendar, bedtime voice notes,
-- selfies from the frame, and short videos in the slideshow. Same rules: RLS on, no policies.

-- New note kinds:
--   advent  → a birthday-week door; shown_on = the IST date it unlocks
--   bedtime → a goodnight voice note (audio_path) she plays from the night screen
alter table public.notes drop constraint if exists notes_kind_check;
alter table public.notes add constraint notes_kind_check check (kind in (
  'reason', 'letter', 'morning', 'gift', 'quiz', 'scratch', 'secret', 'question', 'advent', 'bedtime'));

-- Wishes left by friends and family through the share link (/wish/<code>).
create table if not exists public.wishes (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  body        text not null default '',
  image_path  text,
  audio_path  text,
  hidden      boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists wishes_created_idx on public.wishes (created_at);

-- Selfies she sends from the frame (also forwarded to Telegram).
create table if not exists public.selfies (
  id          uuid primary key default gen_random_uuid(),
  image_path  text not null,
  created_at  timestamptz not null default now()
);

-- Videos: the row keeps a poster JPEG in storage_path/thumb_path; video_path is the clip.
alter table public.photos add column if not exists media_type text not null default 'image'
  check (media_type in ('image', 'video'));
alter table public.photos add column if not exists video_path text;
alter table public.photos add column if not exists duration_s real;

-- Share-link code for wishes (random, can be rotated from the dashboard).
alter table public.settings add column if not exists wish_code text not null
  default substr(replace(gen_random_uuid()::text, '-', ''), 1, 20);
alter table public.settings add column if not exists wishes_open boolean not null default true;

update public.settings
set features = '{"wishes": true, "advent": true, "selfie": true, "bedtime": true, "videos": true}'::jsonb || features
where id = 1;
alter table public.settings alter column features set default
  '{"birthday_mode": true, "night_mode": true, "thinking_of_you": true, "countdown": true,
    "surprise": true, "gift": true, "letters": true, "morning_note": true, "on_this_day": true,
    "weather": true, "song": true, "hugs": true, "reactions": true,
    "quiz": true, "game": true, "scratch": true, "timeline": true, "question": true,
    "wishes": true, "advent": true, "selfie": true, "bedtime": true, "videos": true}'::jsonb;

alter table public.wishes  enable row level security;
alter table public.selfies enable row level security;
revoke all on public.wishes, public.selfies from anon, authenticated;

-- Privacy lock: when on, only the Tulika OS app (its user agent) can load the frame's data,
-- even with a valid device token. Off by default so a browser can still be used for testing.
alter table public.settings add column if not exists app_only boolean not null default false;
