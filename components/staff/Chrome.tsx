"use client";
import Link from "next/link";
import { usePathname, useSearchParams, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { Icon, type IconName } from "../Icon";

export function NavTabs({ items, pending }: { items: { href: string; label: string }[]; pending: number }) {
  const path = usePathname();
  return (
    <nav className="-mb-px flex gap-1 overflow-x-auto">
      {items.map((i) => {
        const active = i.href === "/staff" ? path === "/staff" : path.startsWith(i.href);
        return (
          <Link
            key={i.href}
            href={i.href}
            className={`relative shrink-0 rounded-full px-4 py-2.5 font-[family-name:var(--font-display)] text-[15px] font-semibold transition-colors hover:bg-paper ${
              active ? "text-ink" : "text-slate"
            }`}
          >
            {i.label}
            {i.href === "/staff/approvals" && pending > 0 && (
              <span className="ml-1.5 inline-grid h-5 min-w-5 place-items-center rounded-full bg-blue px-1.5 text-[11px] text-white">{pending}</span>
            )}
            {active && <span className="absolute inset-x-4 -bottom-[13px] h-[2px] rounded-full bg-ink" />}
          </Link>
        );
      })}
    </nav>
  );
}

export function UserMenu({
  name,
  role,
  kiosk,
  items,
}: {
  name: string;
  role: string;
  kiosk?: string;
  items: { href: string; label: string; icon: string }[];
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const path = usePathname();
  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [path]);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) ref.current.open = false;
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);
  const initial = name.replace(/^(Dr\.?|Mr\.?|Ms\.?|Mrs\.?)\s+/i, "").slice(0, 1);
  return (
    <details ref={ref} className="relative">
      <summary className="flex cursor-pointer list-none items-center gap-2.5 rounded-full border border-line py-1.5 pl-3.5 pr-1.5 transition-shadow hover:shadow-[var(--shadow-soft)] [&::-webkit-details-marker]:hidden">
        <Icon name="list" size={16} strokeWidth={2.4} />
        <span className="grid h-8 w-8 place-items-center rounded-full bg-ink font-[family-name:var(--font-display)] text-[14px] font-semibold text-white">{initial}</span>
      </summary>
      <div className="absolute right-0 z-40 mt-2 w-64 overflow-hidden rounded-2xl border border-line bg-white py-2 shadow-[var(--shadow-lift)]">
        <div className="px-4 py-2.5">
          <div className="font-[family-name:var(--font-display)] font-semibold">{name}</div>
          <div className="text-[13px] text-slate">{role}</div>
          {kiosk && <div className="text-[13px] text-slate">This device: {kiosk} kiosk</div>}
        </div>
        <div className="divider my-1.5" />
        {items.map((i) => (
          <Link key={i.href} href={i.href} className="flex items-center gap-3 px-4 py-2.5 text-[15px] hover:bg-paper">
            <Icon name={i.icon as IconName} size={18} className="text-slate" /> {i.label}
          </Link>
        ))}
        <Link href="/staff/account" className="flex items-center gap-3 px-4 py-2.5 text-[15px] hover:bg-paper">
          <Icon name="user" size={18} className="text-slate" /> My account
        </Link>
        <div className="divider my-1.5" />
        <form action="/api/auth/logout" method="post">
          <button className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-[15px] hover:bg-paper">
            <Icon name="logout" size={18} className="text-slate" /> Sign out
          </button>
        </form>
      </div>
    </details>
  );
}

export function Flash() {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const ok = sp.get("ok");
  const err = sp.get("err");
  useEffect(() => {
    if (!ok && !err) return;
    const t = setTimeout(() => {
      const n = new URLSearchParams(sp.toString());
      n.delete("ok");
      n.delete("err");
      router.replace(`${path}${n.size ? `?${n}` : ""}`, { scroll: false });
    }, 6000);
    return () => clearTimeout(t);
  }, [ok, err, sp, router, path]);
  if (!ok && !err) return null;
  // toast, bottom-left
  return (
    <div className="fixed bottom-6 left-6 z-50 max-w-md fade-up" role="status">
      <div className="flex items-start gap-3 rounded-xl bg-ink px-5 py-4 text-[15px] text-white shadow-[var(--shadow-lift)]">
        <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${ok ? "bg-teal" : "bg-bad"}`}>
          <Icon name={ok ? "check" : "x"} size={13} strokeWidth={3} />
        </span>
        <span>{ok || err}</span>
      </div>
    </div>
  );
}

export function ConfirmButton({ children, message, className = "btn btn-soft btn-sm" }: { children: React.ReactNode; message: string; className?: string }) {
  return (
    <button
      className={className}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    >
      {children}
    </button>
  );
}
