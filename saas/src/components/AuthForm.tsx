"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Logo } from "./ui";

// Sample entries for the little day page on the cloth (labelled as a sample).
const SAMPLE = [
  { t: "9:12", who: "Sara Mendes", why: "Cut and colour, Thursday 2:30", tag: "Booked", cls: "tag-Booked" },
  { t: "11:40", who: "Tom Lee", why: "Balayage price and parking", tag: "Info", cls: "tag-Info" },
  { t: "12:05", who: "Dana Ruiz", why: "Scalp reaction after colour", tag: "Urgent", cls: "tag-urgent", urgent: true },
];

export function AuthForm({ mode }: { mode: "signup" | "login" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [show, setShow] = useState(false);
  const signup = mode === "signup";

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      await api(signup ? "/api/auth/signup" : "/api/auth/login", { method: "POST", json: Object.fromEntries(f) });
      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setBusy(false);
    }
  }

  return (
    <main className="min-h-dvh grid grid-rows-[auto_1fr] md:grid-rows-1 md:grid-cols-[minmax(0,6fr)_minmax(0,7fr)] bg-[var(--paper)]">
      <aside className="relative overflow-hidden text-white px-5 sm:px-10 lg:px-14 py-5 md:py-10 flex md:flex-col gap-10 bg-[linear-gradient(150deg,#4f46e5_0%,#4338ca_55%,#3730a3_100%)]">
        <span aria-hidden="true" className="pointer-events-none absolute -top-40 -right-32 w-[520px] h-[520px] rounded-full bg-[radial-gradient(closest-side,rgba(16,185,129,.35),transparent)]" />
        <span aria-hidden="true" className="pointer-events-none absolute -bottom-48 -left-40 w-[560px] h-[560px] rounded-full bg-[radial-gradient(closest-side,rgba(129,140,248,.45),transparent)]" />
        <Link href="/" aria-label="FinanceOps home" className="relative self-start"><Logo light /></Link>
        <div className="relative hidden md:flex flex-col flex-1 justify-center gap-10">
          <div>
            <p className="font-bold text-[clamp(34px,3.6vw,48px)] leading-[1.05] tracking-[-0.03em] max-w-[16ch]">
              {signup ? "Your front desk and your money, in one place." : "Everything that happened while you were busy."}
            </p>
            <p className="mt-4 text-[16px] text-[#e0e1ff] max-w-[42ch]">Maya answers every call. The money agents chase every invoice. You only step in when it says needs you.</p>
          </div>
          <div className="grid gap-3 max-w-[460px]" aria-label="A sample day">
            <figure className="rounded-[14px] bg-[var(--sheet)] text-[var(--ink)] shadow-[0_24px_48px_-20px_rgba(15,10,60,.55)] overflow-hidden">
              <p className="flex items-center justify-between px-4 pt-3.5 pb-2.5 text-[12.5px] font-semibold text-[var(--muted)]"><span>Today · front desk</span><span className="text-[var(--ok)]">● Maya answering</span></p>
              <ol>
                {SAMPLE.map((r) => (
                  <li key={r.t} className="grid grid-cols-[44px_minmax(0,1fr)_auto] gap-x-3 px-4 py-2.5 border-t border-[var(--rule)]">
                    <span className="font-semibold text-[13px] text-[var(--muted)] pt-0.5 tabular-nums">{r.t}</span>
                    <span className="min-w-0"><b className="block text-[14px]">{r.who}</b><span className="block text-[12.5px] text-[var(--muted)] truncate">{r.why}</span></span>
                    <span className={`tag ${r.cls} self-start`}>{r.tag}</span>
                  </li>
                ))}
              </ol>
            </figure>
            <figure className="rounded-[14px] bg-[var(--sheet)] text-[var(--ink)] shadow-[0_24px_48px_-20px_rgba(15,10,60,.55)] overflow-hidden ml-8">
              <p className="px-4 pt-3.5 pb-2.5 text-[12.5px] font-semibold text-[var(--muted)]">Money</p>
              <ul>
                <li className="flex items-center gap-3 px-4 py-2.5 border-t border-[var(--rule)]">
                  <span className="min-w-0 flex-1"><b className="block text-[14px]">Kestrel Animal Clinic</b><span className="block text-[12.5px] text-[var(--muted)]">Paid $3,447.34 · matched to INV-0042</span></span>
                  <span className="tag tag-Booked">Closed</span>
                </li>
                <li className="flex items-center gap-3 px-4 py-2.5 border-t border-[var(--rule)]">
                  <span className="min-w-0 flex-1"><b className="block text-[14px]">Driftwood Florals</b><span className="block text-[12.5px] text-[var(--muted)]">Disputes two visits · reminders paused</span></span>
                  <span className="tag tag-Order">Needs you</span>
                </li>
              </ul>
            </figure>
          </div>
        </div>
        <p className="relative hidden md:block text-[13px] text-[#c7c9ff]">Sample day for a made-up business. Yours fills in as calls and invoices come in.</p>
      </aside>

      <section className="px-5 sm:px-10 py-10 md:py-14 flex flex-col">
        <Link href="/" className="hidden md:block self-end text-[14px] font-semibold text-[var(--muted)] hover:text-[var(--ink)]">Back to home</Link>
        <div className="flex-1 flex items-center">
          <form onSubmit={submit} className="w-full max-w-[420px] mx-auto md:mx-0 md:ml-[8%] flex flex-col gap-5">
            <div className="mb-2">
              <h1 className="cond font-extrabold text-[clamp(36px,3.4vw,46px)] leading-[0.98] tracking-[-0.015em]">{signup ? "Create your account" : "Welcome back"}</h1>
              <p className="text-[16px] text-[var(--muted)] mt-3">{signup ? "Setup takes about 10 minutes. No card needed." : "Sign in to see today's calls and money."}</p>
            </div>
            {signup && (
              <label className="label">Your name<input name="name" className="field !h-12" autoComplete="name" required /></label>
            )}
            <label className="label">Email<input name="email" type="email" className="field !h-12" autoComplete="email" inputMode="email" required /></label>
            <div>
              <label className="label" htmlFor="pw">Password</label>
              <div className="relative">
                <input id="pw" name="password" type={show ? "text" : "password"} className="field !h-12 w-full pr-20" autoComplete={signup ? "new-password" : "current-password"} minLength={8} required aria-describedby={signup ? "pw-hint" : undefined} />
                <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 h-9 px-3 rounded-[6px] text-[13.5px] font-semibold text-[var(--pen)] hover:bg-[var(--pen-bg)]" aria-pressed={show} aria-label={show ? "Hide password" : "Show password"}>
                  {show ? "Hide" : "Show"}
                </button>
              </div>
              {signup && <p id="pw-hint" className="hint mt-1.5">At least 8 characters.</p>}
            </div>
            {error && <p className="text-[14.5px] text-[var(--ribbon)] bg-[var(--ribbon-bg)] rounded-[8px] px-3.5 py-2.5" role="alert">{error}</p>}
            <button className="btn btn-lg mt-1 w-full !min-h-[52px] text-[16px]" disabled={busy}>{busy ? "One moment…" : signup ? "Create account" : "Sign in"}</button>
            <p className="text-[14.5px] text-[var(--muted)]">
              {signup ? "Already have an account? " : "New to FinanceOps? "}
              <Link href={signup ? "/login" : "/signup"} className="font-semibold text-[var(--pen)] underline underline-offset-4">{signup ? "Sign in" : "Create an account"}</Link>
            </p>
          </form>
        </div>
      </section>
    </main>
  );
}
