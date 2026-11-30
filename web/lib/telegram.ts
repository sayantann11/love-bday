import "server-only";

const API = process.env.TELEGRAM_API_BASE || "https://api.telegram.org";

function botToken(): string | null {
  return process.env.TELEGRAM_BOT_TOKEN?.trim() || null;
}

export function adminChatId(): string | null {
  return process.env.TELEGRAM_ADMIN_CHAT_ID?.trim() || null;
}

export function webhookSecret(): string | null {
  return process.env.TELEGRAM_WEBHOOK_SECRET?.trim() || null;
}

export function telegramConfigured(): boolean {
  return !!botToken();
}

/** Calls a Bot API method. Throws with Telegram's description on failure. */
export async function tg<T = unknown>(method: string, body: Record<string, unknown> = {}): Promise<T> {
  const token = botToken();
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not set");
  const res = await fetch(`${API}/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string };
  if (!data.ok) throw new Error(`Telegram ${method} failed: ${data.description ?? res.status}`);
  return data.result as T;
}

export async function sendMessage(chatId: string | number, text: string): Promise<void> {
  await tg("sendMessage", { chat_id: chatId, text, disable_web_page_preview: true });
}

/** Downloads a file the bot received (Bot API limit: 20 MB). */
export async function downloadFile(fileId: string): Promise<{ data: Buffer; path: string }> {
  const file = await tg<{ file_path?: string }>("getFile", { file_id: fileId });
  if (!file.file_path) throw new Error("Telegram returned no file path");
  const res = await fetch(`${API}/file/bot${botToken()}/${file.file_path}`, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  return { data: Buffer.from(await res.arrayBuffer()), path: file.file_path };
}

/** Messages you. Never throws: the frame must not fail because Telegram is down or not set up. */
export async function notifyAdmin(text: string): Promise<{ sent: boolean }> {
  const chat = adminChatId();
  if (!botToken() || !chat) {
    console.info(`[telegram not configured] ${text}`);
    return { sent: false };
  }
  try {
    await sendMessage(chat, text);
    return { sent: true };
  } catch (e) {
    console.error("notifyAdmin failed", e);
    return { sent: false };
  }
}
