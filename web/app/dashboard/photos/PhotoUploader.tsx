"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { finishPhotoUpload } from "../actions";
import { uploadDirect } from "@/components/upload";

type Row = { name: string; status: "waiting" | "uploading" | "processing" | "done" | "error"; error?: string };

export default function PhotoUploader() {
  const input = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    const list = Array.from(files);
    setBusy(true);
    setRows(list.map((f) => ({ name: f.name, status: "waiting" })));
    const set = (i: number, patch: Partial<Row>) =>
      setRows((r) => r.map((row, idx) => (idx === i ? { ...row, ...patch } : row)));

    // One at a time: gentle on the serverless function and keeps order predictable.
    for (const [i, file] of list.entries()) {
      try {
        set(i, { status: "uploading" });
        const path = await uploadDirect("photo", file);
        set(i, { status: "processing" });
        const res = await finishPhotoUpload(path);
        set(i, res.ok ? { status: "done" } : { status: "error", error: res.error });
      } catch (e) {
        set(i, { status: "error", error: e instanceof Error ? e.message : String(e) });
      }
    }
    setBusy(false);
    if (input.current) input.current.value = "";
    router.refresh();
  }

  return (
    <div className="card">
      <label className="label">Add photos</label>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        disabled={busy}
        onChange={(e) => onFiles(e.target.files)}
        className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-rose-600 file:px-4 file:py-2 file:text-white"
      />
      <p className="mt-2 text-xs text-stone-500">
        Rotated, resized for the frame and stripped of location data automatically.
      </p>
      {rows.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm">
          {rows.map((r, i) => (
            <li key={i} className="flex justify-between gap-3">
              <span className="truncate">{r.name}</span>
              <span className={r.status === "error" ? "text-red-700" : "text-stone-500"}>
                {r.status === "error" ? r.error : r.status}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
