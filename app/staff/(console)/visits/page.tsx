import Link from "next/link";
import type { PassType, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { PASS_LABEL } from "@/lib/pass";
import { fmtDuration, fmtDateTime, utcToLocalInput, zonedToUtc } from "@/lib/time";
import { Avatar, Empty, PageHeader, Stat } from "@/components/staff/ui";
import { Icon } from "@/components/Icon";

export const metadata = { title: "Visit log" };

export default async function Visits({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; type?: string }> }) {
  await requireStaff(["ADMIN", "SECURITY"]);
  const sp = await searchParams;
  const today = utcToLocalInput(new Date()).slice(0, 10);
  const from = /^\d{4}-\d{2}-\d{2}$/.test(sp.from || "") ? sp.from! : today;
  const to = /^\d{4}-\d{2}-\d{2}$/.test(sp.to || "") ? sp.to! : from;
  const type = (["ICU", "VENDOR", "MEDICAL_REP", "MEETING"] as PassType[]).find((t) => t === sp.type);
  const where: Prisma.VisitWhereInput = {
    checkInAt: { gte: zonedToUtc(`${from}T00:00`), lt: new Date(zonedToUtc(`${to}T00:00`).getTime() + 864e5) },
    ...(type ? { pass: { type } } : {}),
  };
  const [visits, manual] = await Promise.all([
    db.visit.findMany({ where, include: { visitor: true, pass: { include: { patient: true, host: true } }, staff: true }, orderBy: { checkInAt: "desc" }, take: 500 }),
    db.visit.count({ where: { ...where, staffId: { not: null } } }),
  ]);
  const count = (t: PassType) => visits.filter((v) => v.pass.type === t).length;

  return (
    <>
      <PageHeader
        kicker="Records"
        title="Visit log"
        sub={from === to ? `Visits on ${from}` : `Visits from ${from} to ${to}`}
        actions={
          <a className="btn btn-soft" href={`/api/staff/export?from=${from}&to=${to}`}>
            <Icon name="download" size={18} /> Export CSV
          </a>
        }
      />
      <form className="card mb-5 flex flex-wrap items-end gap-3 p-4">
        <label className="field"><span className="label text-[13px]">From</span><input type="date" name="from" defaultValue={from} className="input !py-2" /></label>
        <label className="field"><span className="label text-[13px]">To</span><input type="date" name="to" defaultValue={to} className="input !py-2" /></label>
        <label className="field">
          <span className="label text-[13px]">Type</span>
          <select name="type" defaultValue={type || ""} className="input !py-2">
            <option value="">All</option>
            {(["ICU", "VENDOR", "MEDICAL_REP", "MEETING"] as PassType[]).map((t) => <option key={t} value={t}>{PASS_LABEL[t]}</option>)}
          </select>
        </label>
        <button className="btn btn-primary">Show</button>
        <Link href="/staff/visits" className="btn btn-soft">Today</Link>
      </form>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="Total visits" value={visits.length} icon="door" />
        <Stat label="ICU" value={count("ICU")} icon="icu" tone="teal" />
        <Stat label="Vendors & MRs" value={count("VENDOR") + count("MEDICAL_REP")} icon="briefcase" tone="navy" />
        <Stat label="Meetings" value={count("MEETING")} icon="calendar" tone="navy" />
        <Stat label="Manual / override" value={manual} icon="shield" tone={manual ? "warn" : "navy"} />
      </div>

      <div className="card overflow-x-auto">
        {visits.length === 0 ? (
          <Empty icon="list" title="No visits in this period" />
        ) : (
          <table className="table">
            <thead>
              <tr><th>Visitor</th><th>Type</th><th>Where</th><th>In</th><th>Out</th><th>Gate · method</th><th>Note</th></tr>
            </thead>
            <tbody>
              {visits.map((v) => (
                <tr key={v.id}>
                  <td>
                    <Link href={`/staff/passes/${v.passId}`} className="flex items-center gap-3">
                      <Avatar photo={v.visitor.photo} name={v.visitor.name} size={28} />
                      <span className="font-semibold hover:text-blue">{v.visitor.name}</span>
                    </Link>
                  </td>
                  <td>{PASS_LABEL[v.pass.type]}</td>
                  <td className="text-slate">
                    {v.pass.type === "ICU" ? `${v.pass.patient?.unit} · ${v.pass.patient?.bed}` : v.pass.type === "MEETING" ? v.pass.host?.name : v.visitor.company}
                  </td>
                  <td className="whitespace-nowrap">{fmtDateTime(v.checkInAt)}</td>
                  <td className="whitespace-nowrap">
                    {v.checkOutAt ? <>{fmtDateTime(v.checkOutAt)} <span className="text-xs text-slate">· {fmtDuration(v.checkInAt, v.checkOutAt)}</span></> : <span className="pill pill-ok">Inside</span>}
                  </td>
                  <td className="whitespace-nowrap text-slate">{v.gate} · <span className="font-mono text-xs">{v.method}</span></td>
                  <td className="max-w-xs text-sm text-slate">{v.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
