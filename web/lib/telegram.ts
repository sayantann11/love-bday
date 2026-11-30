import "server-only";

/**
 * Phase 1 stub: logs instead of sending. Phase 3 replaces the body with a
 * Bot API sendMessage call to TELEGRAM_ADMIN_CHAT_ID.
 */
export async function notifyAdmin(text: string): Promise<{ sent: boolean }> {
  console.info(`[telegram stub] would send: ${text}`);
  return { sent: false };
}
