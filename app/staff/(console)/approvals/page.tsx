import Link from "next/link";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { approvalScope } from "@/lib/staff";
import { PASS_LABEL } from "@/lib/pass";
import { getSettings } from "@/lib/settings";
import { fmtDateTime, utcToLocalInput } from "@/lib/time";
import { Avatar, Empty, PageHeader } from "@/components/staff/ui";
import { Icon } from "@/components/Icon";
import { approvePassAction, rejectPassAction } from "../../actions";

export const metadata = { title: "Approvals" };

export default async function Approvals({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const s = await requireStaff();
  const { type } = await searchParams;
  const settings = await getSettings();
  const scope = approvalScope(s);
  const all = await db.pass.findMany({
    where: { status: "PENDING", ...scope },
    include: {
      visitor: { include: { _count: { select: { visits: true } } } },
      patient: { include: { _count: { select: { passes: { where: { status: { in: ["ACTIVE", "PENDING"] } } } } } } },
      host: true,
    },
    orderBy: { createdAt: "asc" },
  });
  const types = [...new Set(all.map((p) => p.type))];
  const pending = type ? all.filter((p) => p.type === type) : all;
  const recent = await db.pass.findMany({
    where: { status: { in: ["ACTIVE", "REJECTED"] }, decidedAt: { not: null }, ...scope },
    include: { visitor: true, decidedBy: true },
    orderBy: { decidedAt: "desc" },
    take: 8,
  });

  const intro =
    s.role === "EXECUTIVE"
      ? "Meeting requests addressed to you. Approving issues the visitor an entry QR valid around the time you set."
      : s.role === "NURSE"
        ? "ICU attendant passes that need the nurse station — usually because the patient's attendant limit is reached."
        : s.role === "SECURITY"
          ? "One-time verification for vendors and medical representatives. Check their ID before approving."
          : "Everything awaiting a decision across the hospital.";

  return (
    <>
      <PageHeader kicker="Approvals" title={s.role === "EXECUTIVE" ? "Meeting requests" : "Awaiting approval"} sub={intro} />

      {types.length > 1 && (
        <div className="mb-5 flex flex-wrap gap-2">
          <Link href="/staff/approvals" className={`chip ${!type ? "is-active" : ""}`}>
            All · {all.length}
          </Link>
          {types.map((t) => (
            <Link key={t} href={`/staff/approvals?type=${t}`} className={`chip ${type === t ? "is-active" : ""}`}>
              {PASS_LABEL[t]} · {all.filter((p) => p.type === t).length}
            </Link>
          ))}
        </div>
      )}

      {pending.length === 0 ? (
        <div className="card">
          <Empty icon="check" title="You're all caught up">New requests appear here instantly{s.role === "EXECUTIVE" ? " and are sent to your phone if notifications are set up" : ""}.</Empty>
        </div>
      ) : (
        <div className="grid gap-5">
          {pending.map((p) => {
            const defaultAt = p.preferredAt && p.preferredAt > new Date() ? p.preferredAt : nextSlot();
            return (
              <article key={p.id} className="card overflow-hidden transition-shadow hover:shadow-[var(--shadow-float)] fade-up">
                <div className="grid gap-5 p-5 md:grid-cols-[auto_1fr]">
                  <Avatar photo={p.visitor.photo} name={p.visitor.name} size={72} />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="kicker">{PASS_LABEL[p.type]}</span>
                      <span className="mono-ref">{p.ref}</span>
                      <span className="text-xs text-slate">· requested {fmtDateTime(p.createdAt)}</span>
                    </div>
                    <h3 className="mt-1 text-[22px] font-semibold">{p.visitor.name}</h3>
                    <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-[14.5px] text-slate">
                      <span className="inline-flex items-center gap-1.5"><Icon name="phone" size={15} /> {p.visitor.phone}</span>
                      {p.visitor.company && <span className="inline-flex items-center gap-1.5"><Icon name="briefcase" size={15} /> {p.visitor.company}</span>}
                      {p.visitor.idType && <span>{p.visitor.idType} ••••{p.visitor.idLast4}</span>}
                      <span>{p.visitor._count.visits ? `${p.visitor._count.visits} earlier visit${p.visitor._count.visits > 1 ? "s" : ""}` : "First visit"}</span>
                    </div>
                    <dl className="mt-4 grid gap-2 text-[15px] sm:grid-cols-2">
                      {p.type === "ICU" && p.patient && (
                        <>
                          <Row k="Patient" v={`${p.patient.name} · ${p.patient.uhid}`} />
                          <Row k="Ward" v={`${p.patient.unit} · Bed ${p.patient.bed}`} />
                          <Row k="Relation" v={p.relation || "—"} />
                          <Row k="Attendants" v={`${p.patient._count.passes} registered · limit ${p.patient.maxAttendants}`} warn={p.patient._count.passes > p.patient.maxAttendants} />
                        </>
                      )}
                      {p.purpose && <Row k="Purpose" v={p.purpose} wide />}
                      {(p.hostName || p.hostDepartment) && <Row k="To meet" v={[p.hostName, p.hostDepartment].filter(Boolean).join(" · ")} />}
                      {p.type === "MEETING" && s.role === "ADMIN" && <Row k="With" v={p.host?.name || "—"} />}
                      {p.preferredAt && <Row k="Prefers" v={fmtDateTime(p.preferredAt)} />}
                      {p.decisionNote && <Row k="Note" v={p.decisionNote} warn />}
                    </dl>
                  </div>
                </div>

                <div className="grid gap-3 border-t border-line bg-paper p-5 lg:grid-cols-[1fr_auto]">
                  <form action={approvePassAction} className="flex flex-wrap items-end gap-3">
                    <input type="hidden" name="passId" value={p.id} />
                    {p.type === "MEETING" && (
                      <label className="field">
                        <span className="label text-[13px]">Meeting time</span>
                        <input type="datetime-local" name="scheduledAt" className="input !py-2" defaultValue={utcToLocalInput(defaultAt)} required />
                      </label>
                    )}
                    {(p.type === "VENDOR" || p.type === "MEDICAL_REP") && (
                      <label className="field">
                        <span className="label text-[13px]">Valid for (days)</span>
                        <input type="number" name="days" min={1} max={365} className="input w-28 !py-2" defaultValue={p.type === "VENDOR" ? settings.vendorPassDays : settings.mrPassDays} />
                      </label>
                    )}
                    <label className="field min-w-48 flex-1">
                      <span className="label text-[13px]">Note to visitor <small>optional</small></span>
                      <input name="note" className="input !py-2" placeholder={p.type === "MEETING" ? "e.g. Please come to the 3rd floor admin office" : ""} />
                    </label>
                    <button className="btn btn-accent">
                      <Icon name="check" size={18} /> Approve
                    </button>
                  </form>
                  <form action={rejectPassAction} className="flex items-end gap-2">
                    <input type="hidden" name="passId" value={p.id} />
                    <label className="field">
                      <span className="label text-[13px]">Reason <small>optional</small></span>
                      <input name="note" className="input !py-2" placeholder={p.type === "MEETING" ? "e.g. Please email the office" : ""} />
                    </label>
                    <button className="btn btn-danger">
                      <Icon name="x" size={18} /> Decline
                    </button>
                  </form>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {recent.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 text-lg font-bold">Recently decided</h2>
          <div className="card divide-y divide-line">
            {recent.map((p) => (
              <Link key={p.id} href={`/staff/passes/${p.id}`} className="flex items-center gap-3 px-5 py-3.5 hover:bg-paper">
                <span className={`pill ${p.status === "ACTIVE" ? "pill-ok" : "pill-bad"}`}>{p.status === "ACTIVE" ? "Approved" : "Declined"}</span>
                <span className="font-semibold">{p.visitor.name}</span>
                <span className="text-sm text-slate">{PASS_LABEL[p.type]}</span>
                <span className="ml-auto text-xs text-slate">
                  {p.decidedBy?.name} · {fmtDateTime(p.decidedAt)}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function Row({ k, v, wide, warn }: { k: string; v: string; wide?: boolean; warn?: boolean }) {
  return (
    <div className={`flex gap-3 ${wide ? "sm:col-span-2" : ""}`}>
      <dt className="eyebrow !mb-0 w-24 shrink-0 pt-1">{k}</dt>
      <dd className={warn ? "font-semibold text-warn" : "font-semibold"}>{v}</dd>
    </div>
  );
}

function nextSlot() {
  const d = new Date(Date.now() + 60 * 60e3);
  d.setUTCMinutes(d.getUTCMinutes() < 30 ? 30 : 60, 0, 0);
  return d;
}
