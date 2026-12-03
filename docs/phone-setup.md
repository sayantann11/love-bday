# Set up the phone and test every feature

Everything here is done on the old phone itself, except the optional kiosk lock at the end of Part 1,
which needs a computer once.

**APK download link** (always the newest build):
https://github.com/sayantann11/love-bday/releases/latest/download/tulika-os.apk

## Part 1: install and pair (15 minutes)

**0. Only if an older Tulika OS is already on the phone.** Builds before 1.3.0 were signed with a
different key, so remove the old one first (needed once only):
1. If the phone is locked in the frame: hold the top-left corner for 5 s, enter the PIN, choose
   **Remove kiosk mode (device owner)**.
2. Settings → Apps → Manage apps → Tulika OS → Uninstall.

**1. Install**
1. On the old phone, connect to the Wi-Fi it will use, open Chrome and go to the link above.
2. Chrome may warn that the file can be harmful: tap **Download anyway**.
3. When it finishes, tap **Open**. If asked, allow **Install unknown apps** for Chrome, then go back
   and tap **Install**. MIUI may run a security scan first: tap **Continue installation** / **Install
   anyway**. (If it insists on a Mi account, see "Install without a Mi account" in
   [android-setup.md](android-setup.md).)
4. Open **Tulika OS**. It shows the boot screen, then "This frame isn't paired yet". That's expected.

**2. Pair it (no computer needed)**
1. Press Home to leave the app, open Chrome on the same phone and go to
   https://ishu-turns-26.vercel.app/dashboard. Log in.
2. **Devices** → **Pair a new device**. Name it (e.g. "Ishu's frame") → **Create token**.
3. Type an exit PIN you'll remember (4–8 digits) and tap **Pair this phone**.
4. Chrome asks to open Tulika OS: tap **Open**. The frame appears with a "Paired ❤" message and
   your photos within a few seconds.
5. Back in Chrome: **Devices** should show the new device as "🟢 … Tulika OS app 1.3.0".
   Remove every other device there (old tokens, browsers you tested with).
6. **Sign out** of the dashboard (top right) so it's not left logged in on her phone.

**3. Keep it running (MIUI)**
1. Settings → Apps → Manage apps → Tulika OS → **Autostart**: on.
2. Same page → **Battery saver** → **No restrictions**.
3. Settings → Apps → Default apps → **Home** (or "Launcher") → Tulika OS, if MIUI offers it.
   Then the Home button always comes back to the frame.
4. Settings → Display → Sleep → **Never** (the app keeps the screen on, this is a backup).
5. When the selfie screen first asks for the camera, tap **Allow**.

**4. Full kiosk lock (needs a computer once, recommended before you give it)**
Without this the frame works, but Home/Recents/the notification shade still work and she could
leave the app. The lock needs `adb` once: follow steps 2, 4 and 7 of [android-setup.md](android-setup.md)
(USB debugging, `dpm set-device-owner`, reboot test). You don't need step 5 (pairing), it's done.
Device owner only works when the phone has **no accounts** on it (no Google or Mi account).

## Part 2: test each feature (about an hour)

Use test content where a test would use up something real: add a **test** letter, quiz question,
scratch card, etc., try it, then delete it on the dashboard. Don't open the real gift or real
letters: they would show as opened to her.

Each item: **do this** → **you should see this** (within about 10 s, the frame checks every 10 s).

### Basics
1. **Slideshow and clock** → photos crossfade every ~12 s; the clock, date and "N days until your
   birthday ❤" are readable from desk distance.
2. **New photo** → Dashboard → Photos → upload one → it joins the slideshow.
3. **Photo from Telegram** → send the bot a photo → it joins the slideshow.
4. **Short video** → Photos → Add a short video (MP4, under 60 s) → it plays once with sound when
   its turn comes.
5. **On this day** → a photo whose memory date is today's date in an earlier year shows a
   "✨ N years ago today" badge.

### Messages and love taps
6. **Heart message** → Dashboard → Messages → send "test" now → beating heart → tap → the message
   opens. Tap an emoji under it → you get the reaction in Telegram.
7. **Voice note** → send the bot a Telegram voice note → heart → tap → it plays out loud.
8. **Messages button** → after closing, the ✉ button reopens past messages; ‹ › move between them.
9. **Thinking of you** → hold the heart button (bottom right) for 1 s → hearts float up, and your
   Telegram gets "thinking of you". A short tap shows a hint instead.
10. **Hug, kiss, miss** → send `/hug`, `/kiss`, `/miss hello` to the bot → each plays an animation.

### The ✨ menu (Tulika OS)
Tap ✨ to open it. Items only appear when they have content.
11. **Letters** → add a test "Open when…" letter (Surprises page or `/letter Open when bored | hi`)
    → 💌 Letters → open it.
12. **Daily question** → `/ask What's your favourite colour?` → 💬 Question → type an answer → it
    arrives in Telegram.
13. **Love quiz** → `/quiz Test? | yes | no | maybe` → 🧠 Love quiz → answer.
14. **Catch hearts** → 💗 Catch hearts → play; every 10 hearts unlocks a secret note (add one with
    `/secret test`).
15. **Scratch cards** → add a test card on Surprises → 🪙 Scratch cards → scratch it with a finger.
16. **Our story** → needs 2+ photos with a memory date → 📅 Our story shows them in order.
17. **Selfie** → 📸 Selfie → allow the camera → 3-2-1 → Send → it arrives in Telegram.
18. **Wi-Fi** → 📶 Wi-Fi opens the Wi-Fi screen; close it to return.
19. **Birthday week** → 🚪 appears from 9 Dec; locked doors show only their date.

### Time-based
20. **Good-morning note** → `/note Good morning test` → shows once between 7 AM and 12 PM (test it
    tomorrow morning, or it appears now if it's before noon).
21. **Weather and moon** → Settings → set her city → weather shows under the date.
22. **Our song** → Settings → upload a song and set the daily time 2 minutes from now → it plays then
    (♫ button stops it). Put the time back afterwards.
23. **Night mode** → Settings → set night start to 2 minutes from now → the screen dims to the moon
    and night clock; a tap wakes it for a minute. Put the hours back (23:00–07:00).
24. **Bedtime voice notes** → add one (Surprises page, or a Telegram voice note with caption
    `/bedtime`) → on the night screen tap "🌙 Goodnight from …" → it plays.

### Birthday
25. **Drone show** → Dashboard → Birthday → **Play the drone show** → plays on the phone: drones
    rise, form a globe, then her face and "ISHU", with fireworks and sound. Tap × to close.
26. **Whole midnight surprise** → **Play the whole midnight surprise** → 10…1 countdown, drone
    show, fireworks, "Happy Birthday", your voice note, the reasons over photos, the song, then the
    gift. Afterwards the Birthday page still shows the gift as not opened.
27. **Smooth enough?** → Dashboard → Devices: the health line says which quality the drone show ran
    at. "full quality" or "lighter" is fine; "lightest" means tell Claude.
28. **Wishes** → Dashboard → Wishes → open the share link and leave a test wish → it shows on the
    Wishes page (and in Telegram). Hide or delete it afterwards. On her birthday the wishes play from
    8 AM.

### Reliability
29. **Offline** → turn the router off → after ~20 s "Offline · tap to connect Wi-Fi"; photos keep
    showing. Router on → it clears by itself within a minute.
30. **Reboot** → restart the phone → it comes back into the frame by itself (with the kiosk lock or
    Autostart on).
31. **Secret exit** → hold the top-left corner 5 s → PIN → menu. "Reload the frame" brings it back.
32. **Health** → Dashboard → Overview/Devices: online, "No errors since its last refresh".

### Finish
33. Delete all test content (letters, quiz, scratch cards, secrets, messages you don't want her to see).
34. Dashboard → Devices: only this phone listed → **Turn on app only**.
35. Leave it on the charger for the 48-hour check in [phase5-polish.md](phase5-polish.md).
