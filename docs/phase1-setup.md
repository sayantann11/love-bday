# Phase 1 setup: backend + dashboard

Everything below is done once, by hand, in web consoles. Takes about 15 minutes.
`<ADMIN_EMAIL>` below means your own login email (kept out of this public repo on purpose).

## A. Supabase

1. Go to <https://supabase.com/dashboard> → **New project**. Pick region **South Asia (Mumbai)**, set a database password (save it in your password manager), free plan.
2. Open **SQL Editor** → **New query**, paste the whole of [`supabase/migrations/0001_init.sql`](../supabase/migrations/0001_init.sql) and click **Run**. You should see "Success. No rows returned".
3. Open **Storage** and check there is a bucket called `frame-media` with **no "Public" badge**. (The migration creates it. If it isn't there, create it by hand: name `frame-media`, Public **off**.)
4. Open **Table Editor** and check the five tables exist: `photos`, `messages`, `settings` (one row, birthday 2000-12-16, name Ishu), `pings`, `devices`. Each should show **RLS enabled**.
5. **Authentication → Sign In / Providers**: under *User Signups*, turn **off** "Allow new users to sign up". Keep the **Email** provider enabled.
6. **Authentication → Users → Add user → Create new user**: email `<ADMIN_EMAIL>`, a strong password, tick **Auto Confirm User**. This is your dashboard login.
7. **Project Settings → API Keys** (or **API**): copy
   - Project URL → `SUPABASE_URL`
   - `anon` / publishable key → `SUPABASE_ANON_KEY`
   - `service_role` / secret key → `SUPABASE_SERVICE_ROLE_KEY` (**server only, never share**)

## B. Run it locally

8. ```bash
   cp .env.example web/.env.local      # fill in the Supabase values and ADMIN_EMAIL
   cd web
   npm install
   npm run dev                          # http://localhost:3000
   ```
9. Create the frame's device token:
   ```bash
   npm run device-token
   ```
   It prints a token, its hash, and an `insert into public.devices …` line. Paste that SQL line into the Supabase **SQL Editor** and run it. Keep the token in your password manager; only its hash is stored.

## C. Vercel

10. <https://vercel.com/new> → import `sayantann11/love-bday`.
11. **Root Directory: `web`** (click *Edit* next to it). Framework preset: Next.js. Leave build commands as default.
12. **Environment Variables** (Production and Preview):
    | Name | Value |
    |---|---|
    | `SUPABASE_URL` | from step 7 |
    | `SUPABASE_ANON_KEY` | from step 7 |
    | `SUPABASE_SERVICE_ROLE_KEY` | from step 7 |
    | `ADMIN_EMAIL` | `<ADMIN_EMAIL>` (same as step 6) |
    | `NEXT_PUBLIC_SITE_URL` | your Vercel URL, e.g. `https://ishu-turns-26.vercel.app` |
    | `TELEGRAM_*` | leave empty until Phase 3 |
13. **Deploy**. If you set `NEXT_PUBLIC_SITE_URL` after the first deploy, redeploy once.

## D. Test (the Phase 1 "done" check)

14. Open `https://<your-site>/login` and sign in with the user from step 6. Any other email is refused.
15. **Photos**: upload 2–3 photos from your phone (JPEG/PNG/WebP; iPhone HEIC must be exported as JPEG first). Each row should go *uploading → processing → done*. Try ↑/↓, Hide, caption, Delete.
16. **Messages**: send one "now" (optionally with a voice note, e.g. `.m4a` or `.mp3`), and schedule one for **16 Dec 2026, 00:00 IST** (the default in the picker).
17. **Settings**: check the birthday is 2000-12-16, change seconds-per-photo, save.
18. From any terminal:
    ```bash
    curl -s -H "Authorization: Bearer <DEVICE_TOKEN>" https://<your-site>/api/frame/state
    ```
    Expected: JSON with `settings`, `birthday` (`{"days": …, "turning": 26, "isToday": false}`), your active `photos` with signed `url`s (open one in a browser: it loads, and expires after 1 hour), and the "now" message in `messages`. The scheduled one must **not** appear until midnight IST on the 16th.
19. Mark the message opened and send a test ping:
    ```bash
    curl -s -X POST -H "Authorization: Bearer <DEVICE_TOKEN>" https://<your-site>/api/frame/messages/<MESSAGE_ID>/opened
    curl -s -X POST -H "Authorization: Bearer <DEVICE_TOKEN>" -H "Content-Type: application/json" \
         -d '{"kind":"thinking_of_you"}' https://<your-site>/api/frame/ping
    ```
    The dashboard should now show the message as *Opened*, the ping under *Her pings*, and the frame as last seen just now. (Telegram is stubbed: Vercel logs show `[telegram stub] would send: …`.)
20. Without the header, or with a wrong token, `/api/frame/state` returns `401`.

## Troubleshooting

- **"Missing environment variable …"**: a value from step 12 isn't set for that environment; add it and redeploy.
- **Upload fails with 400/404**: the `frame-media` bucket is missing (step 3) or the service role key is wrong.
- **"Couldn't read that image"**: HEIC or a corrupt file. Export as JPEG.
- **"This dashboard is private"**: `ADMIN_EMAIL` doesn't match the email you typed.
- **"Wrong email or password"**: the user from step 6 wasn't auto-confirmed. Delete and recreate it with *Auto Confirm User* ticked.
