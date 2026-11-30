"use server";

import { redirect } from "next/navigation";
import { authClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";

export type LoginState = { error?: string };

export async function signIn(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");

  // Refuse before even talking to Supabase if it isn't the allowlisted admin.
  if (email !== env.adminEmail) return { error: "This dashboard is private." };

  const supabase = await authClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: "Wrong email or password." };
  redirect("/dashboard");
}

export async function signOut() {
  const supabase = await authClient();
  await supabase.auth.signOut();
  redirect("/login");
}
