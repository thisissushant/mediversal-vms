import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/Brand";
import { Icon } from "@/components/Icon";
import { Flash, NavTabs, UserMenu } from "@/components/staff/Chrome";
import { requireStaff, getKiosk } from "@/lib/auth";
import { db } from "@/lib/db";
import { approvalScope, NAV, ROLE_LABEL } from "@/lib/staff";

export const dynamic = "force-dynamic";

export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const s = await requireStaff();
  const [pending, kiosk] = await Promise.all([db.pass.count({ where: { status: "PENDING", ...approvalScope(s) } }), getKiosk()]);
  const mine = NAV.filter((n) => n.roles.includes(s.role));
  const tabs = mine.filter((n) => n.place === "tab").map(({ href, label }) => ({ href, label }));
  const menu = mine.filter((n) => n.place === "menu").map(({ href, label, icon }) => ({ href, label, icon }));
  const gate = s.role !== "EXECUTIVE";

  return (
    <div className="min-h-dvh bg-white">
      <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-5 pt-3.5 sm:px-10 lg:pb-3.5">
          <Link href="/staff" aria-label="Today" className="flex shrink-0 items-center gap-3">
            <Logo width={140} />
          </Link>
          <div className="hidden lg:block">
            <NavTabs items={tabs} pending={pending} />
          </div>
          <div className="flex items-center gap-1.5">
            {gate && (
              <Link href="/gate" className="hidden items-center gap-2 rounded-full px-4 py-2.5 font-[family-name:var(--font-display)] text-[14px] font-semibold hover:bg-paper sm:inline-flex">
                <Icon name="face" size={17} /> Gate desk
              </Link>
            )}
            <UserMenu name={s.name} role={ROLE_LABEL[s.role]} kiosk={kiosk?.gate} items={menu} />
          </div>
        </div>
        <div className="mx-auto max-w-[1440px] px-3 pb-3 pt-2 sm:px-8 lg:hidden">
          <NavTabs items={tabs} pending={pending} />
        </div>
      </header>
      <main className="mx-auto max-w-[1280px] px-5 py-10 sm:px-10">
        <Suspense>
          <Flash />
        </Suspense>
        {children}
      </main>
    </div>
  );
}
