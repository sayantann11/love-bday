import { adminDb } from "@/lib/supabase/admin";
import { signPaths } from "@/lib/storage";
import { deletePhoto, movePhoto, togglePhoto, updatePhoto } from "../actions";
import PhotoUploader from "./PhotoUploader";

export default async function PhotosPage() {
  const { data: photos, error } = await adminDb()
    .from("photos")
    .select("id, thumb_path, width, height, caption, memory_date, active, created_at")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  const thumbs = await signPaths(photos.map((p) => p.thumb_path));
  const activeCount = photos.filter((p) => p.active).length;

  return (
    <div className="space-y-6">
      <h1 className="font-serif text-2xl">
        Photos <span className="text-base text-stone-500">({activeCount} on the frame, {photos.length} total)</span>
      </h1>
      <PhotoUploader />
      {photos.length === 0 && <p className="text-stone-500">No photos yet.</p>}
      <ul className="grid gap-4 sm:grid-cols-2">
        {photos.map((p, i) => (
          <li key={p.id} className={`card flex gap-4 ${p.active ? "" : "opacity-50"}`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- signed URL, no optimizer */}
            <img src={thumbs.get(p.thumb_path)} alt="" className="h-28 w-28 shrink-0 rounded-lg object-cover" />
            <div className="min-w-0 flex-1 space-y-2">
              <form action={updatePhoto} className="space-y-2">
                <input type="hidden" name="id" value={p.id} />
                <input name="caption" defaultValue={p.caption ?? ""} placeholder="Caption" className="input" />
                <div className="flex gap-2">
                  <input name="memory_date" type="date" defaultValue={p.memory_date ?? ""} className="input" />
                  <button className="btn">Save</button>
                </div>
              </form>
              <div className="flex flex-wrap gap-1">
                <form action={movePhoto}>
                  <input type="hidden" name="id" value={p.id} />
                  <input type="hidden" name="dir" value="up" />
                  <button className="btn" disabled={i === 0} aria-label="Move up">↑</button>
                </form>
                <form action={movePhoto}>
                  <input type="hidden" name="id" value={p.id} />
                  <input type="hidden" name="dir" value="down" />
                  <button className="btn" disabled={i === photos.length - 1} aria-label="Move down">↓</button>
                </form>
                <form action={togglePhoto}>
                  <input type="hidden" name="id" value={p.id} />
                  <input type="hidden" name="active" value={String(p.active)} />
                  <button className="btn">{p.active ? "Hide" : "Show"}</button>
                </form>
                <form action={deletePhoto}>
                  <input type="hidden" name="id" value={p.id} />
                  <button className="btn-danger">Delete</button>
                </form>
              </div>
              <p className="text-xs text-stone-400">
                {p.width}×{p.height}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
