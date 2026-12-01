import "server-only";
import { createHash } from "node:crypto";
import { adminDb } from "@/lib/supabase/admin";

export type Device = { id: string; name: string };

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** The Android app adds this to its WebView user agent. */
export const APP_UA_MARK = "OurLittleWindow/";

/**
 * Resolves `Authorization: Bearer <token>` to a device row, or null.
 * With the "app only" privacy lock on, a valid token from anything but the Tulika OS app is refused too.
 */
export async function authenticateDevice(request: Request): Promise<Device | null> {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S{20,})$/i.exec(header);
  if (!match) return null;

  const db = adminDb();
  const [{ data }, { data: lock }] = await Promise.all([
    db.from("devices").select("id, name").eq("token_hash", hashToken(match[1])).maybeSingle(),
    db.from("settings").select("app_only").eq("id", 1).maybeSingle(),
  ]);
  if (!data) return null;
  if (lock?.app_only && !(request.headers.get("user-agent") ?? "").includes(APP_UA_MARK)) return null;
  return data;
}

export function unauthorized() {
  return Response.json({ error: "unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
}
