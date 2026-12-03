# Our Little Window

A birthday gift for Ishu: an old Android phone turned into a dedicated photo frame. It shows our photos, counts down to her birthday (16 December), and lights up a beating heart when a new message arrives.

```
web/        Next.js dashboard + frame API; the /frame page itself is plain static HTML/JS in web/public/frame
supabase/   SQL migrations (tables, RLS, private storage bucket)
docs/       Setup checklists and API notes
android/    Kotlin kiosk app (Phase 4)
```

## Status

- [x] Phase 1: backend + dashboard ([setup & test checklist](docs/phase1-setup.md), [API](docs/api.md))
- [x] Phase 2: frame page ([how it works & how to test](docs/phase2-frame.md))
- [x] Phase 3: Telegram bot ([setup](docs/phase3-telegram.md))
- [x] Phase 4: Android kiosk app ([adb setup guide](docs/android-setup.md))
- [x] Phase 5: polish & hardening ([what changed, real-phone test, 48-hour stability check](docs/phase5-polish.md))

What the frame can do, and how to preview each part: [docs/features.md](docs/features.md).

Set up the phone from a download link and test every feature one by one: [docs/phone-setup.md](docs/phone-setup.md). Latest APK: https://github.com/sayantann11/love-bday/releases/latest/download/tulika-os.apk

## Dev

```bash
cp .env.example web/.env.local   # fill in Supabase keys and ADMIN_EMAIL
cd web && npm install && npm run dev
npm run test:media               # checks the photo pipeline (rotation, resize, EXIF/GPS stripping)
npm run device-token             # new frame token + SQL to register its hash
```
