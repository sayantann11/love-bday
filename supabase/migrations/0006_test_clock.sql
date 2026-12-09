-- 0006: a "test clock" for rehearsing the whole birthday on the real frame before the day.
-- While set, the frame treats "now" as test_clock_at plus however long ago test_clock_set_at was,
-- for at most two hours. The frame sends nothing back while it runs (nothing gets marked opened).
alter table public.settings add column if not exists test_clock_at timestamptz;
alter table public.settings add column if not exists test_clock_set_at timestamptz;
