# Frame features

Every feature can be switched off in **Dashboard → Settings → Features**.

## Birthday (Dashboard → Birthday)

- **Birthday surprise**: at 05:59:50 IST on the morning of her birthday (a "day" starts at 6 AM) the frame counts down 10…1, then fireworks, "Happy Birthday", your voice note (upload it on the Birthday page), the "reasons I love you" over your photos, the song, then the gift. If the frame was off at midnight it plays during the first 15 minutes of the day instead.
- **Reasons**: one per line on the Birthday page, or `/reason text` in Telegram.
- **Gift**: a photo and a note she unwraps by tapping the box three times. The 🎁 button appears on her birthday.
- **Wishes wall** (Dashboard → Wishes): send the share link to her friends and family. Each person leaves a message, and optionally a photo and a voice note (recorded right on the page). On her birthday, from 8 AM, the frame plays every wish one after another, and they stay in the ✨ menu all day. You can hide or delete any wish, close the link, or make a new one. Each new wish is sent to your Telegram.
- **Birthday-week calendar** (Dashboard → Birthday): one door for each of the seven days before her birthday, each with words, a photo and/or a voice note. A door unlocks at midnight IST on its day. Locked doors are never sent to the frame, so nothing is spoiled early.

## Everyday (Dashboard → Surprises, or Telegram)

| Feature | How to add |
|---|---|
| Good-morning note (shown once, 7–12 AM) | Surprises page, or `/note text` |
| "Open when…" letters | Surprises page, or `/letter Open when you miss me \| text` |
| Daily question (her answer comes to Telegram) | Surprises page, or `/ask question` |
| Love quiz | Surprises page, or `/quiz Question \| right answer \| wrong \| wrong`; reward text in Settings |
| Catch the hearts: every 10 hearts unlocks a secret note | Surprises page, or `/secret text` |
| Scratch cards | Surprises page (photo and/or text) |
| Live hug, kiss, miss | `/hug`, `/kiss`, `/miss`, optionally followed by a short note |
| Bedtime voice notes (a "Goodnight" button on the night screen; each tap plays the next) | Surprises page, or a Telegram voice note with the caption `/bedtime` |
| Short videos in the slideshow (up to 60 s, MP4; play through once with sound) | Photos page → Add a short video |

She can also **send you a selfie** from the ✨ menu: a 3-2-1 countdown, a preview, then Send. It arrives in your Telegram and on the Surprises page. On the phone this needs app version 1.2.0 or later.

Automatic: **On this day** (photos whose memory date matches today's date in an earlier year), **Our story** timeline (photos with a memory date), **weather and moon** (set her city in Settings), **message reactions** (she taps an emoji, you get it in Telegram), **our song** (upload in Settings; plays after the surprise or every day at a set time).

The ✨ button on the frame opens the Tulika OS app menu with all of these.

## Privacy (Dashboard → Devices)

- The website shows nothing without a device token: photos, messages and surprises only go to paired devices. The dashboard needs your login. The only public page is the wishes link, which shows no photos.
- **Keep only your phone:** create a fresh token on the Devices page, give it to the phone over adb, check the phone appears as "Tulika OS app", then remove every other device (old tokens, browsers you tested with).
- **App only:** when switched on, even a valid token is refused unless the request comes from the Tulika OS app. Leave it off while you test in a browser; turn it on once the phone is set up.

## Previewing

Open the frame with `?demo=` to see a feature without changing anything: `surprise`, `gift`, `hug`, `kiss`, `morning`, `apps`, `letters`, `quiz`, `game`, `scratch`, `timeline`, `question`, `wishes`, `advent`, `selfie`. For example `https://ishu-turns-26.vercel.app/frame?demo=surprise` on a paired device.

After deploying, press **Reconnect Telegram** in Settings once so the new commands show in Telegram's menu.

## Testing without the real site

`web/e2e/mock-supabase.mjs` is a stand-in backend with sample data (see the comment at its top). The **Android emulator test** GitHub Action builds the app, installs it on an Android 12 emulator as device owner, pairs it with that mock, and checks kiosk mode, every feature screen and a reboot. Its screenshots are in the run's `emulator-screenshots` artifact.

## Drone-show portrait (opens her birthday)

At 6 AM on her birthday, right after the 10…1 countdown, thousands of tiny drones rise from behind a
city skyline, swirl into a turning globe, then form her face with her name written in drones underneath
and fireworks (with sound) around it. After about 11 seconds of holding the portrait it fades into the
usual fireworks, voice note, reasons, gift, and then the wishes from friends and family.

- Set it up on **Dashboard → Birthday → Drone-show portrait**: upload a head-and-shoulders photo (a
  cut-out with a transparent background works best) and the name to write (default `ISHU`).
- The photo is kept in the private `drone_show` table, never in this public repo, and cached on the frame.
- Preview with `/frame?demo=drone`. On her birthday it's also in the ✨ menu as "Drone show".
- Rehearse it on the real phone from **Dashboard → Birthday → Rehearse on the real frame** (marks nothing opened).
- On a slow phone it steps its quality down by itself and keeps to its timeline; the Devices page shows which step it used.
- Tap once to jump to the reveal; tap again to move on. Feature flag: `drone`.
- Code: `web/public/frame/drone-show.js` (plain canvas, no libraries).
