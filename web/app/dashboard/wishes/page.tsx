import { headers } from "next/headers";
import { adminDb } from "@/lib/supabase/admin";
import { getSettings, getWishCode } from "@/lib/settings";
import { signPaths } from "@/lib/storage";
import { formatIst } from "@/lib/time";
import { deleteWish, rotateWishCode, setWishesOpen, setWishHidden } from "../surprise-actions";
import CopyLink from "./CopyLink";

export default async function WishesPage() {
  const [settings, code, wishesRes, h] = await Promise.all([
    getSettings(),
    getWishCode(),
    adminDb().from("wishes").select("id, name, body, image_path, audio_path, hidden, created_at").order("created_at", { ascending: true }),
    headers(),
  ]);
  if (wishesRes.error) throw new Error(wishesRes.error.message);
  const wishes = wishesRes.data;
  const urls = await signPaths(wishes.flatMap((w) => [w.image_path, w.audio_path]));
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto") ?? "https";
  const link = `${proto}://${host}/wish/${code}`;
  const shown = wishes.filter((w) => !w.hidden).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl">Wishes wall</h1>
        <p className="mt-1 text-sm text-stone-600">
          Send this link to her friends and family. Each person can leave a message, a photo and a voice note. On her
          birthday the frame plays every wish, one after another (and they stay in the ✨ menu all day). Preview with{" "}
          <code>?demo=wishes</code>.
        </p>
      </div>

      <section className="card space-y-3">
        <span className="label">Share link {settings.wishes_open ? "" : "(closed)"}</span>
        <CopyLink link={link} />
        <p className="text-xs text-stone-500">
          Suggested message: “I&apos;m making {settings.display_name} a photo frame for her birthday. Could you leave her a
          wish (a photo or voice note is lovely)? It&apos;s a surprise, please don&apos;t tell her! {link}”
        </p>
        <div className="flex flex-wrap gap-2">
          <form action={setWishesOpen}>
            <input type="hidden" name="open" value={settings.wishes_open ? "0" : "1"} />
            <button className="btn">{settings.wishes_open ? "Close the link" : "Open the link again"}</button>
          </form>
          <form action={rotateWishCode}>
            <button className="btn">Make a new link (old one stops working)</button>
          </form>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-serif text-xl">
          {wishes.length} wish{wishes.length === 1 ? "" : "es"} {wishes.length !== shown && `(${shown} shown on the frame)`}
        </h2>
        {wishes.map((w) => (
          <div key={w.id} className={`card space-y-2 text-sm ${w.hidden ? "opacity-50" : ""}`}>
            <div className="flex items-center justify-between gap-3">
              <span className="font-medium">{w.name}</span>
              <span className="text-xs text-stone-400">{formatIst(w.created_at)}</span>
            </div>
            {w.body && <p className="whitespace-pre-wrap font-serif">{w.body}</p>}
            {w.image_path && urls.get(w.image_path) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={urls.get(w.image_path)} alt="" className="max-h-48 rounded-lg" />
            )}
            {w.audio_path && urls.get(w.audio_path) && <audio src={urls.get(w.audio_path)} controls className="h-10" />}
            <div className="flex gap-2">
              <form action={setWishHidden}>
                <input type="hidden" name="id" value={w.id} />
                <input type="hidden" name="hidden" value={w.hidden ? "0" : "1"} />
                <button className="btn">{w.hidden ? "Show on frame" : "Hide from frame"}</button>
              </form>
              <form action={deleteWish}>
                <input type="hidden" name="id" value={w.id} />
                <button className="btn-danger">Delete</button>
              </form>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
