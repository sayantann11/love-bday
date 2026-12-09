import "server-only";
import { adminDb } from "@/lib/supabase/admin";
import { frameDay, TIMEZONE } from "@/lib/time";

export type NoteKind = "reason" | "letter" | "morning" | "gift" | "quiz" | "scratch" | "secret" | "question" | "advent" | "bedtime";
export const NOTE_KINDS: NoteKind[] = ["reason", "letter", "morning", "gift", "quiz", "scratch", "secret", "question", "advent", "bedtime"];

export type Note = {
  id: string;
  kind: NoteKind;
  title: string | null;
  body: string;
  options: string[] | null;
  image_path: string | null;
  audio_path: string | null;
  sort_order: number;
  opened_at: string | null;
  shown_on: string | null;
  created_at: string;
};

export const NOTE_COLUMNS = "id, kind, title, body, options, image_path, audio_path, sort_order, opened_at, shown_on, created_at";

export function todayIst(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE }).format(now);
}

/** The frame's date: a day starts at 06:00 IST, so before that it is still yesterday. */
export function frameDayIst(now = new Date()): string {
  return todayIst(frameDay(now));
}

/**
 * Today's good-morning note (or daily question). The first request of the day claims the next unused note;
 * when every note has been used, the least recently shown one comes back.
 */
export async function dailyNote(notes: Note[], kind: "morning" | "question", now = new Date()): Promise<Note | null> {
  const mornings = notes.filter((n) => n.kind === kind);
  if (!mornings.length) return null;
  const today = todayIst(now);
  const already = mornings.find((n) => n.shown_on === today);
  if (already) return already;

  const fresh = mornings.filter((n) => !n.shown_on);
  const pick = fresh.length
    ? fresh[0]
    : [...mornings].sort((a, b) => (a.shown_on! < b.shown_on! ? -1 : a.shown_on! > b.shown_on! ? 1 : 0))[0];
  const { error } = await adminDb().from("notes").update({ shown_on: today }).eq("id", pick.id);
  if (error) console.error(`${kind} claim failed`, error.message);
  return { ...pick, shown_on: today };
}
