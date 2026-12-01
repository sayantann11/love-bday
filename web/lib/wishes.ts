import "server-only";
import { timingSafeEqual } from "node:crypto";
import { adminDb } from "@/lib/supabase/admin";

export const WISH_LIMIT = 300;
export const WISH_AUDIO = /^wishes\/audio\/[0-9a-f-]{36}\.(webm|ogg|m4a|mp4|mp3|aac|wav)$/;

export type WishGate = { ok: true; name: string; sender: string } | { ok: false; reason: "bad" | "closed" };

/** Checks a share-link code. Constant-time compare; never reveals the real code. */
export async function checkWishCode(code: string): Promise<WishGate> {
  if (!/^[0-9a-f]{12,64}$/.test(code)) return { ok: false, reason: "bad" };
  const { data } = await adminDb()
    .from("settings")
    .select("wish_code, wishes_open, display_name, sender_name")
    .eq("id", 1)
    .maybeSingle();
  if (!data) return { ok: false, reason: "bad" };
  const a = Buffer.from(String(data.wish_code));
  const b = Buffer.from(code);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, reason: "bad" };
  if (!data.wishes_open) return { ok: false, reason: "closed" };
  return { ok: true, name: data.display_name, sender: data.sender_name };
}
