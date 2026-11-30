import "server-only";
import { redirect } from "next/navigation";
import { authClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";

export async function currentAdmin() {
  const supabase = await authClient();
  const { data } = await supabase.auth.getUser();
  const email = data.user?.email?.toLowerCase();
  if (!data.user || email !== env.adminEmail) return null;
  return data.user;
}

/** For pages and server actions: redirect to /login unless the allowlisted admin. */
export async function requireAdmin() {
  const user = await currentAdmin();
  if (!user) redirect("/login");
  return user;
}
