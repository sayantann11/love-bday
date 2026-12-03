-- 0005: a small health report from the frame (uptime, last script error, failed polls, screen,
-- drone-show quality), sent with every poll and shown on the dashboard.
alter table public.devices add column if not exists health jsonb;

-- Rehearsals sent from the dashboard: play the drone show or the whole midnight surprise on the real
-- phone without marking anything opened.
alter table public.live_events drop constraint if exists live_events_kind_check;
alter table public.live_events add constraint live_events_kind_check
  check (kind in ('hug', 'kiss', 'miss', 'rehearse_drone', 'rehearse_surprise'));
