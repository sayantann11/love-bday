import { adminDb } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import { signPaths } from "@/lib/storage";
import { NOTE_COLUMNS, todayIst, type Note } from "@/lib/notes";
import { formatIst, nextBirthday } from "@/lib/time";
import { deleteNote, rehearse, resetNote, startTestClock, stopTestClock } from "../surprise-actions";
import { frameClock } from "@/lib/test-clock";
import { DroneForm, GiftForm, NoteForm, ReasonsForm, SurpriseVoiceForm } from "../SurpriseForms";

const DAY = 86_400_000;
function addDays(iso: string, n: number) {
  return new Date(Date.parse(iso + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
}
function pretty(iso: string) {
  return new Date(iso + "T00:00:00Z").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

export default async function BirthdayPage() {
  const [settings, notesRes, droneRes] = await Promise.all([
    getSettings(),
    adminDb().from("notes").select(NOTE_COLUMNS).in("kind", ["reason", "gift", "advent"]).order("sort_order").order("created_at"),
    adminDb().from("drone_show").select("photo, name").eq("id", 1).maybeSingle(),
  ]);
  const drone = droneRes.error ? null : droneRes.data;
  if (notesRes.error) throw new Error(notesRes.error.message);
  const notes = notesRes.data as Note[];
  const reasons = notes.filter((n) => n.kind === "reason").map((n) => n.body);
  const gift = notes.filter((n) => n.kind === "gift").at(-1) ?? null;
  const advent = notes.filter((n) => n.kind === "advent");
  const urls = await signPaths([settings.surprise_audio_path, gift?.image_path, ...advent.flatMap((n) => [n.image_path, n.audio_path])]);
  const b = nextBirthday(settings.birthday_date);
  const birthday = addDays(todayIst(), b.days);
  const week = [7, 6, 5, 4, 3, 2, 1].map((n) => addDays(birthday, -n));
  const clock = frameClock(settings);
  const test = clock.test ? { now: clock.now.toISOString(), ends_at: clock.test.ends_at } : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl">Birthday surprise</h1>
        <p className="mt-1 text-sm text-stone-600">
          {b.isToday ? "It's today! 🎂" : `${b.days} day${b.days === 1 ? "" : "s"} to go.`} At 05:59:50 on her birthday (a day
          starts at 6 AM, when she gets home), the frame counts down 10…1, then the drone show, fireworks, your voice note, the reasons, the gift, and
          finally the wishes from friends and family.
        </p>
      </div>

      <section className="card space-y-2 text-sm">
        <span className="label">Preview it yourself</span>
        <p>
          Open the frame on your own phone or laptop (pair it once with the same <code>#token=</code> link), then add{" "}
          <code>?demo=drone</code>, <code>?demo=surprise</code>, <code>?demo=gift</code> or <code>?demo=hug</code> to the address, e.g.{" "}
          <code>/frame?demo=surprise</code>. Demos never mark anything as opened.
        </p>
      </section>

      <section className="card space-y-2 text-sm">
        <span className="label">Rehearse on the real frame</span>
        <p>
          Plays on the phone itself within about 10 seconds, exactly as it will on her birthday morning, so you can check the drone
          show runs smoothly on it. Like the demos, it marks nothing as opened and the real surprise still plays on the
          night. Don&apos;t press it if she might be looking at the frame.
        </p>
        <div className="flex flex-wrap gap-2">
          <form action={rehearse}>
            <input type="hidden" name="kind" value="drone" />
            <button className="btn">🛸 Play the drone show</button>
          </form>
          <form action={rehearse}>
            <input type="hidden" name="kind" value="surprise" />
            <button className="btn">🎆 Play the whole birthday surprise</button>
          </form>
        </div>
      </section>

      <section className="card space-y-3 text-sm">
        <span className="label">Test the whole birthday on the frame</span>
        <p>
          Makes the frame believe it is already her birthday, so you can watch everything happen on the phone exactly
          as it will on the night: the countdown, drone show, fireworks, your voice note, the reasons, the gift, and
          then the wishes from friends and family. On the 16th itself you&apos;ll also see the birthday greeting, the
          gift button, the Wishes app and all seven doors open.
        </p>
        <p>
          While the test runs the frame shows an orange <b>TEST MODE</b> tag and sends nothing back, so nothing gets
          marked as opened. When you stop it (or after two hours on its own) the frame goes back to today and forgets
          the test, so the real birthday is still a complete surprise. It can take up to a minute to start or stop.
        </p>
        {test ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 p-3 text-amber-900">
            <span>
              🧪 Test running. The frame thinks it&apos;s <b>{formatIst(test.now)}</b>. It stops by itself at{" "}
              {formatIst(test.ends_at)}.
            </span>
            <form action={stopTestClock}>
              <button className="btn">Stop the test</button>
            </form>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <form action={startTestClock}>
            <input type="hidden" name="moment" value="eve" />
            <button className="btn">🌙 Start at 5:58 AM on her birthday</button>
          </form>
          <form action={startTestClock}>
            <input type="hidden" name="moment" value="day" />
            <button className="btn">🎂 Jump to 9 am on her birthday</button>
          </form>
        </div>
        <p className="text-stone-500">Only do this while she can&apos;t see the frame.</p>
      </section>

      <DroneForm photo={drone?.photo ?? null} name={drone?.name ?? "ISHU"} />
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

      <section className="space-y-3">
        <div>
          <h2 className="font-serif text-xl">Birthday-week calendar</h2>
          <p className="mt-1 text-sm text-stone-600">
            One door a day for the seven days before her birthday. Each door unlocks at 6 AM (IST) and stays locked
            until then. Preview with <code>?demo=advent</code>.
          </p>
        </div>
        {week.map((date, i) => {
          const door = advent.find((n) => n.shown_on === date);
          return (
            <div key={date} className="card space-y-3">
              <div className="flex items-center justify-between">
                <span className="label">Day {i + 1} · {pretty(date)}</span>
                {door?.opened_at && <span className="text-xs text-green-700">Opened {formatIst(door.opened_at)}</span>}
              </div>
              {door ? (
                <div className="space-y-2 text-sm">
                  {door.title && <p className="font-medium">{door.title}</p>}
                  {door.body && <p className="whitespace-pre-wrap font-serif">{door.body}</p>}
                  {door.image_path && urls.get(door.image_path) && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={urls.get(door.image_path)} alt="" className="h-24 rounded object-cover" />
                  )}
                  {door.audio_path && urls.get(door.audio_path) && <audio src={urls.get(door.audio_path)} controls className="h-10" />}
                  <div className="flex gap-2">
                    <form action={deleteNote}>
                      <input type="hidden" name="id" value={door.id} />
                      <button className="btn-danger">Clear door</button>
                    </form>
                    {door.opened_at && (
                      <form action={resetNote}>
                        <input type="hidden" name="id" value={door.id} />
                        <button className="btn">Close it again</button>
                      </form>
                    )}
                  </div>
                </div>
              ) : (
                <NoteForm kind="advent" date={date} />
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}
