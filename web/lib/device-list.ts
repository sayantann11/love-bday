import "server-only";
import { adminDb } from "@/lib/supabase/admin";
import type { DeviceHealth } from "@/lib/devices";

export type DeviceRow = {
  id: string;
  name: string;
  last_seen_at: string | null;
  app_version: string | null;
  ip: string | null;
  created_at: string;
  health: DeviceHealth | null;
};

/** All paired devices, oldest first. Works before migration 0005 too (health is then null). */
export async function listDevices(): Promise<DeviceRow[]> {
  const db = adminDb();
  const base = "id, name, last_seen_at, app_version, ip, created_at";
  const withHealth = await db.from("devices").select(`${base}, health`).order("created_at");
  if (!withHealth.error) return withHealth.data as DeviceRow[];
  const plain = await db.from("devices").select(base).order("created_at");
  if (plain.error) throw new Error(plain.error.message);
  return plain.data.map((d) => ({ ...d, health: null }));
}
