import "server-only";
import { createHash } from "node:crypto";
import { adminDb } from "@/lib/supabase/admin";

export type Device = { id: string; name: string };

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Resolves `Authorization: Bearer <token>` to a device row, or null. */
export async function authenticateDevice(request: Request): Promise<Device | null> {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S{20,})$/i.exec(header);
  if (!match) return null;

  const { data } = await adminDb()
    .from("devices")
    .select("id, name")
    .eq("token_hash", hashToken(match[1]))
    .maybeSingle();
  return data ?? null;
}

export function unauthorized() {
  return Response.json({ error: "unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
}
