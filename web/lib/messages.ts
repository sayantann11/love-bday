import "server-only";
import { adminDb } from "@/lib/supabase/admin";

export async function insertMessage(m: {
  body: string;
  audioPath?: string | null;
  sendAt?: Date;
  source: "dashboard" | "telegram";
}): Promise<{ id: string; send_at: string }> {
  const { data, error } = await adminDb()
    .from("messages")
    .insert({
      body: m.body,
      audio_path: m.audioPath ?? null,
      send_at: (m.sendAt ?? new Date()).toISOString(),
      source: m.source,
    })
    .select("id, send_at")
    .single();
  if (error) throw new Error(error.message);
  return data;
}
