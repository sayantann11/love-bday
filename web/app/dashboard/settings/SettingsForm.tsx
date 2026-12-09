"use client";

import { useActionState, useState } from "react";
import { saveSettings, type SettingsState } from "../actions";
import type { Settings } from "@/lib/settings";
import { uploadDirect } from "@/components/upload";

const FEATURES: { key: keyof Settings["features"]; label: string }[] = [
  { key: "birthday_mode", label: "Birthday mode (banner and confetti on her birthday)" },
  { key: "drone", label: "Drone-show portrait that opens her birthday" },
  { key: "surprise", label: "Midnight birthday surprise (countdown, fireworks, reasons)" },
  { key: "gift", label: "Gift to unwrap on her birthday" },
  { key: "night_mode", label: "Night mode (dim between night hours)" },
  { key: "thinking_of_you", label: "Thinking-of-you heart button" },
  { key: "countdown", label: "Show countdown line" },
  { key: "hugs", label: "Live hugs/kisses from Telegram" },
  { key: "reactions", label: "She can react to messages with emoji" },
  { key: "letters", label: "“Open when…” letters" },
  { key: "morning_note", label: "Good-morning note" },
  { key: "on_this_day", label: "“On this day” memories" },
  { key: "weather", label: "Weather and moon" },
  { key: "song", label: "Our song" },
  { key: "quiz", label: "Love quiz" },
  { key: "game", label: "Catch-the-hearts game" },
  { key: "scratch", label: "Scratch cards" },
  { key: "timeline", label: "Our timeline" },
  { key: "question", label: "Daily question" },
  { key: "wishes", label: "Wishes wall from friends and family (on her birthday)" },
  { key: "advent", label: "Birthday-week calendar (one door a day)" },
  { key: "selfie", label: "She can send you a selfie" },
  { key: "bedtime", label: "Bedtime voice notes on the night screen" },
  { key: "videos", label: "Videos in the slideshow" },
];

export default function SettingsForm({ settings: s }: { settings: Settings }) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(saveSettings, {});
  const [songPath, setSongPath] = useState("");
  const [songStatus, setSongStatus] = useState("");
  const [removeSong, setRemoveSong] = useState(false);
  const hhmm = (t: string) => t.slice(0, 5);

  async function onSong(file: File | undefined) {
    setSongPath("");
    if (!file) return setSongStatus("");
    try {
      setSongStatus("Uploading…");
      setSongPath(await uploadDirect("audio", file));
      setSongStatus(`Ready: ${file.name} (press Save)`);
    } catch (e) {
      setSongStatus(e instanceof Error ? e.message : "Upload failed");
    }
  }

  return (
    <form action={action} className="space-y-6">
      <section className="card grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="display_name">Her name on the frame</label>
          <input id="display_name" name="display_name" defaultValue={s.display_name} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="birthday_date">Birthday (date of birth)</label>
          <input id="birthday_date" name="birthday_date" type="date" required defaultValue={s.birthday_date}
            className="input" />
          <p className="mt-1 text-xs text-stone-500">The frame counts down to this and celebrates on the day.</p>
        </div>
        <div>
          <label className="label" htmlFor="sender_name">Your name on the frame</label>
          <input id="sender_name" name="sender_name" defaultValue={s.sender_name} className="input" />
          <p className="mt-1 text-xs text-stone-500">Used in “Sayantan sent you a hug”.</p>
        </div>
        <div>
          <label className="label" htmlFor="weather_city">Her city (weather)</label>
          <input id="weather_city" name="weather_city" defaultValue={s.weather_city ?? ""} placeholder="Bengaluru"
            className="input" />
          <p className="mt-1 text-xs text-stone-500">Leave empty to hide the weather.</p>
        </div>
      </section>

      <section className="card space-y-4">
        <span className="label">Our song</span>
        {s.song_path && !removeSong && (
          <p className="text-sm">
            Current: {s.song_title || "uploaded song"}{" "}
            <button type="button" className="btn ml-2" onClick={() => setRemoveSong(true)}>Remove</button>
          </p>
        )}
        <input type="hidden" name="song_remove" value={removeSong && !songPath ? "1" : ""} />
        <input type="file" accept="audio/*" onChange={(e) => onSong(e.target.files?.[0])} className="text-sm" />
        <input type="hidden" name="song_path" value={songPath} />
        {songStatus && <p className="text-xs text-stone-500">{songStatus}</p>}
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="label" htmlFor="song_title">Song name</label>
            <input id="song_title" name="song_title" defaultValue={s.song_title ?? ""} placeholder="Tum Hi Ho"
              className="input" />
          </div>
          <div>
            <label className="label" htmlFor="song_mode">Plays</label>
            <select id="song_mode" name="song_mode" defaultValue={s.song_mode} className="input">
              <option value="birthday">On her birthday only</option>
              <option value="daily">Every day at a set time</option>
              <option value="off">Never</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="song_time">Time (IST)</label>
            <input id="song_time" name="song_time" type="time" defaultValue={hhmm(s.song_time)} className="input" />
          </div>
        </div>
        <p className="text-xs text-stone-500">
          On her birthday it also plays right after the birthday surprise. She can tap ♪ to stop it.
        </p>
      </section>

      <section className="card">
        <label className="label" htmlFor="quiz_reward">Love-quiz reward (shown when she gets every answer right)</label>
        <textarea id="quiz_reward" name="quiz_reward" rows={2} defaultValue={s.quiz_reward ?? ""} className="input"
          placeholder="You know me best. Claim one forehead kiss, redeemable anytime 💋" />
      </section>

      <section className="card grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="countdown_label">Extra countdown label</label>
          <input id="countdown_label" name="countdown_label" defaultValue={s.countdown_label ?? ""}
            placeholder="Goa trip" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="countdown_date">Countdown date</label>
          <input id="countdown_date" name="countdown_date" type="date" defaultValue={s.countdown_date ?? ""}
            className="input" />
        </div>
      </section>

      <section className="card grid gap-4 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor="slideshow_seconds">Seconds per photo</label>
          <input id="slideshow_seconds" name="slideshow_seconds" type="number" min={3} max={300}
            defaultValue={s.slideshow_seconds} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="night_start">Night starts</label>
          <input id="night_start" name="night_start" type="time" defaultValue={hhmm(s.night_start)} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="night_end">Night ends</label>
          <input id="night_end" name="night_end" type="time" defaultValue={hhmm(s.night_end)} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="orientation">Orientation</label>
          <select id="orientation" name="orientation" defaultValue={s.orientation} className="input">
            <option value="portrait">Portrait</option>
            <option value="landscape">Landscape</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="image_max_width">Max photo width</label>
          <input id="image_max_width" name="image_max_width" type="number" min={320} max={4096}
            defaultValue={s.image_max_width} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="image_max_height">Max photo height</label>
          <input id="image_max_height" name="image_max_height" type="number" min={320} max={4096}
            defaultValue={s.image_max_height} className="input" />
        </div>
      </section>

      <section className="card grid gap-2 sm:grid-cols-2">
        <span className="label sm:col-span-2">Features</span>
        {FEATURES.map((f) => (
          <label key={f.key} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name={`f_${f.key}`} defaultChecked={s.features?.[f.key] ?? true} />
            {f.label}
          </label>
        ))}
      </section>

      {state.error && <p className="text-sm text-red-700">{state.error}</p>}
      {state.ok && <p className="text-sm text-green-700">Saved. The frame picks this up within a few seconds.</p>}
      <button className="btn-primary" disabled={pending || songStatus === "Uploading…"}>{pending ? "Saving…" : "Save settings"}</button>
    </form>
  );
}
