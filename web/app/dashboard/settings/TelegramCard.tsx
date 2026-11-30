"use client";

import { useActionState } from "react";
import { connectTelegram, type TelegramState } from "../actions";

type Props = { tokenSet: boolean; chatSet: boolean; secretSet: boolean; webhookUrl: string | null; lastError: string | null };

export default function TelegramCard({ tokenSet, chatSet, secretSet, webhookUrl, lastError }: Props) {
  const [state, action, pending] = useActionState<TelegramState, FormData>(connectTelegram, {});
  const row = (ok: boolean, label: string) => (
    <li>
      {ok ? "✅" : "⬜"} {label}
    </li>
  );
  return (
    <section className="card space-y-3">
      <span className="label">Telegram bot</span>
      <ul className="space-y-1 text-sm">
        {row(tokenSet, "Bot token (TELEGRAM_BOT_TOKEN)")}
        {row(secretSet, "Webhook secret (TELEGRAM_WEBHOOK_SECRET)")}
        {row(!!webhookUrl, webhookUrl ? `Webhook → ${webhookUrl}` : "Webhook connected")}
        {row(chatSet, "Your chat ID (TELEGRAM_ADMIN_CHAT_ID)")}
      </ul>
      {lastError && <p className="text-xs text-amber-700">Telegram's last delivery error: {lastError}</p>}
      <form action={action}>
        <button className="btn" disabled={pending || !tokenSet}>
          {pending ? "Connecting…" : webhookUrl ? "Reconnect Telegram" : "Connect Telegram"}
        </button>
      </form>
      {state.ok && <p className="text-sm text-green-700">{state.ok}</p>}
      {state.error && <p className="text-sm text-red-700">{state.error}</p>}
    </section>
  );
}
