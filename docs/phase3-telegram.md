# Phase 3: Telegram bot

The bot is how you reach the frame from your phone. It only obeys your own chat; anyone else who finds it is silently ignored.

| You send | What happens |
|---|---|
| A photo (with an optional caption) | Goes through the same pipeline as the dashboard (rotated, resized, location stripped) and joins the slideshow. The caption is shown on the frame. |
| Text | Becomes a heart message right away. |
| A voice note (or an mp3/m4a) | Becomes a heart message with your voice. A caption becomes the text. |
| `/status` | Whether the frame is online, if your last message was opened, the next scheduled message, and her last ping. |
| `/schedule 2026-12-16 00:00 Happy birthday ❤` | Sends the message at that time (IST). |
| `/countdown 2026-12-24 Goa trip` · `/countdown off` | Sets or hides the countdown line. |

The bot also messages you when she long-presses the heart ("💗 Ishu is thinking of you") and when she opens one of your messages.

## Setup (once)

1. In Telegram, open **@BotFather**, send `/newbot`, pick a name (e.g. *Our Little Window*) and a username ending in `bot`. BotFather replies with a token like `123456:ABC…`.
2. In Vercel, go to **ishu-turns-26 → Settings → Environment Variables** and add `TELEGRAM_BOT_TOKEN` = that token (Production). `TELEGRAM_WEBHOOK_SECRET` is already set.
3. Redeploy (Deployments → ⋯ → Redeploy), or ask Claude to.
4. Dashboard → **Settings → Telegram bot → Connect Telegram**.
5. Open your bot in Telegram and send it anything. While no admin chat is configured, it replies `Setup mode. Your chat ID is 123456789`.
6. Add `TELEGRAM_ADMIN_CHAT_ID` = that number in Vercel and redeploy. From then on the bot only answers you. Send `/status` to check.

## Security

- Telegram signs every webhook call with `X-Telegram-Bot-Api-Secret-Token`; the route returns `403` without the right secret.
- Updates from any chat other than `TELEGRAM_ADMIN_CHAT_ID` are dropped without a reply.
- The bot token lives only in Vercel. It is never sent to the frame or the Android app.
- If you change the domain or the secret, press **Reconnect Telegram** again.
