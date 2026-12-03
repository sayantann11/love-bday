import { authenticateDevice, unauthorized } from "@/lib/device-auth";
import { adminDb } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The drone-show photo (a small data URL) and the name written under it. The frame caches it. */
export async function GET(request: Request) {
  const device = await authenticateDevice(request);
  if (!device) return unauthorized();
  const { data, error } = await adminDb().from("drone_show").select("photo, name, updated_at").eq("id", 1).maybeSingle();
  if (error) throw error;
  return Response.json(
    { photo: data?.photo ?? null, name: data?.name ?? "", v: data?.updated_at ?? null },
    { headers: { "Cache-Control": "no-store" } },
  );
}
