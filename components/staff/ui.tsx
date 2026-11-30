import type { PassStatus } from "@prisma/client";
import { Icon, type IconName } from "../Icon";

export function PageHeader({ kicker, title, sub, actions }: { kicker?: string; title: string; sub?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        {kicker && <div className="eyebrow mb-1.5">{kicker}</div>}
        <h1 className="text-[32px] font-bold leading-tight">{title}</h1>
        {sub && <div className="mt-1.5 max-w-2xl text-[16px] text-slate">{sub}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

const PASS_PILL: Record<PassStatus, [string, string]> = {
  ACTIVE: ["pill-ok", "Active"],
  PENDING: ["pill-warn", "Pending"],
  REJECTED: ["pill-bad", "Declined"],
  REVOKED: ["pill-bad", "Revoked"],
  EXPIRED: ["", "Expired"],
};
export function StatusPill({ status }: { status: PassStatus }) {
  const [c, l] = PASS_PILL[status];
  return <span className={`pill ${c}`}>{l}</span>;
}

export function Stat({ label, value, icon, hint }: { label: string; value: React.ReactNode; icon: IconName; tone?: string; hint?: string }) {
  return (
    <div className="card p-5">
      <Icon name={icon} size={22} className="text-slate" />
      <div className="mt-3 font-[family-name:var(--font-display)] text-[30px] font-bold leading-none">{value}</div>
      <div className="mt-1.5 text-[14px] text-slate">{label}</div>
      {hint && <div className="text-xs text-slate">{hint}</div>}
    </div>
  );
}

export function Empty({ icon = "inbox", title, children }: { icon?: IconName; title: string; children?: React.ReactNode }) {
  return (
    <div className="grid place-items-center px-6 py-16 text-center">
      <Icon name={icon} size={34} className="mb-3 text-ink" strokeWidth={1.8} />
      <div className="font-[family-name:var(--font-display)] text-[18px] font-semibold">{title}</div>
      {children && <div className="mt-1 max-w-sm text-[15px] text-slate">{children}</div>}
    </div>
  );
}

export function Avatar({ photo, name, size = 40 }: { photo?: string | null; name: string; size?: number }) {
  return photo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={photo} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
  ) : (
    <div className="grid shrink-0 place-items-center rounded-full bg-ink font-[family-name:var(--font-display)] font-semibold text-white" style={{ width: size, height: size, fontSize: size * 0.4 }}>
      {name.replace(/^(Dr\.?|Mr\.?|Ms\.?|Mrs\.?)\s+/i, "").slice(0, 1)}
    </div>
  );
}
