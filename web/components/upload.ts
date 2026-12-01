import { startUpload } from "@/app/dashboard/actions";

/** Uploads a file straight from the browser to private storage; returns its storage path. */
export async function uploadDirect(kind: "photo" | "audio" | "video", file: File | Blob): Promise<string> {
  const target = await startUpload(kind, file.type);
  const res = await fetch(target.signedUrl, {
    method: "PUT",
    headers: { "content-type": file.type || "application/octet-stream", "x-upsert": "false" },
    body: file,
  });
  if (!res.ok) throw new Error(`Upload failed (${res.status}): ${await res.text().catch(() => "")}`);
  return target.path;
}
