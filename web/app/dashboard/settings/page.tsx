import { getSettings } from "@/lib/settings";
import { adminChatId, telegramConfigured, tg, webhookSecret } from "@/lib/telegram";
import SettingsForm from "./SettingsForm";
import TelegramCard from "./TelegramCard";

async function webhookInfo() {
  if (!telegramConfigured()) return { url: null, error: null };
  try {
    const info = await tg<{ url?: string; last_error_message?: string }>("getWebhookInfo");
    return { url: info.url || null, error: info.last_error_message ?? null };
  } catch (e) {
    return { url: null, error: e instanceof Error ? e.message : String(e) };
  }
}

export default async function SettingsPage() {
  const [settings, hook] = await Promise.all([getSettings(), webhookInfo()]);
  return (
    <div className="space-y-6">
      <h1 className="font-serif text-2xl">Settings</h1>
      <SettingsForm settings={settings} />
      <TelegramCard
        tokenSet={telegramConfigured()}
        secretSet={!!webhookSecret()}
        chatSet={!!adminChatId()}
        webhookUrl={hook.url}
        lastError={hook.error}
      />
    </div>
  );
}
