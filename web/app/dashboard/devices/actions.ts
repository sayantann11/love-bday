"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { hashToken } from "@/lib/device-auth";

export type PairState = { token?: string; name?: string; error?: string };

/** Creates a device and returns its token once. Only the hash is stored. */
export async function pairDevice(_prev: PairState, form: FormData): Promise<PairState> {
  await requireAdmin();
  const name = String(form.get("name") ?? "").trim().slice(0, 60) || "Frame";
  const token = randomBytes(32).toString("base64url");
  const { error } = await adminDb().from("devices").insert({ name, token_hash: hashToken(token) });
  if (error) return { error: error.message };
  revalidatePath("/dashboard/devices");
  return { token, name };
}

/** Removes a device: its token stops working immediately. */
export async function removeDevice(form: FormData) {
  await requireAdmin();
  const { error } = await adminDb().from("devices").delete().eq("id", String(form.get("id")));
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/devices");
}

export async function setAppOnly(form: FormData) {
  await requireAdmin();
  const { error } = await adminDb()
    .from("settings")
    .update({ app_only: form.get("on") === "1", updated_at: new Date().toISOString() })
    .eq("id", 1);
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/devices");
}
