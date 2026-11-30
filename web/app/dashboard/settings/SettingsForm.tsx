"use client";

import { useActionState } from "react";
import { saveSettings, type SettingsState } from "../actions";
import type { Settings } from "@/lib/settings";

const FEATURES: { key: keyof Settings["features"]; label: string }[] = [
  { key: "birthday_mode", label: "Birthday mode (confetti on her birthday)" },
  { key: "night_mode", label: "Night mode (dim between night hours)" },
  { key: "thinking_of_you", label: "Thinking-of-you heart button" },
  { key: "countdown", label: "Show countdown line" },
];

export default function SettingsForm({ settings: s }: { settings: Settings }) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(saveSettings, {});
  const hhmm = (t: string) => t.slice(0, 5);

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

      <section className="card space-y-2">
        <span className="label">Features</span>
        {FEATURES.map((f) => (
          <label key={f.key} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name={`f_${f.key}`} defaultChecked={s.features?.[f.key] ?? true} />
            {f.label}
          </label>
        ))}
      </section>

      {state.error && <p className="text-sm text-red-700">{state.error}</p>}
      {state.ok && <p className="text-sm text-green-700">Saved. The frame picks this up within a few seconds.</p>}
      <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Save settings"}</button>
    </form>
  );
}
