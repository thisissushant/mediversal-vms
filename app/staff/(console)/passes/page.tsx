import Link from "next/link";
import type { PassStatus, PassType, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { passScope } from "@/lib/staff";
import { normalizePhone, PASS_LABEL } from "@/lib/pass";
import { fmtDate, fmtDateTime } from "@/lib/time";
import { Avatar, Empty, PageHeader, StatusPill } from "@/components/staff/ui";
import { Icon } from "@/components/Icon";

export const metadata = { title: "Passes" };

const TYPES: PassType[] = ["ICU", "VENDOR", "MEDICAL_REP", "MEETING"];
const STATUSES: PassStatus[] = ["ACTIVE", "PENDING", "EXPIRED", "REVOKED", "REJECTED"];

export default async function Passes({ searchParams }: { searchParams: Promise<{ q?: string; type?: string; status?: string; page?: string }> }) {
  const s = await requireStaff(["ADMIN", "SECURITY", "NURSE"]);
  const sp = await searchParams;
  const q = (sp.q || "").trim();
  const page = Math.max(1, Number(sp.page) || 1);
  const where: Prisma.PassWhereInput = {
    ...passScope(s),
    ...(TYPES.includes(sp.type as PassType) ? { type: sp.type as PassType } : {}),
    ...(STATUSES.includes(sp.status as PassStatus) ? { status: sp.status as PassStatus } : {}),
    ...(q
      ? {
          OR: [
            { ref: { contains: q.toUpperCase() } },
            { visitor: { name: { contains: q, mode: "insensitive" } } },
            { visitor: { company: { contains: q, mode: "insensitive" } } },
            ...(normalizePhone(q).length >= 4 ? [{ visitor: { phone: { contains: normalizePhone(q) } } }] : []),
            { patient: { OR: [{ uhid: { contains: q.toUpperCase() } }, { name: { contains: q, mode: "insensitive" as const } }] } },
          ],
        }
      : {}),
  };
  const take = 30;
  const [passes, total] = await Promise.all([
    db.pass.findMany({
      where,
      include: { visitor: true, patient: true, host: true, visits: { orderBy: { checkInAt: "desc" }, take: 1 } },
      orderBy: { createdAt: "desc" },
      take,
      skip: (page - 1) * take,
    }),
    db.pass.count({ where }),
  ]);
  const qs = (patch: Record<string, string | undefined>) => {
    const n = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, ...patch })) if (v) n.set(k, String(v));
    return `/staff/passes?${n}`;
  };

  return (
    <>
      <PageHeader kicker="Passes" title="Visitor passes" sub={`${total} pass${total === 1 ? "" : "es"}${q ? ` matching “${q}”` : ""}`} />
      <form className="card mb-5 grid gap-3 p-4 md:grid-cols-[1fr_180px_180px_auto]">
        <input className="input" name="q" defaultValue={q} placeholder="Name, mobile, company, MV- ref, UHID…" />
        <select className="input" name="type" defaultValue={sp.type || ""}>
          <option value="">All types</option>
          {TYPES.filter((t) => s.role !== "NURSE" || t === "ICU").map((t) => (
            <option key={t} value={t}>{PASS_LABEL[t]}</option>
          ))}
        </select>
        <select className="input" name="status" defaultValue={sp.status || ""}>
          <option value="">Any status</option>
          {STATUSES.map((t) => (
            <option key={t} value={t}>{t[0] + t.slice(1).toLowerCase()}</option>
          ))}
        </select>
        <button className="btn btn-primary"><Icon name="search" size={18} /> Search</button>
      </form>

      <div className="card overflow-x-auto">
        {passes.length === 0 ? (
          <Empty icon="ticket" title="No passes found">Try a different search or filter.</Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Visitor</th>
                <th>Pass</th>
                <th>For</th>
                <th>Status</th>
                <th>Valid until</th>
                <th>Last visit</th>
              </tr>
            </thead>
            <tbody>
              {passes.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link href={`/staff/passes/${p.id}`} className="flex items-center gap-3">
                      <Avatar photo={p.visitor.photo} name={p.visitor.name} size={32} />
                      <span>
                        <span className="block font-semibold hover:text-blue">
                          {p.visitor.name}
                          {p.visitor.blacklisted && <span className="pill pill-bad ml-2">Restricted</span>}
                        </span>
                        <span className="text-xs text-slate">{p.visitor.phone}</span>
                      </span>
                    </Link>
                  </td>
                  <td>
                    <div className="font-semibold">{PASS_LABEL[p.type]}</div>
                    <div className="mono-ref">{p.ref}</div>
                  </td>
                  <td className="max-w-[240px] text-slate">
                    {p.type === "ICU"
                      ? `${p.patient?.unit} · ${p.patient?.bed} · ${p.patient?.name}`
                      : p.type === "MEETING"
                        ? `${p.host?.name}${p.scheduledAt ? " · " + fmtDateTime(p.scheduledAt) : ""}`
                        : [p.visitor.company, p.purpose].filter(Boolean).join(" · ")}
                  </td>
                  <td><StatusPill status={p.status} /></td>
                  <td className="whitespace-nowrap text-slate">{p.validUntil ? fmtDate(p.validUntil) : p.type === "ICU" && p.status === "ACTIVE" ? "Discharge" : "—"}</td>
                  <td className="whitespace-nowrap text-slate">{p.visits[0] ? fmtDateTime(p.visits[0].checkInAt) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {total > take && (
        <div className="mt-4 flex items-center justify-between text-sm text-slate">
          <span>Page {page} of {Math.ceil(total / take)}</span>
          <div className="flex gap-2">
            {page > 1 && <Link className="btn btn-soft btn-sm" href={qs({ page: String(page - 1) })}>Previous</Link>}
            {page * take < total && <Link className="btn btn-soft btn-sm" href={qs({ page: String(page + 1) })}>Next</Link>}
          </div>
        </div>
      )}
    </>
  );
}
