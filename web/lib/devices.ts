/** The frame polls every 10 s (15-60 s while failing), so 90 s without a poll means offline. */
export const ONLINE_MS = 90_000;
/** Long enough offline to warn about on the overview. */
export const OFFLINE_WARN_MS = 10 * 60_000;

export type DeviceHealth = {
  up?: number; // minutes since the page last loaded
  errs?: number; // script errors since then
  err?: string | null;
  errAt?: string | null;
  fails?: number; // failed polls since then
  out?: number; // actions waiting to be sent
  scr?: string; // "360x740@2"
  ph?: number; // photos the frame has
  q?: number | null; // drone-show quality step it last used (0 = full)
};

export function isOnline(lastSeen: string | null | undefined, now = Date.now()): boolean {
  return !!lastSeen && now - new Date(lastSeen).getTime() < ONLINE_MS;
}

/** Reads the X-Frame-Health header. Never throws: a bad header is just ignored. */
export function parseHealth(header: string | null): DeviceHealth | null {
  if (!header || header.length > 2000) return null;
  try {
    const raw = JSON.parse(decodeURIComponent(header)) as Record<string, unknown>;
    const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : undefined);
    const str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : null);
    return {
      up: num(raw.up),
      errs: num(raw.errs),
      err: str(raw.err, 200),
      errAt: str(raw.errAt, 40),
      fails: num(raw.fails),
      out: num(raw.out),
      scr: str(raw.scr, 30) ?? undefined,
      ph: num(raw.ph),
      q: num(raw.q) ?? null,
    };
  } catch {
    return null;
  }
}

export function formatUptime(minutes: number | undefined): string {
  if (minutes == null) return "";
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  return h < 48 ? `${h} h ${minutes % 60} min` : `${Math.floor(h / 24)} days ${h % 24} h`;
}

export function formatAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "never";
  const min = Math.round((now - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  return h < 48 ? `${h} h ago` : `${Math.floor(h / 24)} days ago`;
}
