"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { addNote, saveDrone, saveGift, saveReasons, saveSurpriseAudio, type FormState } from "./surprise-actions";
import { uploadDirect } from "@/components/upload";

function Status({ state }: { state: FormState }) {
  if (state.error) return <p className="text-sm text-red-700">{state.error}</p>;
  if (state.ok) return <p className="text-sm text-green-700">{state.ok}</p>;
  return null;
}

/** File input that uploads straight to storage and puts the path in a hidden field. */
function Upload({ kind, name, label, accept, onBusy }: {
  kind: "photo" | "audio";
  name: string;
  label: string;
  accept: string;
  onBusy: (busy: boolean) => void;
}) {
  const [path, setPath] = useState("");
  const [status, setStatus] = useState("");
  async function pick(file: File | undefined) {
    setPath("");
    if (!file) return setStatus("");
    try {
      onBusy(true);
      setStatus("Uploading…");
      setPath(await uploadDirect(kind, file));
      setStatus(`Attached: ${file.name}`);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Upload failed");
    } finally {
      onBusy(false);
    }
  }
  return (
    <div>
      <label className="label">{label}</label>
      <input type="file" accept={accept} onChange={(e) => pick(e.target.files?.[0])} className="text-sm" />
      <input type="hidden" name={name} value={path} />
      {status && <p className="mt-1 text-xs text-stone-500">{status}</p>}
    </div>
  );
}

export function ReasonsForm({ reasons }: { reasons: string[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveReasons, {});
  const [count, setCount] = useState(reasons.length);
  return (
    <form action={action} className="card space-y-3">
      <div className="flex items-baseline justify-between">
        <label className="label" htmlFor="reasons">Reasons I love you (one per line)</label>
        <span className={`text-xs ${count >= 26 ? "text-green-700" : "text-stone-500"}`}>{count} / 26</span>
      </div>
      <textarea id="reasons" name="reasons" rows={14} defaultValue={reasons.join("\n")} className="input font-serif text-base"
        placeholder={"The way you laugh at your own jokes\nHow you hold my hand in crowds\n…"}
        onChange={(e) => setCount(e.target.value.split("\n").filter((l) => l.trim()).length)} />
      <p className="text-xs text-stone-500">
        After the 6 AM countdown, each reason shows over one of your photos for 7 seconds. 26 for her 26th, but any number works.
      </p>
      <Status state={state} />
      <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Save reasons"}</button>
    </form>
  );
}

export function SurpriseVoiceForm({ current }: { current: string | null }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveSurpriseAudio, {});
  const [busy, setBusy] = useState(false);
  return (
    <form action={action} className="card space-y-3">
      <span className="label">Midnight voice note</span>
      <p className="text-sm text-stone-600">Plays the moment the clock hits 06:00 on her birthday, with the fireworks.</p>
      {current && <audio controls preload="none" src={current} className="w-full" />}
      <Upload kind="audio" name="audio_path" label={current ? "Replace with" : "Voice note"} accept="audio/*" onBusy={setBusy} />
      <Status state={state} />
      <div className="flex gap-2">
        <button className="btn-primary" disabled={pending || busy}>Save</button>
        {current && <button className="btn" name="clear" value="1" disabled={pending}>Remove</button>}
      </div>
    </form>
  );
}

export function GiftForm({ gift }: {
  gift: { title: string | null; body: string; image_url: string | null; opened_at: string | null } | null;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveGift, {});
  const [busy, setBusy] = useState(false);
  return (
    <form action={action} className="card space-y-3">
      <span className="label">The gift she unwraps</span>
      <p className="text-sm text-stone-600">
        On her birthday a wrapped box appears. She taps it, the paper tears open, and this card is inside.
      </p>
      <input name="title" defaultValue={gift?.title ?? ""} placeholder="A little something for you" className="input" />
      <textarea name="body" rows={4} defaultValue={gift?.body ?? ""} className="input font-serif text-base"
        placeholder="This voucher is good for one dinner date, my treat, anywhere you want ❤" />
      {gift?.image_url && (
        <label className="flex items-center gap-3 text-sm">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={gift.image_url} alt="" className="h-16 w-16 rounded object-cover" />
          <input type="checkbox" name="keep_image" value="1" defaultChecked /> Keep this photo
        </label>
      )}
      <Upload kind="photo" name="image" label="Photo inside the gift (optional)" accept="image/*" onBusy={setBusy} />
      <Status state={state} />
      <button className="btn-primary" disabled={pending || busy}>{pending ? "Wrapping…" : gift ? "Update gift" : "Wrap gift"}</button>
    </form>
  );
}

type Kind = "letter" | "morning" | "quiz" | "scratch" | "secret" | "question" | "advent" | "bedtime";

const COPY: Record<Kind, { title?: string; titlePh?: string; body: string; bodyPh: string; image?: boolean; audio?: boolean; button: string }> = {
  letter: { title: "Envelope says", titlePh: "Open when you miss me", body: "Letter", bodyPh: "My love, if you're reading this…", image: true, audio: true, button: "Seal letter" },
  morning: { body: "Good-morning notes (one per line)", bodyPh: "Good morning, sunshine ☀\nYou're going to crush today", button: "Add notes" },
  quiz: { title: "Question", titlePh: "Where did we first meet?", body: "", bodyPh: "", button: "Add question" },
  scratch: { title: "Card label (optional)", titlePh: "Scratch me 💋", body: "Hidden message", bodyPh: "Coupon: one free hug, no expiry", image: true, button: "Add card" },
  secret: { body: "Secret notes (one per line)", bodyPh: "You're my favourite notification\nI still get butterflies", button: "Add secrets" },
  question: { body: "Questions (one per line, one per day)", bodyPh: "What made you smile today?\nWhat should we do this weekend?", button: "Add questions" },
  advent: { title: "Door label (optional)", titlePh: "A memory from our first trip", body: "Behind the door", bodyPh: "Remember this day? ❤", image: true, audio: true, button: "Save door" },
  bedtime: { title: "Name (optional)", titlePh: "Goodnight story", body: "", bodyPh: "", audio: true, button: "Add voice note" },
};

export function NoteForm({ kind, date }: { kind: Kind; date?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addNote, {});
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const c = COPY[kind];
  useEffect(() => { if (state.ok) form.current?.reset(); }, [state]);
  return (
    <form ref={form} action={action} className="space-y-3">
      <input type="hidden" name="kind" value={kind} />
      {date && <input type="hidden" name="date" value={date} />}
      {c.title && (
        <div>
          <label className="label">{c.title}</label>
          <input name="title" placeholder={c.titlePh} className="input" />
        </div>
      )}
      {kind === "quiz" ? (
        <div>
          <label className="label">Answers: the right one first, then up to 3 wrong ones (one per line)</label>
          <textarea name="options" rows={4} className="input" placeholder={"Cafe Coffee Day\nThe metro\nCollege library"} />
          <p className="mt-1 text-xs text-stone-500">The frame shuffles them.</p>
        </div>
      ) : !c.body ? null : (
        <div>
          <label className="label">{c.body}</label>
          <textarea name="body" rows={kind === "letter" ? 6 : 4} className="input font-serif text-base" placeholder={c.bodyPh} />
        </div>
      )}
      {c.image && <Upload kind="photo" name="image" label="Photo (optional)" accept="image/*" onBusy={setBusy} />}
      {c.audio && <Upload kind="audio" name="audio_path" label={kind === "bedtime" ? "Voice note" : "Voice note (optional)"} accept="audio/*" onBusy={setBusy} />}
      <Status state={state} />
      <button className="btn-primary" disabled={pending || busy}>{pending ? "Saving…" : c.button}</button>
    </form>
  );
}

/** Shrinks a photo to at most 480 px wide in the browser (keeping transparency) and returns a data URL. */
async function shrinkPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, fail) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => fail(new Error("Couldn't read that image."));
      i.src = url;
    });
    const k = Math.min(1, 480 / img.naturalWidth);
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * k);
    c.height = Math.round(img.naturalHeight * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    const webp = c.toDataURL("image/webp", 0.88);
    return webp.startsWith("data:image/webp") ? webp : c.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function DroneForm({ photo, name }: { photo: string | null; name: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveDrone, {});
  const [next, setNext] = useState("");
  const [status, setStatus] = useState("");
  async function pick(file: File | undefined) {
    setNext("");
    if (!file) return setStatus("");
    try {
      setStatus("Preparing…");
      setNext(await shrinkPhoto(file));
      setStatus("");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "That photo didn't work.");
    }
  }
  const shown = next || photo;
  return (
    <form action={action} className="card space-y-3">
      <span className="label">Drone-show portrait</span>
      <p className="text-sm text-stone-600">
        The first thing she sees at 6 AM on her birthday: drones rise over a city skyline, swirl into a globe, then form her face with
        her name underneath and fireworks around it. Then the fireworks, your voice note, the reasons, the gift and the
        wishes follow. A head-and-shoulders photo works best; a cut-out (transparent background) works best of all.
        Preview with <code>?demo=drone</code>.
      </p>
      {shown && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={shown} alt="" className="h-40 rounded-lg bg-stone-800 object-contain p-1" />
      )}
      <div>
        <label className="label">{photo ? "Replace photo" : "Photo"}</label>
        <input type="file" accept="image/*" onChange={(e) => pick(e.target.files?.[0])} className="text-sm" />
        <input type="hidden" name="photo" value={next} />
        {status && <p className="mt-1 text-xs text-stone-500">{status}</p>}
      </div>
      <div>
        <label className="label" htmlFor="drone_name">Name written in drones</label>
        <input id="drone_name" name="name" defaultValue={name} maxLength={24} className="input uppercase" placeholder="ISHU" />
        <p className="mt-1 text-xs text-stone-500">Letters, numbers, - ! . and ♥. Leave empty for no name.</p>
      </div>
      <Status state={state} />
      <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
    </form>
  );
}
