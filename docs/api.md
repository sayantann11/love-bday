# Frame API

All frame endpoints need `Authorization: Bearer <DEVICE_TOKEN>`. The server stores only the SHA-256 of the token (`devices.token_hash`). Wrong or missing token → `401`.

| Method | Path | What it does |
|---|---|---|
| `GET` | `/api/frame/state` | Settings, birthday countdown, active photos (signed URLs valid 1 h, plus `sha256` so the frame only re-downloads changed photos), up to 20 delivered messages (`send_at <= now`), `server_time`. Updates the device's `last_seen_at`, `ip`, and `app_version` (optional `X-App-Version` header). |
| `POST` | `/api/frame/messages/:id/opened` | Sets `opened_at` the first time. Scheduled (future) messages return `404`. |
| `POST` | `/api/frame/ping` | Body `{"kind":"thinking_of_you" or "reaction","payload":{…}}`. Stores a ping and notifies you on Telegram (stubbed until Phase 3). |

`birthday` in `/state` is computed in IST: `{ days, turning, isToday }`, e.g. `{ "days": 16, "turning": 26, "isToday": false }` on 30 Nov 2026.

## Storage layout (`frame-media`, private)

- `incoming/<uuid>`: the browser uploads the original here; deleted right after processing.
- `photos/<id>.jpg`: frame image (EXIF-rotated, fit inside max width×height, JPEG q82, all metadata incl. GPS stripped).
- `thumbs/<id>.jpg`: 400 px dashboard thumbnail.
- `audio/<uuid>.<ext>`: voice notes.

Uploads go straight from the browser to Supabase Storage through one-time signed upload URLs, so big phone photos don't hit Vercel's 4.5 MB request limit.
