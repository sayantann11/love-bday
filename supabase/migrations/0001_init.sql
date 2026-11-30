-- Our Little Window — initial schema (Phase 1)
-- Run once in the Supabase SQL editor (or `supabase db push`).
-- Every table has RLS enabled and NO policies: only the service role (server) can read/write.

create extension if not exists pgcrypto;

-- Photos shown on the frame -------------------------------------------------
create table if not exists public.photos (
  id           uuid primary key default gen_random_uuid(),
  storage_path text not null,
  thumb_path   text not null,
  width        int  not null,
  height       int  not null,
  caption      text,
  memory_date  date,
  sort_order   int  not null default 0,
  active       boolean not null default true,
  sha256       text not null,
  created_at   timestamptz not null default now()
);
create index if not exists photos_active_order_idx on public.photos (active, sort_order, created_at);

-- Heart messages ------------------------------------------------------------
create table if not exists public.messages (
  id          uuid primary key default gen_random_uuid(),
  body        text not null default '',
  audio_path  text,
  image_path  text,
  send_at     timestamptz not null default now(),
  opened_at   timestamptz,
  source      text not null default 'dashboard' check (source in ('dashboard', 'telegram')),
  created_at  timestamptz not null default now()
);
create index if not exists messages_send_at_idx on public.messages (send_at desc);

-- Settings (exactly one row, id = 1) ----------------------------------------
-- This is a birthday gift: there is no relationship start date. The frame counts
-- down to the next birthday_date anniversary and celebrates on the day.
create table if not exists public.settings (
  id                int primary key default 1 check (id = 1),
  display_name      text not null default 'Ishu',
  birthday_date     date not null default '2000-12-16',
  countdown_label   text,
  countdown_date    date,
  slideshow_seconds int  not null default 12 check (slideshow_seconds between 3 and 300),
  night_start       time not null default '23:00',
  night_end         time not null default '07:00',
  orientation       text not null default 'portrait' check (orientation in ('portrait', 'landscape')),
  image_max_width   int  not null default 1080 check (image_max_width between 320 and 4096),
  image_max_height  int  not null default 1920 check (image_max_height between 320 and 4096),
  features          jsonb not null default
    '{"birthday_mode": true, "night_mode": true, "thinking_of_you": true, "countdown": true}'::jsonb,
  updated_at        timestamptz not null default now()
);
insert into public.settings (id) values (1) on conflict (id) do nothing;

-- Pings from the frame (thinking-of-you taps etc.) -------------------------
create table if not exists public.pings (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('thinking_of_you', 'reaction')),
  payload    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists pings_created_idx on public.pings (created_at desc);

-- Devices (the frame) -------------------------------------------------------
create table if not exists public.devices (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  token_hash   text not null unique,  -- sha256 hex of the device token; the token itself is never stored
  last_seen_at timestamptz,
  app_version  text,
  ip           text,
  created_at   timestamptz not null default now()
);

-- Lock everything down ------------------------------------------------------
alter table public.photos   enable row level security;
alter table public.messages enable row level security;
alter table public.settings enable row level security;
alter table public.pings    enable row level security;
alter table public.devices  enable row level security;

revoke all on public.photos, public.messages, public.settings, public.pings, public.devices
  from anon, authenticated;

-- Private storage bucket ----------------------------------------------------
-- Not public: the server hands out short-lived signed URLs only.
insert into storage.buckets (id, name, public, file_size_limit)
values ('frame-media', 'frame-media', false, 52428800)
on conflict (id) do update set public = false;
