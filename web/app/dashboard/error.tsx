"use client";

import { useEffect } from "react";

/** Shown instead of a blank page when a dashboard page fails (usually a Supabase hiccup). */
export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="card space-y-3">
      <h1 className="font-serif text-xl text-rose-ink">This page didn&apos;t load</h1>
      <p className="text-sm text-stone-600">
        Usually the database took too long to answer. The frame isn&apos;t affected: it keeps showing what it already
        has. Try again in a moment.
      </p>
      {error.digest && <p className="text-xs text-stone-400">Error code {error.digest}</p>}
      <button className="btn-primary" onClick={reset}>
        Try again
      </button>
    </div>
  );
}
