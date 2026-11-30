"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { createMessage, type MessageState } from "../actions";
import { uploadDirect } from "@/components/upload";

export default function Composer() {
  const [state, action, pending] = useActionState<MessageState, FormData>(createMessage, {});
  const [when, setWhen] = useState<"now" | "schedule">("now");
  const [audioPath, setAudioPath] = useState("");
  const [audioStatus, setAudioStatus] = useState("");
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) {
      form.current?.reset();
      setAudioPath("");
      setAudioStatus("");
      setWhen("now");
    }
  }, [state]);

  async function onAudio(file: File | undefined) {
    setAudioPath("");
    if (!file) return setAudioStatus("");
    try {
      setAudioStatus("Uploading…");
      setAudioPath(await uploadDirect("audio", file));
      setAudioStatus(`Attached: ${file.name}`);
    } catch (e) {
      setAudioStatus(e instanceof Error ? e.message : "Upload failed");
    }
  }

  return (
    <form ref={form} action={action} className="card space-y-4">
      <div>
        <label className="label" htmlFor="body">New heart message</label>
        <textarea id="body" name="body" rows={5} maxLength={4000} className="input font-serif text-base"
          placeholder="Happy birthday, Ishu…" />
      </div>

      <div>
        <label className="label">Voice note (optional)</label>
        <input type="file" accept="audio/*" onChange={(e) => onAudio(e.target.files?.[0])} className="text-sm" />
        <input type="hidden" name="audio_path" value={audioPath} />
        {audioStatus && <p className="mt-1 text-xs text-stone-500">{audioStatus}</p>}
      </div>

      <div className="flex flex-wrap items-center gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input type="radio" name="when" value="now" checked={when === "now"} onChange={() => setWhen("now")} />
          Send now
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="when" value="schedule" checked={when === "schedule"}
            onChange={() => setWhen("schedule")} />
          Schedule
        </label>
        {when === "schedule" && (
          <span className="flex items-center gap-2">
            <input type="datetime-local" name="send_at" defaultValue="2026-12-16T00:00" className="input w-auto" />
            <span className="text-xs text-stone-500">IST</span>
          </span>
        )}
      </div>

      {state.error && <p className="text-sm text-red-700">{state.error}</p>}
      {state.ok && <p className="text-sm text-green-700">Saved ❤</p>}
      <button className="btn-primary" disabled={pending || audioStatus === "Uploading…"}>
        {pending ? "Saving…" : when === "now" ? "Send to the frame" : "Schedule"}
      </button>
    </form>
  );
}
