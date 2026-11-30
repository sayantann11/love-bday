import Link from "next/link";
import { adminDb } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import { formatIst, nextBirthday, ordinal } from "@/lib/time";

const ONLINE_WINDOW_MS = 60_000;

export default async function Overview() {
  const db = adminDb();
  const [settings, devices, pings, photoCount, unopened] = await Promise.all([
    getSettings(),
    db.from("devices").select("id, name, last_seen_at, app_version").order("created_at"),
    db.from("pings").select("id, kind, created_at").order("created_at", { ascending: false }).limit(10),
    db.from("photos").select("id", { count: "exact", head: true }).eq("active", true),
    db.from("messages").select("id", { count: "exact", head: true }).is("opened_at", null),
  ]);
  const bday = nextBirthday(settings.birthday_date);

  return (
    <div className="space-y-6">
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
        {(devices.data ?? []).length === 0 && (
          <p className="text-sm text-stone-500">No device registered yet. Run <code>npm run device-token</code>.</p>
        )}
        <ul className="space-y-1 text-sm">
          {(devices.data ?? []).map((d) => {
            const online = d.last_seen_at && Date.now() - new Date(d.last_seen_at).getTime() < ONLINE_WINDOW_MS;
            return (
              <li key={d.id} className="flex flex-wrap justify-between gap-2">
                <span>
                  <span className={online ? "text-green-600" : "text-stone-400"}>●</span> {d.name}
                  {d.app_version && <span className="text-stone-400"> · v{d.app_version}</span>}
                </span>
                <span className="text-stone-500">last seen {formatIst(d.last_seen_at)}</span>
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
