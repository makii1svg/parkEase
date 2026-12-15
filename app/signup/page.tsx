import Link from "next/link";
import { AuthForm } from "../auth/auth-form";

export default function SignupPage() {
  return (
    <main className="flex min-h-screen flex-col bg-slate-50">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Link className="font-bold tracking-[0.14em] text-slate-950" href="/">
          PARKWISE
        </Link>
        <Link
          className="text-sm font-medium text-slate-700 hover:text-cyan-800"
          href="/"
        >
          Back to home
        </Link>
      </header>
      <div className="flex flex-1 items-center justify-center px-5 py-10">
        <AuthForm mode="signup" />
      </div>
    </main>
  );
}
