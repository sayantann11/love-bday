"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { finishVideoUpload } from "../actions";
import { uploadDirect } from "@/components/upload";

const MAX_BYTES = 50 * 1024 * 1024;
const MAX_SECONDS = 60;

/** Reads the clip's length and grabs a frame to use as its poster (the slide shown while it loads). */
function inspect(file: File): Promise<{ duration: number; poster: Blob }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    const fail = () => { URL.revokeObjectURL(url); reject(new Error("This browser can't read that video. Try an MP4 (H.264).")); };
    v.onerror = fail;
    v.onloadedmetadata = () => { v.currentTime = Math.min(0.5, (v.duration || 1) / 2); };
    v.onseeked = () => {
      const c = document.createElement("canvas");
      c.width = v.videoWidth;
      c.height = v.videoHeight;
      if (!c.width || !c.height) return fail();
      c.getContext("2d")!.drawImage(v, 0, 0);
      c.toBlob((b) => {
        URL.revokeObjectURL(url);
        if (!b) return fail();
        resolve({ duration: v.duration, poster: b });
      }, "image/jpeg", 0.9);
    };
    v.src = url;
  });
}

export default function VideoUploader() {
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      if (file.size > MAX_BYTES) throw new Error("That video is over 50 MB. Trim it or export it smaller.");
      setStatus("Reading the video…");
      const { duration, poster } = await inspect(file);
      if (duration > MAX_SECONDS) throw new Error(`Keep clips under ${MAX_SECONDS} seconds (this one is ${Math.round(duration)} s).`);
      setStatus("Uploading…");
      const videoPath = await uploadDirect("video", file);
      const posterPath = await uploadDirect("photo", new File([poster], "poster.jpg", { type: "image/jpeg" }));
      setStatus("Processing…");
      const res = await finishVideoUpload({ videoPath, posterPath, duration });
      setStatus(res.ok ? "Added ✓" : res.error);
      if (res.ok) router.refresh();
    } catch (e) {
      setStatus(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="card">
      <label className="label">Add a short video</label>
      <input
        ref={input}
        type="file"
        accept="video/mp4,video/webm,video/quicktime"
        disabled={busy}
        onChange={(e) => onFile(e.target.files?.[0])}
        className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-rose-600 file:px-4 file:py-2 file:text-white"
      />
      <p className="mt-2 text-xs text-stone-500">
        Up to {MAX_SECONDS} s and 50 MB. MP4 works best on the frame. It plays through once in the slideshow, with sound.
      </p>
      {status && <p className="mt-2 text-sm text-stone-600">{status}</p>}
    </div>
  );
}
