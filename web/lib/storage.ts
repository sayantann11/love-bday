import "server-only";
import { adminDb } from "@/lib/supabase/admin";
import { BUCKET, SIGNED_URL_SECONDS } from "@/lib/env";

export function bucket() {
  return adminDb().storage.from(BUCKET);
}

/** Signs many paths in one request. Returns path → URL (missing paths are skipped). */
export async function signPaths(paths: (string | null | undefined)[]): Promise<Map<string, string>> {
  const unique = [...new Set(paths.filter((p): p is string => !!p))];
  const out = new Map<string, string>();
  if (unique.length === 0) return out;
  const { data, error } = await bucket().createSignedUrls(unique, SIGNED_URL_SECONDS);
  if (error) throw new Error(`Could not sign media URLs: ${error.message}`);
  for (const item of data ?? []) {
    if (item.path && item.signedUrl) out.set(item.path, item.signedUrl);
  }
  return out;
}

/** One-time URL the browser can PUT a file to directly (avoids Vercel's 4.5 MB body limit). */
export async function createUploadTarget(path: string) {
  const { data, error } = await bucket().createSignedUploadUrl(path);
  if (error || !data) throw new Error(`Could not create upload URL: ${error?.message}`);
  return { path: data.path, signedUrl: data.signedUrl };
}
