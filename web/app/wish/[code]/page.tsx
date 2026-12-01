import type { Metadata } from "next";
import { checkWishCode } from "@/lib/wishes";
import WishForm from "./WishForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Leave a birthday wish", robots: { index: false, follow: false } };

export default async function WishPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const gate = await checkWishCode(code);
  return (
    <main className="mx-auto max-w-lg px-4 py-10">
      {gate.ok ? (
        <>
          <div className="mb-6 text-center">
            <div className="text-4xl">🎂</div>
            <h1 className="mt-2 font-serif text-3xl text-rose-ink">A birthday wish for {gate.name}</h1>
            <p className="mt-3 text-sm text-stone-600">
              {gate.sender} is making {gate.name} a little photo frame for her birthday. On the day, it will show
              every wish left here, one after another. It&apos;s a surprise, so please don&apos;t tell her ❤
            </p>
          </div>
          <WishForm code={code} name={gate.name} />
        </>
      ) : (
        <div className="card text-center">
          <div className="text-4xl">💌</div>
          <p className="mt-3 text-stone-700">
            {gate.reason === "closed" ? "The wishes wall is closed now. Thank you ❤" : "This link doesn't work. Ask for a new one."}
          </p>
        </div>
      )}
    </main>
  );
}
