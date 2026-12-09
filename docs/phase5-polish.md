# Phase 5: polish and hardening

Everything in this phase is on the website, so it reaches the frame without reinstalling the app
(APK 1.2.0 stays as it is).

## What changed

**Drone show on slow phones**
- Each drone is stamped from a pre-painted sprite instead of drawing two circles per drone per frame.
- The show watches its own frame rate. If the phone can't keep up, it steps down (a 1x canvas instead
  of the sharper 2x one, fewer firework sparks, then no firework flashes) instead of stuttering.
- Its clock follows real time, so on a slow phone it still ends on schedule instead of playing in slow
  motion (which used to push back everything after it at midnight).
- Her photo is analysed in the background on the 15th and on the 16th, so the show starts the instant
  the countdown hits zero. Before, that took a second or two of frozen screen on an old phone.
- If the photo can't be read, the surprise goes straight to the fireworks instead of an empty sky, and
  a 40 s safety net moves it on whatever happens.
- Measured in Chrome with the CPU slowed 6x, roughly like an old phone: 15 fps before, 23 fps after, and
  the show keeps to its 27 s timeline.

**Frame hardening**
- The frame sends a small health report with every check-in: how long it has run since its last
  refresh, the last script error, failed check-ins, waiting taps, screen size, number of photos, and
  how far the drone show had to step down.
- A server hiccup no longer shows "Offline · tap to connect Wi-Fi". That banner now appears only when
  the Wi-Fi really is down, after two failed tries in a row, so a single blip doesn't flash it.
- Failed check-ins back off (15 s, 30 s, then once a minute) and recover straight away when the
  connection returns.
- A check-in that hangs forever (old WebViews can't cancel requests) is replaced after 30 s.
- Once a day at 04:00, if the page has run for 20 hours and nothing is open, it reloads itself. A WebView
  left running for days slowly leaks memory; this keeps it fresh.
- The offline copy of the page is used if the network hasn't answered in 6 s, so a very slow Wi-Fi can't
  leave the screen blank after a reload.
- Rehearsals no longer mark the gift as opened.

**Dashboard**
- Overview and Devices show each frame's health line, including its last error.
- An amber warning on the Overview when the frame hasn't checked in for 10 minutes, with what to do.
- "Online" means the same thing everywhere now (checked in within 90 s).
- Birthday page: **Rehearse on the real frame** buttons play the drone show or the whole birthday
  surprise on the phone itself, marking nothing as opened.
- A friendly "This page didn't load / Try again" card instead of a blank page when the database is
  slow, and a plain "Nothing here" page for broken links.

**Database**: migration `0005_device_health.sql` adds `devices.health` and allows the two rehearsal
event kinds. The site works without it (no health shown, rehearsal buttons fail), so it can go in
before or after the deploy.

## How to test (5 minutes)

1. Dashboard → **Devices**: the phone shows a line like "running 2 h 10 min since its last refresh ·
   24 photos · screen 393x851@2.75 · No errors since its last refresh".
2. Dashboard → **Birthday** → **Play the drone show**. Within about 10 s it plays on the phone. Watch
   that it moves smoothly. Close it with the ×. Then check Devices again: the health line now says
   which quality the drone show ran at.
3. **Play the whole birthday surprise**: the 10…1 countdown, drone show, fireworks, voice note,
   reasons, gift. Afterwards the gift is still unopened for the real night (Birthday page shows it
   wasn't opened).
4. Turn the router off for a minute: the "Offline" banner appears after about 20 s and goes away
   by itself when the Wi-Fi is back.

## Real-phone APK test (you need the phone in hand)

Do this once with the frame in its final spot, plugged into its charger. About 45 minutes.

**Install and kiosk**
- [ ] Dashboard → Devices lists the phone as `Tulika OS app 1.2.0` and online.
- [ ] Reboot (hold power → Restart). The phone boots straight into the frame, with no lock screen.
- [ ] Home, Back and Recents do nothing. Swiping down shows no notification shade.
- [ ] Hold the top-left corner for 5 s → PIN dialog. A wrong PIN is refused. The right PIN opens the menu;
      **Reload the frame** brings it back; **Cancel** returns to the frame in full screen.

**Screen and frame**
- [ ] Photos fill the screen sensibly through the wooden frame's opening (nothing important hidden
      under the frame's edge). Clock, date and "N days until your birthday" are readable from a
      normal desk distance.
- [ ] A new message from the dashboard shows the beating heart within ~10 s; tapping opens it; the
      voice note plays out loud from the phone speaker.
- [ ] Holding the heart button for 1 s sends "thinking of you" to your Telegram.
- [ ] A video slide plays with sound.
- [ ] Touch targets are easy to hit through any glass or acrylic in the frame.

**Drone show and birthday surprise**
- [ ] Dashboard → Birthday → **Play the drone show**: it starts within ~10 s, the portrait forms and
      holds without obvious stutter, the fireworks sound plays.
- [ ] Devices page afterwards: note the quality step. "full quality" or "lighter" is fine.
      "lightest" means the phone struggled; tell Claude and it can simplify further.
- [ ] **Play the whole birthday surprise** once from start to finish, with the volume where it will be
      on the night. Check the voice note is loud enough.

**Wi-Fi and power**
- [ ] Turn the router off: the frame keeps showing photos and, after ~20 s, the "Offline · tap to
      connect Wi-Fi" banner. Tapping it opens the Wi-Fi panel. Router back on: it recovers by itself
      within a minute.
- [ ] Unplug the charger for a minute and plug it back in: nothing changes on screen.
- [ ] Night mode (23:00–07:00 by default): the screen dims to the night clock; a tap wakes it for a
      minute.

**Privacy**
- [ ] Dashboard → Devices: only the phone is listed, **App only** is on.
- [ ] Opening the frame address in a normal browser shows the pairing screen and no photos.

## 48-hour stability check

Leave the frame running on its charger and Wi-Fi for two full days before the 14th, without touching
it, then go through this list. Each item has where to look.

- [ ] **It stayed online.** Overview shows no amber "hasn't checked in" warning, and Devices shows it
      last seen within the last minute.
- [ ] **It refreshed itself.** Devices health line says "running" less than 24 h, which means the
      04:00 reload happened. If it says more than 30 h, the reload didn't happen; check it wasn't
      holding a screen open.
- [ ] **No errors.** Health line says "No errors since its last refresh". If it shows an error, send
      Claude the text.
- [ ] **Nothing stuck.** No "taps waiting to send". Failed checks in single digits over a day are
      normal Wi-Fi blips.
- [ ] **Night mode worked both nights.** The screen was dim when you looked after 23:00, and bright again
      after 07:00.
- [ ] **Battery and heat.** Settings → Battery shows it held at or near 100% on the charger. The phone
      is warm at most, not hot, behind the frame. (If it runs hot, lower the brightness in night mode
      or leave the back of the shadow box open for air.)
- [ ] **Telegram.** `/status` replies with "online" and the last seen time.
- [ ] **A message gets through after two days.** Send one from Telegram; it shows the heart within
      ~10 s.

## Night before (15 December)

- [ ] Frame on its charger, on Wi-Fi, Overview shows it online.
- [ ] Birthday page: drone-show photo set, reasons written, voice note uploaded, gift wrapped.
- [ ] Do not press the rehearsal buttons after she has the frame.
- [ ] Phone volume up.
- [ ] At 05:59:50 IST on the 16th the countdown starts by itself. If the frame was off and comes back within 15
      minutes after 6 AM, the surprise still plays.
