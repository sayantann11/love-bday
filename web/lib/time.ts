export const TIMEZONE = "Asia/Kolkata";

/**
 * A "day" on the frame (the birthday countdown, the doors, the surprise) starts at 06:00 IST, when she
 * gets home, not at midnight. Keep in step with DAY_START_MS in public/frame/frame.js.
 */
export const DAY_START_MS = 6 * 3_600_000;

/** `now` moved back so that its IST calendar date is the frame's day. */
export function frameDay(now = new Date()): Date {
  return new Date(now.getTime() - DAY_START_MS);
}

/** "2026-12-16T00:00" typed in the dashboard means IST, not the server's zone. */
export function istLocalToDate(value: string): Date {
  const withSeconds = value.length === 16 ? `${value}:00` : value;
  const date = new Date(`${withSeconds}+05:30`);
  if (Number.isNaN(date.getTime())) throw new Error("Invalid date/time");
  return date;
}

export function formatIst(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: TIMEZONE,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

/** Days from today (IST) until the next occurrence of a yearly date, and the age turned then. */
export function nextBirthday(birthday: string, now = new Date()) {
  const [by, bm, bd] = birthday.split("-").map(Number);
  const todayIst = new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE }).format(now); // YYYY-MM-DD
  const [ty, tm, td] = todayIst.split("-").map(Number);
  const today = Date.UTC(ty, tm - 1, td);
  let year = ty;
  if (Date.UTC(year, bm - 1, bd) < today) year += 1;
  const days = Math.round((Date.UTC(year, bm - 1, bd) - today) / 86_400_000);
  return { days, turning: year - by, isToday: days === 0 };
}

export function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** Whole days from today (IST) until a YYYY-MM-DD date; negative if past. */
export function daysUntil(date: string, now = new Date()): number {
  const [y, m, d] = date.split("-").map(Number);
  const todayIst = new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE }).format(now);
  const [ty, tm, td] = todayIst.split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86_400_000);
}
