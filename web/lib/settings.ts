import "server-only";
import { adminDb } from "@/lib/supabase/admin";

export type Features = {
  birthday_mode: boolean;
  night_mode: boolean;
  thinking_of_you: boolean;
  countdown: boolean;
  surprise: boolean;
  gift: boolean;
  letters: boolean;
  morning_note: boolean;
  on_this_day: boolean;
  weather: boolean;
  song: boolean;
  hugs: boolean;
  reactions: boolean;
  quiz: boolean;
  game: boolean;
  scratch: boolean;
  timeline: boolean;
  question: boolean;
};

export type SongMode = "off" | "birthday" | "daily";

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
  sender_name: string;
  surprise_audio_path: string | null;
  song_path: string | null;
  song_title: string | null;
  song_mode: SongMode;
  song_time: string;
  weather_city: string | null;
  weather_lat: number | null;
  weather_lon: number | null;
  quiz_reward: string | null;
  updated_at: string;
};

export const SETTINGS_COLUMNS =
  "display_name, birthday_date, countdown_label, countdown_date, slideshow_seconds, night_start, night_end, orientation, image_max_width, image_max_height, features, " +
  "sender_name, surprise_audio_path, song_path, song_title, song_mode, song_time, weather_city, weather_lat, weather_lon, quiz_reward, updated_at";

export async function getSettings(): Promise<Settings> {
  const { data, error } = await adminDb().from("settings").select(SETTINGS_COLUMNS).eq("id", 1).single();
  if (error) throw new Error(`Could not load settings: ${error.message}`);
  return data as unknown as Settings;
}
