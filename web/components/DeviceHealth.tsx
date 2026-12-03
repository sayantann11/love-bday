import { formatAgo, formatUptime, type DeviceHealth } from "@/lib/devices";

const QUALITY = ["full quality", "lighter (phone was slow)", "lightest (phone was very slow)"];

/** One line of how the frame is doing, from the health report it sends with every poll. */
export default function DeviceHealthLine({ health }: { health: DeviceHealth | null }) {
  if (!health) return null;
  const parts: string[] = [];
  if (health.up != null) parts.push(`running ${formatUptime(health.up)} since its last refresh`);
  if (health.ph != null) parts.push(`${health.ph} photos`);
  if (health.scr) parts.push(`screen ${health.scr}`);
  if (health.out) parts.push(`${health.out} taps waiting to send`);
  if (health.fails) parts.push(`${health.fails} failed checks`);
  if (health.q != null) parts.push(`drone show ran at ${QUALITY[health.q] ?? `step ${health.q}`}`);
  return (
    <div className="space-y-0.5 text-xs text-stone-500">
      {parts.length > 0 && <p>{parts.join(" · ")}</p>}
      {health.err ? (
        <p className="text-amber-700">
          Last frame error {formatAgo(health.errAt)}: <code className="break-all">{health.err}</code>
          {health.errs && health.errs > 1 ? ` (${health.errs} since its last refresh)` : ""}
        </p>
      ) : (
        <p className="text-green-700">No errors since its last refresh</p>
      )}
    </div>
  );
}
