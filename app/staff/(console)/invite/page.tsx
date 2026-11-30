import Link from "next/link";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { fmtDateTime, utcToLocalInput } from "@/lib/time";
import { PageHeader, StatusPill } from "@/components/staff/ui";
import { Icon } from "@/components/Icon";
import { inviteGuestAction } from "../../actions";

export const metadata = { title: "Invite a guest" };

export default async function Invite() {
  const s = await requireStaff(["ADMIN", "EXECUTIVE"]);
  const [execs, mine] = await Promise.all([
    s.role === "ADMIN" ? db.staff.findMany({ where: { role: "EXECUTIVE", active: true }, orderBy: { name: "asc" } }) : Promise.resolve([]),
    db.pass.findMany({
      where: { type: "MEETING", decisionNote: "Pre-approved invite", ...(s.role === "EXECUTIVE" ? { hostId: s.id } : {}), scheduledAt: { gte: new Date(Date.now() - 864e5) } },
      include: { visitor: true, host: true },
      orderBy: { scheduledAt: "asc" },
      take: 20,
    }),
  ]);
  const soon = new Date(Date.now() + 2 * 3600e3);
  soon.setUTCMinutes(soon.getUTCMinutes() < 30 ? 30 : 60, 0, 0);
  return (
    <>
      <PageHeader kicker="Management" title="Invite a guest" sub="Pre-approve a visitor. They get a QR pass on their phone and walk straight in — no kiosk registration needed." />
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <form action={inviteGuestAction} className="card grid gap-4 p-6 sm:grid-cols-2">
          {s.role === "ADMIN" && (
            <label className="field sm:col-span-2">
              <span className="label text-[13px]">Meeting with</span>
              <select name="hostId" className="input" required>
                {execs.map((e) => <option key={e.id} value={e.id}>{e.name}{e.designation ? ` — ${e.designation}` : ""}</option>)}
              </select>
            </label>
          )}
          <label className="field"><span className="label text-[13px]">Guest name</span><input name="name" className="input" required /></label>
          <label className="field"><span className="label text-[13px]">Guest mobile</span><input name="phone" className="input" inputMode="numeric" maxLength={10} required /></label>
          <label className="field"><span className="label text-[13px]">Organisation <small>optional</small></span><input name="company" className="input" /></label>
          <label className="field"><span className="label text-[13px]">Date & time</span><input type="datetime-local" name="scheduledAt" className="input" defaultValue={utcToLocalInput(soon)} required /></label>
          <label className="field sm:col-span-2"><span className="label text-[13px]">Purpose</span><input name="purpose" className="input" placeholder="e.g. Partnership discussion" /></label>
          <div className="sm:col-span-2"><button className="btn btn-accent btn-lg"><Icon name="calendar" size={20} /> Create invite</button></div>
        </form>
        <section>
          <h2 className="mb-3 text-lg font-bold">Upcoming invites</h2>
          <div className="card divide-y divide-line">
            {mine.length === 0 && <div className="p-5 text-sm text-slate">No upcoming invites.</div>}
            {mine.map((p) => (
              <Link key={p.id} href={`/staff/passes/${p.id}`} className="block px-5 py-3 hover:bg-[#f7fafc]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{p.visitor.name}</span>
                  <StatusPill status={p.status} />
                </div>
                <div className="text-sm text-slate">{fmtDateTime(p.scheduledAt)}{s.role === "ADMIN" ? ` · ${p.host?.name}` : ""}</div>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
