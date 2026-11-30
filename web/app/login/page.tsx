import { redirect } from "next/navigation";
import { currentAdmin } from "@/lib/auth";
import LoginForm from "./LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await currentAdmin()) redirect("/dashboard");
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-6">
      <h1 className="mb-1 font-serif text-3xl text-rose-ink">Our Little Window</h1>
      <p className="mb-8 text-sm text-stone-500">Ishu&apos;s birthday frame · control room</p>
      <LoginForm />
    </main>
  );
}
