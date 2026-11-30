/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { Logo } from "../Brand";

/** Centered sign-in card over a soft photo backdrop, modal-style. */
export function AuthFrame({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="relative grid min-h-dvh place-items-center bg-paper p-5">
      <img src="/photos/icu-ward.jpg" alt="" className="absolute inset-0 h-full w-full object-cover opacity-25" />
      <div className="absolute inset-0 bg-gradient-to-b from-white/60 to-white/90" />
      <div className="relative w-full max-w-[520px] overflow-hidden rounded-2xl bg-white shadow-[var(--shadow-lift)] fade-up">
        <div className="relative border-b border-line px-6 py-4 text-center font-[family-name:var(--font-display)] font-semibold">
          <Link href="/" className="absolute left-4 top-1/2 -translate-y-1/2 rounded-full px-2 py-1 text-slate hover:bg-paper" aria-label="Close">
            ✕
          </Link>
          Staff sign in
        </div>
        <div className="p-6 sm:p-8">
          <Logo width={150} />
          <h1 className="mt-6 text-[24px] font-semibold">{title}</h1>
          <p className="mb-6 mt-1 text-slate">{sub}</p>
          {children}
        </div>
      </div>
    </div>
  );
}
