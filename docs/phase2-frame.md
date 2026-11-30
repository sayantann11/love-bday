# Phase 2: the frame page

`/frame` is what Ishu sees. It is a plain static page (`web/public/frame/`: HTML, CSS and ES2017 JavaScript with no framework), so it also runs on an old Android WebView that can't be updated without a Google account. The dashboard uses Next.js and Tailwind 4, which need Chrome 111+, so the frame deliberately avoids them.

## Pair a device (once)

1. On the phone, open `https://love-bday-nine.vercel.app/frame#token=<DEVICE_TOKEN>`.
2. The token is saved in the browser's localStorage and removed from the address bar. It's in the `#fragment`, so it never reaches server logs.
3. After that, open plain `https://love-bday-nine.vercel.app/frame`.

To re-pair or rotate the token: run `cd web && npm run device-token`, update `devices.token_hash` in Supabase, then open the new `#token=` link on the phone.

## What it does

| Feature | Behaviour |
|---|---|
| Slideshow | Crossfades every *Seconds per photo* (Settings). Photos close to the screen's shape fill it; others sit on a blurred copy of themselves. Each photo is fully loaded before it fades in, so the screen is never blank. With no photos, it shows a pink placeholder with her name. |
| Overlay | Clock and date in IST, synced to server time. "N days until your birthday ❤", the optional countdown ("Goa trip in 8 days"), and the photo's caption and memory date. |
| New message | Polls every 10 s. A delivered, unopened message pauses the slideshow and shows a beating heart: "You have a new message · tap the heart". Tapping opens it in big serif text and plays the voice note. The server records that it was opened, and retries that if the frame is offline. The ✉ button shows older messages. |
| Thinking of you | Holding the heart button for 1 s makes hearts float up and stores a ping. Telegram delivery is still a stub until Phase 3. A short tap shows a hint. Pings sent while offline are queued and sent later. |
| Night mode | Between *Night starts* and *Night ends* (default 23:00–07:00 IST), the slideshow pauses and a "Good night, Ishu ❤" clock shows. Brightness goes down through the Android bridge, or a dark overlay is used without it. A tap wakes the screen for 1 minute. If a message is waiting, the heart still shows at night, a little brighter. |
| Birthday mode | On 16 December (IST), a banner reads "Happy Birthday, Ishu! You're 26 today" and the birthday line turns gold. Confetti plays at midnight or when the page loads, every 20 minutes after that, and whenever she taps the banner. |
| Offline | The last state is kept in localStorage, and a service worker (`/frame-sw.js`) caches the photos and the page itself. An "Offline · tap to connect Wi-Fi" banner appears, and tapping it opens the Android Wi-Fi panel through the bridge. Voice notes are not cached offline. |
| Phone browser | Without the Android app, the first tap switches to full screen, and a wake lock keeps the screen on where the browser supports it. |

## Native bridge contract (Phase 4)

`window.FrameNative` is optional. The page calls:

- `openWifiSettings()`
- `setBrightness(level)`: `0.03` at night, `0.25` at night while a message is waiting, `0.8` in the day
- `getAppVersion()`: sent as the `X-App-Version` header and shown on the dashboard

## Test it (5 minutes)

1. On your phone, open the pairing link above. You should see your photos, the clock, and "16 days until your birthday ❤" (on 30 Nov).
2. On the dashboard, go to Messages and send one **now**. Within about 10 s the frame shows the beating heart. Tap it to open the message; the dashboard should then show it as *Opened*.
3. Hold the heart button for a second. Hearts float up, and the ping appears on the dashboard.
4. Upload a photo. It joins the slideshow within about 10 s.
5. Turn on airplane mode. The offline banner appears and the photos keep rotating. Turn airplane mode off and the banner goes away.
6. To preview night mode, set *Night starts* to a minute ago in Settings. To preview birthday mode, set the birthday to today's date for a moment, then set it back to 2000-12-16.
