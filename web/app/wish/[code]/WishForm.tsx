"use client";

import { useEffect, useRef, useState } from "react";
import { startWishUpload, submitWish } from "../actions";

const MAX_RECORD_S = 120;

/** Shrinks a photo in the browser before upload (also turns iPhone HEIC into JPEG where Safari can read it). */
async function shrink(file: File): Promise<Blob> {
  try {
    const url = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const scale = Math.min(1, 1920 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.88));
    return blob ?? file;
  } catch {
    return file;
  }
}

async function put(code: string, kind: "photo" | "audio", blob: Blob): Promise<string> {
  const type = (blob.type || (kind === "photo" ? "image/jpeg" : "audio/webm")).split(";")[0];
  const target = await startWishUpload(code, kind, type);
  const res = await fetch(target.signedUrl, { method: "PUT", headers: { "content-type": type, "x-upsert": "false" }, body: blob });
  if (!res.ok) throw new Error("Upload failed, please try again.");
  return target.path;
}

export default function WishForm({ code, name }: { code: string; name: string }) {
  const [from, setFrom] = useState("");
  const [body, setBody] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [voice, setVoice] = useState<Blob | null>(null);
  const [voiceUrl, setVoiceUrl] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const rec = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const honeypot = useRef<HTMLInputElement>(null);
  const [canRecord, setCanRecord] = useState(false);

  useEffect(() => {
    setCanRecord(typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, []);

  function pickPhoto(f: File | null) {
    setPhoto(f);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(f ? URL.createObjectURL(f) : null);
  }

  function setVoiceBlob(b: Blob | null) {
    setVoice(b);
    if (voiceUrl) URL.revokeObjectURL(voiceUrl);
    setVoiceUrl(b ? URL.createObjectURL(b) : null);
  }

  async function startRecording() {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported?.(t));
      const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      const chunks: BlobPart[] = [];
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setVoiceBlob(new Blob(chunks, { type: (r.mimeType || "audio/webm").split(";")[0] }));
        setRecording(false);
        if (timer.current) clearInterval(timer.current);
      };
      r.start();
      rec.current = r;
      setRecording(true);
      setSeconds(0);
      timer.current = setInterval(() => {
        setSeconds((s) => {
          if (s + 1 >= MAX_RECORD_S) rec.current?.stop();
          return s + 1;
        });
      }, 1000);
    } catch {
      setError("Couldn't use the microphone. You can upload a voice note file instead.");
    }
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!from.trim()) return setError("Please add your name.");
    if (!body.trim() && !photo && !voice) return setError("Write a message, or add a photo or voice note.");
    if (voice && voice.size > 15_000_000) return setError("That voice note is too long. Keep it under 2 minutes.");
    setBusy(true);
    try {
      const photoPath = photo ? await put(code, "photo", await shrink(photo)) : null;
      const audioPath = voice ? await put(code, "audio", voice) : null;
      const res = await submitWish(code, { name: from, body, photoPath, audioPath, website: honeypot.current?.value });
      if (res.ok) setDone(true);
      else setError(res.error);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong, please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="card text-center">
        <div className="text-4xl">💖</div>
        <p className="mt-3 font-serif text-xl text-rose-ink">Thank you!</p>
        <p className="mt-2 text-sm text-stone-600">Your wish will appear on {name}&apos;s frame on her birthday.</p>
      </div>
    );
  }

  return (
    <form onSubmit={send} className="card space-y-4">
      <div>
        <label className="label" htmlFor="from">Your name</label>
        <input id="from" className="input" maxLength={60} value={from} onChange={(e) => setFrom(e.target.value)} placeholder="e.g. Priya (college friend)" />
      </div>
      <div>
        <label className="label" htmlFor="body">Your wish</label>
        <textarea id="body" className="input" rows={5} maxLength={1500} value={body} onChange={(e) => setBody(e.target.value)} placeholder={`Happy birthday, ${name}!`} />
      </div>
      <div>
        <label className="label" htmlFor="photo">A photo with {name} (optional)</label>
        <input id="photo" type="file" accept="image/*" onChange={(e) => pickPhoto(e.target.files?.[0] ?? null)}
          className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-rose-100 file:px-3 file:py-2 file:text-rose-ink" />
        {preview && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="" className="mt-2 max-h-56 rounded-lg" />
        )}
      </div>
      <div>
        <label className="label">A voice note (optional)</label>
        {!recording && !voice && (
          <div className="flex flex-wrap items-center gap-2">
            {canRecord && (
              <button type="button" className="btn" onClick={startRecording}>🎙 Record</button>
            )}
            <label className="btn cursor-pointer">
              Upload a file
              <input type="file" accept="audio/*" className="hidden" onChange={(e) => setVoiceBlob(e.target.files?.[0] ?? null)} />
            </label>
          </div>
        )}
        {recording && (
          <div className="flex items-center gap-3">
            <span className="text-sm text-red-700">● Recording {seconds}s</span>
            <button type="button" className="btn" onClick={() => rec.current?.stop()}>Stop</button>
          </div>
        )}
        {voice && voiceUrl && (
          <div className="flex flex-wrap items-center gap-2">
            <audio src={voiceUrl} controls className="h-10" />
            <button type="button" className="btn" onClick={() => setVoiceBlob(null)}>Remove</button>
          </div>
        )}
      </div>
      <input ref={honeypot} name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
      {error && <p className="text-sm text-red-700">{error}</p>}
      <button className="btn-primary w-full" disabled={busy || recording}>{busy ? "Sending…" : "Send my wish ❤"}</button>
    </form>
  );
}
