import { headers } from "next/headers";
import { adminDb } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import { formatIst } from "@/lib/time";
import { removeDevice, setAppOnly } from "./actions";
import PairForm from "./PairForm";

const ONLINE_MS = 90_000;

export default async function DevicesPage() {
  const [settings, devicesRes, h] = await Promise.all([
    getSettings(),
    adminDb().from("devices").select("id, name, last_seen_at, app_version, ip, created_at").order("created_at"),
    headers(),
  ]);
  if (devicesRes.error) throw new Error(devicesRes.error.message);
  const devices = devicesRes.data;
  const site = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host") ?? ""}`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl">Devices and privacy</h1>
        <p className="mt-1 text-sm text-stone-600">
          Photos, messages and surprises only reach a paired device: the website alone shows nothing without a device
          token. The dashboard needs your login. The only public page is the wishes link, which shows no photos.
        </p>
      </div>

      <section className="card space-y-3">
        <span className="label">App only {settings.app_only ? "· on" : "· off"}</span>
        <p className="text-sm text-stone-600">
          {settings.app_only
            ? "Only the Tulika OS app on a paired phone can load the frame. A browser is refused even with a valid token."
            : "Paired browsers (for testing) and the Tulika OS app can both load the frame. Turn this on once the phone is set up."}
        </p>
        <form action={setAppOnly}>
          <input type="hidden" name="on" value={settings.app_only ? "0" : "1"} />
          <button className={settings.app_only ? "btn" : "btn-primary"}>
            {settings.app_only ? "Allow browsers again" : "Turn on app only"}
          </button>
        </form>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-xl">Paired devices</h2>
        <p className="text-sm text-stone-600">
          For the strongest privacy, keep only your phone: pair it with a fresh token below, check it shows up here, then
          remove every other device. A removed device&apos;s token stops working straight away.
        </p>
        {devices.length === 0 && <p className="text-sm text-stone-400">No devices.</p>}
        {devices.map((d) => {
          const online = d.last_seen_at && Date.now() - new Date(d.last_seen_at).getTime() < ONLINE_MS;
          const isApp = (d.app_version ?? "").length > 0 && d.app_version !== "web";
          return (
            <div key={d.id} className="card flex flex-wrap items-center justify-between gap-3 text-sm">
              <div className="space-y-0.5">
                <p className="font-medium">
                  {online ? "🟢" : "⚪"} {d.name}
                </p>
                <p className="text-xs text-stone-500">
                  {d.last_seen_at ? `Last seen ${formatIst(d.last_seen_at)}` : "Never connected"} ·{" "}
                  {isApp ? `Tulika OS app ${d.app_version}` : d.last_seen_at ? "browser" : "not used yet"}
                  {d.ip ? ` · ${d.ip}` : ""} · added {formatIst(d.created_at)}
                </p>
              </div>
              <form action={removeDevice}>
                <input type="hidden" name="id" value={d.id} />
                <button className="btn-danger">Remove</button>
              </form>
            </div>
          );
        })}
      </section>

      <PairForm site={site} />
    </div>
  );
}
