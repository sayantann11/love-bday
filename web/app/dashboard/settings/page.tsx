import { getSettings } from "@/lib/settings";
import SettingsForm from "./SettingsForm";

export default async function SettingsPage() {
  const settings = await getSettings();
  return (
    <div className="space-y-6">
      <h1 className="font-serif text-2xl">Settings</h1>
      <SettingsForm settings={settings} />
    </div>
  );
}
