"use client";

import { useActionState } from "react";
import { pairDevice, type PairState } from "./actions";

export default function PairForm({ site }: { site: string }) {
  const [state, action, pending] = useActionState<PairState, FormData>(pairDevice, {});
  return (
    <div className="card space-y-3">
      <span className="label">Pair a new device</span>
      <form action={action} className="flex gap-2">
        <input name="name" placeholder="e.g. Ishu's frame (Redmi)" className="input" maxLength={60} />
        <button className="btn-primary whitespace-nowrap" disabled={pending}>{pending ? "Creating…" : "Create token"}</button>
      </form>
      {state.error && <p className="text-sm text-red-700">{state.error}</p>}
      {state.token && (
        <div className="space-y-2 rounded-lg bg-amber-50 p-3 text-sm">
          <p className="font-medium">Token for “{state.name}”. It&apos;s shown only once, so set it up now.</p>
          <p className="text-stone-600">On the phone, over USB (see the Android setup guide):</p>
          <pre className="overflow-x-auto rounded bg-white p-2 text-xs">{`adb shell am start -n com.lovebday.frame/.MainActivity \\\n  --es token ${state.token} \\\n  --es pin <YOUR_PIN>`}</pre>
          <p className="text-stone-600">Or in a browser, only while “app only” is off:</p>
          <pre className="overflow-x-auto rounded bg-white p-2 text-xs">{`${site}/frame#token=${state.token}`}</pre>
        </div>
      )}
    </div>
  );
}
