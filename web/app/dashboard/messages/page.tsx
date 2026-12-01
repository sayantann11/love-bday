import { adminDb } from "@/lib/supabase/admin";
import { signPaths } from "@/lib/storage";
import { formatIst } from "@/lib/time";
import { deleteMessage } from "../actions";
import Composer from "./Composer";

function status(m: { send_at: string; opened_at: string | null }) {
  if (m.opened_at) return { text: `Opened ${formatIst(m.opened_at)}`, cls: "bg-green-50 text-green-800" };
  if (new Date(m.send_at) > new Date()) return { text: `Scheduled ${formatIst(m.send_at)}`, cls: "bg-amber-50 text-amber-800" };
  return { text: "Waiting for her tap", cls: "bg-rose-50 text-rose-800" };
}

export default async function MessagesPage() {
  const { data: messages, error } = await adminDb()
    .from("messages")
    .select("id, body, audio_path, send_at, opened_at, source, created_at, reaction")
    .order("send_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  const audio = await signPaths(messages.map((m) => m.audio_path));

  return (
    <div className="space-y-6">
      <h1 className="font-serif text-2xl">Messages</h1>
      <Composer />
      <ul className="space-y-3">
        {messages.map((m) => {
          const s = status(m);
          return (
            <li key={m.id} className="card space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className={`rounded-full px-2 py-0.5 ${s.cls}`}>
                  {s.text}
                  {m.reaction ? ` · she reacted ${m.reaction}` : ""}
                </span>
                <span className="text-stone-400">
                  {formatIst(m.send_at)} · {m.source}
                </span>
              </div>
              {m.body && <p className="whitespace-pre-wrap font-serif">{m.body}</p>}
              {m.audio_path && <audio controls preload="none" src={audio.get(m.audio_path)} className="w-full" />}
              <form action={deleteMessage}>
                <input type="hidden" name="id" value={m.id} />
                <button className="btn-danger">Delete</button>
              </form>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
