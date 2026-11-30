import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { approvalScope } from "@/lib/staff";
import { PASS_LABEL } from "@/lib/pass";
import { fmtDateTime, fmtDuration, fmtTime, startOfLocalDay } from "@/lib/time";
import { Avatar, Empty } from "@/components/staff/ui";
import { Icon, type IconName } from "@/components/Icon";
import { checkoutVisitAction } from "../actions";

export const metadata = { title: "Today" };

type View = "inside" | "pending" | "expected" | "today";

export default async function Today({ searchParams }: { searchParams: Promise<{ view?: string; denied?: string }> }) {
  const s = await requireStaff();
  const sp = await searchParams;
  const today = startOfLocalDay();
  const tomorrow = new Date(today.getTime() + 864e5);
  const visitScope: Prisma.VisitWhereInput =
    s.role === "NURSE" ? { pass: { type: "ICU" } } : s.role === "EXECUTIVE" ? { pass: { type: "MEETING", hostId: s.id } } : {};
  const meetingScope: Prisma.PassWhereInput | null = s.role === "NURSE" ? null : s.role === "EXECUTIVE" ? { hostId: s.id } : {};

  const [inside, pending, expected, todayVisits, admitted] = await Promise.all([
    db.visit.findMany({
      where: { checkOutAt: null, ...visitScope },
      include: { visitor: true, pass: { include: { patient: true, host: true } } },
      orderBy: { checkInAt: "desc" },
      take: 60,
    }),
    db.pass.findMany({
      where: { status: "PENDING", ...approvalScope(s) },
      include: { visitor: true, patient: true, host: true },
      orderBy: { createdAt: "asc" },
      take: 30,
    }),
    meetingScope
      ? db.pass.findMany({
          where: { type: "MEETING", status: "ACTIVE", scheduledAt: { gte: today, lt: tomorrow }, visits: { none: {} }, ...meetingScope },
          include: { visitor: true, host: true },
          orderBy: { scheduledAt: "asc" },
        })
      : Promise.resolve([]),
    db.visit.findMany({
      where: { checkInAt: { gte: today }, ...visitScope },
      include: { visitor: true, pass: { include: { patient: true, host: true } } },
      orderBy: { checkInAt: "desc" },
      take: 60,
    }),
    db.patient.count({ where: { status: "ADMITTED" } }),
  ]);

  const defaultView: View = s.role === "EXECUTIVE" ? (pending.length ? "pending" : "expected") : "inside";
  const view = (["inside", "pending", "expected", "today"] as View[]).find((v) => v === sp.view) || defaultView;
  const canCheckout = s.role !== "EXECUTIVE";
  const first = s.name.startsWith("Dr") ? s.name.split(" ").slice(0, 2).join(" ") : s.name.split(" ")[0];

  const chips: [View, string, number][] = [
    ["inside", "Inside now", inside.length],
    ["pending", "Awaiting you", pending.length],
    ...(meetingScope ? ([["expected", "Expected today", expected.length]] as [View, string, number][]) : []),
    ["today", "Checked in today", todayVisits.length],
  ];

  const where = (p: {
    type: string;
    patient?: { unit: string; bed: string } | null;
    host?: { name: string } | null;
    hostDepartment?: string | null;
    hostName?: string | null;
    purpose?: string | null;
  }) => (p.type === "ICU" ? `${p.patient?.unit} · Bed ${p.patient?.bed}` : p.type === "MEETING" ? `With ${p.host?.name}` : p.hostDepartment || p.hostName || p.purpose || "—");

  return (
    <>
      <div className="mb-10">
        <h1 className="text-[32px] font-bold leading-tight sm:text-[36px]">Welcome back, {first}</h1>
        {sp.denied && <div className="notice notice-warn mt-4">That page isn&apos;t available for your role.</div>}
      </div>

      <div className="mb-5 flex items-baseline justify-between gap-4">
        <h2 className="text-[24px] font-semibold">Today</h2>
        {(s.role === "ADMIN" || s.role === "SECURITY") && (
          <Link href="/staff/visits" className="link text-[15px]">
            All visits
          </Link>
        )}
      </div>
      <div className="mb-8 flex flex-wrap gap-2.5">
        {chips.map(([v, label, n]) => (
          <Link key={v} href={`/staff?view=${v}`} scroll={false} className={`chip !px-4 !py-2.5 ${view === v ? "is-active" : ""}`}>
            {label} ({n})
          </Link>
        ))}
      </div>

      {view === "inside" &&
        (inside.length === 0 ? (
          <EmptyBox icon="users" title="No visitors inside right now">
            Visitors appear here the moment they check in at a kiosk or the gate desk.
          </EmptyBox>
        ) : (
          <Grid>
            {inside.map((v) => (
              <ResCard
                key={v.id}
                status={<span className="text-ok">Inside · {fmtDuration(v.checkInAt)}</span>}
                name={v.visitor.name}
                photo={v.visitor.photo}
                lines={[PASS_LABEL[v.pass.type], where(v.pass), `In at ${fmtTime(v.checkInAt)} · ${v.gate}${v.staffId ? " · manual" : ""}`]}
                href={`/staff/passes/${v.passId}`}
                action={
                  canCheckout ? (
                    <form action={checkoutVisitAction}>
                      <input type="hidden" name="visitId" value={v.id} />
                      <input type="hidden" name="back" value="/staff?view=inside" />
                      <button className="btn btn-soft w-full">Check out</button>
                    </form>
                  ) : null
                }
              />
            ))}
          </Grid>
        ))}

      {view === "pending" &&
        (pending.length === 0 ? (
          <EmptyBox icon="check" title="You're all caught up">
            New requests appear here instantly.
          </EmptyBox>
        ) : (
          <Grid>
            {pending.map((p) => (
              <ResCard
                key={p.id}
                status={<span className="text-warn">Awaiting approval</span>}
                name={p.visitor.name}
                photo={p.visitor.photo}
                lines={[PASS_LABEL[p.type] + (p.visitor.company ? ` · ${p.visitor.company}` : ""), where(p), `Requested ${fmtDateTime(p.createdAt)}`]}
                href={`/staff/passes/${p.id}`}
                action={
                  <Link href={`/staff/approvals?type=${p.type}`} className="btn btn-dark w-full">
                    Review
                  </Link>
                }
              />
            ))}
          </Grid>
        ))}

      {view === "expected" &&
        (expected.length === 0 ? (
          <EmptyBox icon="calendar" title="No more guests expected today">
            Approved meetings and invites for today appear here until the guest arrives.
          </EmptyBox>
        ) : (
          <Grid>
            {expected.map((p) => (
              <ResCard
                key={p.id}
                status={<span className="text-blue">Arriving {fmtTime(p.scheduledAt)}</span>}
                name={p.visitor.name}
                photo={p.visitor.photo}
                lines={[p.visitor.company || "Guest", p.purpose || "Meeting", s.role === "EXECUTIVE" ? p.visitor.phone : `With ${p.host?.name}`]}
                href={`/staff/passes/${p.id}`}
                action={
                  <Link href={`/staff/passes/${p.id}`} className="btn btn-soft w-full">
                    View pass
                  </Link>
                }
              />
            ))}
          </Grid>
        ))}

      {view === "today" &&
        (todayVisits.length === 0 ? (
          <EmptyBox icon="door" title="No check-ins yet today" />
        ) : (
          <div className="card overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Visitor</th>
                  <th>Visit</th>
                  <th>In</th>
                  <th>Out</th>
                  <th>How</th>
                </tr>
              </thead>
              <tbody>
                {todayVisits.map((v) => (
                  <tr key={v.id}>
                    <td>
                      <Link href={`/staff/passes/${v.passId}`} className="flex items-center gap-3 font-semibold hover:underline">
                        <Avatar photo={v.visitor.photo} name={v.visitor.name} size={36} /> {v.visitor.name}
                      </Link>
                    </td>
                    <td className="text-slate">
                      {PASS_LABEL[v.pass.type]} · {where(v.pass)}
                    </td>
                    <td>{fmtTime(v.checkInAt)}</td>
                    <td>{v.checkOutAt ? fmtTime(v.checkOutAt) : <span className="pill pill-ok">Inside</span>}</td>
                    <td className="text-slate">
                      {v.method.toLowerCase()} · {v.gate}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {s.role !== "EXECUTIVE" && (
        <section className="mt-14 border-t border-line pt-10">
          <h2 className="mb-5 text-[22px] font-semibold">At a glance</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Glance icon="users" value={inside.length} label="Visitors inside" />
            <Glance icon="door" value={todayVisits.length} label="Check-ins today" />
            <Glance icon="inbox" value={pending.length} label="Awaiting your decision" href="/staff/approvals" />
            <Glance icon="bed" value={admitted} label="ICU patients admitted" href="/staff/patients" />
          </div>
        </section>
      )}
    </>
  );
}

function Grid({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{children}</div>;
}

function ResCard({
  status,
  name,
  photo,
  lines,
  href,
  action,
}: {
  status: React.ReactNode;
  name: string;
  photo: string | null;
  lines: string[];
  href: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="card flex flex-col overflow-hidden transition-shadow hover:shadow-[var(--shadow-float)] fade-up">
      <Link href={href} className="flex-1 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="font-[family-name:var(--font-display)] text-[14px] font-semibold">{status}</div>
            <div className="mt-2 truncate font-[family-name:var(--font-display)] text-[19px] font-semibold">{name}</div>
          </div>
          <Avatar photo={photo} name={name} size={48} />
        </div>
        <div className="mt-1 grid gap-0.5 text-[14.5px] text-slate">
          {lines.map((l, i) => (
            <div key={i} className="truncate">
              {l}
            </div>
          ))}
        </div>
      </Link>
      {action && <div className="border-t border-line p-4">{action}</div>}
    </div>
  );
}

function EmptyBox({ icon, title, children }: { icon: IconName; title: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-paper">
      <Empty icon={icon} title={title}>
        {children}
      </Empty>
    </div>
  );
}

function Glance({ icon, value, label, href }: { icon: IconName; value: number; label: string; href?: string }) {
  const body = (
    <div className="card h-full p-5 transition-shadow hover:shadow-[var(--shadow-soft)]">
      <Icon name={icon} size={22} className="text-slate" />
      <div className="mt-3 font-[family-name:var(--font-display)] text-[30px] font-bold leading-none">{value}</div>
      <div className="mt-1.5 text-[14px] text-slate">{label}</div>
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}
