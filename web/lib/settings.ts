import "server-only";
import { adminDb } from "@/lib/supabase/admin";

export type Features = {
  birthday_mode: boolean;
  night_mode: boolean;
  thinking_of_you: boolean;
  countdown: boolean;
};

export type Settings = {
  display_name: string;
  birthday_date: string;
  countdown_label: string | null;
  countdown_date: string | null;
  slideshow_seconds: number;
  night_start: string;
  night_end: string;
  orientation: "portrait" | "landscape";
  image_max_width: number;
  image_max_height: number;
  features: Features;
  updated_at: string;
};

export const SETTINGS_COLUMNS =
  "display_name, birthday_date, countdown_label, countdown_date, slideshow_seconds, night_start, night_end, orientation, image_max_width, image_max_height, features, updated_at";

export async function getSettings(): Promise<Settings> {
  const { data, error } = await adminDb().from("settings").select(SETTINGS_COLUMNS).eq("id", 1).single();
  if (error) throw new Error(`Could not load settings: ${error.message}`);
  return data as Settings;
}
