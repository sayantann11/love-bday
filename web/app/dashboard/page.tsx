import Link from "next/link";
import { adminDb } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import { formatIst, nextBirthday, ordinal } from "@/lib/time";
import { listDevices } from "@/lib/device-list";
import { formatAgo, isOnline, OFFLINE_WARN_MS } from "@/lib/devices";
import DeviceHealthLine from "@/components/DeviceHealth";

export default async function Overview() {
  const db = adminDb();
  const [settings, devices, pings, photoCount, unopened] = await Promise.all([
    getSettings(),
    listDevices(),
    db.from("pings").select("id, kind, created_at").order("created_at", { ascending: false }).limit(10),
    db.from("photos").select("id", { count: "exact", head: true }).eq("active", true),
    db.from("messages").select("id", { count: "exact", head: true }).is("opened_at", null),
  ]);
  const bday = nextBirthday(settings.birthday_date);
  // The app is what sits on her desk; browsers are only for testing.
  const apps = devices.filter((d) => d.app_version && d.app_version !== "web");
  const frame = (apps.length ? apps : devices).reduce<(typeof devices)[number] | null>(
    (a, d) => (!a || (d.last_seen_at ?? "") > (a.last_seen_at ?? "") ? d : a),
    null,
  );
  const frameDown = frame && (!frame.last_seen_at || Date.now() - new Date(frame.last_seen_at).getTime() > OFFLINE_WARN_MS);

  return (
    <div className="space-y-6">
      {frameDown && frame && (
        <section className="card border-amber-300 bg-amber-50 text-sm">
          <p className="font-medium text-amber-900">
            {frame.name} hasn&apos;t checked in {frame.last_seen_at ? `since ${formatAgo(frame.last_seen_at)}` : "yet"}.
          </p>
          <p className="mt-1 text-amber-800">
            It keeps showing the photos it already has. Check that the phone is plugged in and on Wi-Fi; if the
            screen is stuck, hold the top-left corner for 5 seconds, enter the PIN and choose “Reload the frame”.
          </p>
        </section>
      )}
      <section className="card bg-gradient-to-br from-rose-50 to-amber-50">
        <p className="font-serif text-2xl text-rose-ink">
          {bday.isToday
            ? `Today is ${settings.display_name}'s ${ordinal(bday.turning)} birthday 🎂`
            : `${bday.days} day${bday.days === 1 ? "" : "s"} until ${settings.display_name} turns ${bday.turning}`}
        </p>
        <p className="mt-1 text-sm text-stone-600">
          {photoCount.count ?? 0} photos on the frame · {unopened.count ?? 0} unopened/scheduled messages ·{" "}
          <Link href="/dashboard/messages" className="underline">write one</Link>
        </p>
      </section>

      <section className="card">
        <h2 className="label">Frame</h2>
        {devices.length === 0 && (
          <p className="text-sm text-stone-500">
            No device paired yet. <Link href="/dashboard/devices" className="underline">Pair one</Link>.
          </p>
        )}
        <ul className="space-y-2 text-sm">
          {devices.map((d) => {
            const online = isOnline(d.last_seen_at);
            return (
              <li key={d.id} className="space-y-0.5">
                <div className="flex flex-wrap justify-between gap-2">
                  <span>
                    <span className={online ? "text-green-600" : "text-stone-400"}>●</span> {d.name}
                    {d.app_version && <span className="text-stone-400"> · v{d.app_version}</span>}
                  </span>
                  <span className="text-stone-500">last seen {formatIst(d.last_seen_at)}</span>
                </div>
                {online && <DeviceHealthLine health={d.health} />}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card">
        <h2 className="label">Her pings</h2>
        {(pings.data ?? []).length === 0 && <p className="text-sm text-stone-500">None yet.</p>}
        <ul className="space-y-1 text-sm">
          {(pings.data ?? []).map((p) => (
            <li key={p.id} className="flex justify-between">
              <span>{p.kind === "thinking_of_you" ? "Thinking of you ❤" : "Reaction"}</span>
              <span className="text-stone-500">{formatIst(p.created_at)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
