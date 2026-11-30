import { adminDb } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import { signPaths } from "@/lib/storage";
import { NOTE_COLUMNS, type Note } from "@/lib/notes";
import { formatIst, nextBirthday } from "@/lib/time";
import { resetNote } from "../surprise-actions";
import { GiftForm, ReasonsForm, SurpriseVoiceForm } from "../SurpriseForms";

export default async function BirthdayPage() {
  const [settings, notesRes] = await Promise.all([
    getSettings(),
    adminDb().from("notes").select(NOTE_COLUMNS).in("kind", ["reason", "gift"]).order("sort_order").order("created_at"),
  ]);
  if (notesRes.error) throw new Error(notesRes.error.message);
  const notes = notesRes.data as Note[];
  const reasons = notes.filter((n) => n.kind === "reason").map((n) => n.body);
  const gift = notes.filter((n) => n.kind === "gift").at(-1) ?? null;
  const urls = await signPaths([settings.surprise_audio_path, gift?.image_path]);
  const b = nextBirthday(settings.birthday_date);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl">Birthday surprise</h1>
        <p className="mt-1 text-sm text-stone-600">
          {b.isToday ? "It's today! 🎂" : `${b.days} day${b.days === 1 ? "" : "s"} to go.`} At 23:59:50 the night before, the
          frame wakes up, counts down 10…1, then fireworks, your voice note, the reasons, and finally the gift.
        </p>
      </div>

      <section className="card space-y-2 text-sm">
        <span className="label">Preview it yourself</span>
        <p>
          Open the frame on your own phone or laptop (pair it once with the same <code>#token=</code> link), then add{" "}
          <code>?demo=surprise</code>, <code>?demo=gift</code> or <code>?demo=hug</code> to the address, e.g.{" "}
          <code>/frame?demo=surprise</code>. Demos never mark anything as opened.
        </p>
      </section>

      <ReasonsForm reasons={reasons} />
      <SurpriseVoiceForm current={settings.surprise_audio_path ? (urls.get(settings.surprise_audio_path) ?? null) : null} />
      <GiftForm
        gift={gift ? { title: gift.title, body: gift.body, image_url: gift.image_path ? (urls.get(gift.image_path) ?? null) : null, opened_at: gift.opened_at } : null}
      />
      {gift?.opened_at && (
        <form action={resetNote} className="card flex items-center justify-between text-sm">
          <span>🎁 She unwrapped it {formatIst(gift.opened_at)}.</span>
          <input type="hidden" name="id" value={gift.id} />
          <button className="btn">Wrap it again</button>
        </form>
      )}
    </div>
  );
}
