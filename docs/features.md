# Frame features

Every feature can be switched off in **Dashboard → Settings → Features**.

## Birthday (Dashboard → Birthday)

- **Midnight surprise**: at 23:59:50 IST the night before her birthday the frame counts down 10…1, then fireworks, "Happy Birthday", your voice note (upload it on the Birthday page), the "reasons I love you" over your photos, the song, then the gift. If the frame was off at midnight it plays during the first 15 minutes of the day instead.
- **Reasons**: one per line on the Birthday page, or `/reason text` in Telegram.
- **Gift**: a photo and a note she unwraps by tapping the box three times. The 🎁 button appears on her birthday.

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

Automatic: **On this day** (photos whose memory date matches today's date in an earlier year), **Our story** timeline (photos with a memory date), **weather and moon** (set her city in Settings), **message reactions** (she taps an emoji, you get it in Telegram), **our song** (upload in Settings; plays after the surprise or every day at a set time).

The ✨ button on the frame opens the Tulika OS app menu with all of these.

## Previewing

Open the frame with `?demo=` to see a feature without changing anything: `surprise`, `gift`, `hug`, `kiss`, `morning`, `apps`, `letters`, `quiz`, `game`, `scratch`, `timeline`, `question`. For example `https://love-bday-nine.vercel.app/frame?demo=surprise` on a paired device.

After deploying, press **Reconnect Telegram** in Settings once so the new commands show in Telegram's menu.
