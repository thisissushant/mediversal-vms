/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { canDecide, canManage } from "@/lib/staff";
import { PASS_LABEL, passToken } from "@/lib/pass";
import { fmtDate, fmtDateTime, fmtDuration, utcToLocalInput } from "@/lib/time";
import { PageHeader, StatusPill } from "@/components/staff/ui";
import { ConfirmButton } from "@/components/staff/Chrome";
import { CopyButton } from "@/components/PassExtras";
import { Icon } from "@/components/Icon";
import {
  eraseBiometricAction,
  extendPassAction,
  reissueQrAction,
  revokePassAction,
  setBlacklistAction,
} from "../../../actions";

export const metadata = { title: "Pass" };

export default async function PassDetail({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireStaff();
  const { id } = await params;
  const pass = await db.pass.findUnique({
    where: { id },
    include: {
      visitor: { include: { passes: { orderBy: { createdAt: "desc" }, take: 10 } } },
      patient: true,
      host: true,
      decidedBy: true,
      visits: { orderBy: { checkInAt: "desc" }, take: 50, include: { staff: true } },
    },
  });
  if (!pass || !canManage(s, pass)) notFound();
  const audits = await db.auditLog.findMany({ where: { entityId: { in: [pass.id, pass.visitorId, ...pass.visits.map((v) => v.id)] } }, orderBy: { at: "desc" }, take: 20 });
  const token = passToken(pass);
  const link = `/p/${token}`;
  const qr = await QRCode.toString(token, { type: "svg", margin: 1, color: { dark: "#0B3474", light: "#FFFFFF" } });
  const v = pass.visitor;
  const security = s.role === "ADMIN" || s.role === "SECURITY";
  const here = `/staff/passes/${pass.id}`;
  const shareText = encodeURIComponent(`Your Mediversal visitor pass (${pass.ref}): `);

  return (
    <>
      <Link href="/staff/passes" className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-slate hover:text-blue">
        <Icon name="left" size={16} /> All passes
      </Link>
      <PageHeader
        kicker={`${PASS_LABEL[pass.type]} · ${pass.ref}`}
        title={v.name}
        sub={
          <span className="flex flex-wrap items-center gap-2">
            <StatusPill status={pass.status} />
            {v.blacklisted && <span className="pill pill-bad">Restricted: {v.blacklistReason}</span>}
            {v.faceErasedAt && <span className="pill">Face data erased {fmtDate(v.faceErasedAt)}</span>}
          </span>
        }
        actions={
          pass.status === "PENDING" && canDecide(s, pass) ? (
            <Link href="/staff/approvals" className="btn btn-primary">Review request</Link>
          ) : null
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="grid content-start gap-6">
          <section className="card-float grid gap-6 p-6 sm:grid-cols-[auto_1fr]">
            {v.photo ? (
              <img src={v.photo} alt="" className="h-28 w-28 rounded-full object-cover" />
            ) : (
              <div className="grid h-28 w-28 place-items-center rounded-full bg-paper text-slate"><Icon name="user" size={40} /></div>
            )}
            <dl className="grid content-start gap-2.5 text-[15px] sm:grid-cols-2">
              <Item k="Mobile" v={v.phone} />
              <Item k="Category" v={({ ICU_ATTENDANT: "ICU attendant", VENDOR: "Vendor", MEDICAL_REP: "Medical rep", GUEST: "Guest" } as Record<string, string>)[v.category]} />
              {v.company && <Item k="Company" v={v.company} />}
              {v.idType && <Item k="ID" v={`${v.idType} ••••${v.idLast4 || ""}`} />}
              {pass.type === "ICU" && pass.patient && (
                <>
                  <Item k="Patient" v={`${pass.patient.name} (${pass.patient.uhid})`} />
                  <Item k="Ward" v={`${pass.patient.unit} · Bed ${pass.patient.bed} · ${pass.patient.status.toLowerCase()}`} />
                  <Item k="Relation" v={pass.relation || "—"} />
                </>
              )}
              {pass.type === "MEETING" && <Item k="Meeting with" v={pass.host?.name || "—"} />}
              {pass.scheduledAt && <Item k="Scheduled" v={fmtDateTime(pass.scheduledAt)} />}
              {pass.preferredAt && !pass.scheduledAt && <Item k="Requested for" v={fmtDateTime(pass.preferredAt)} />}
              {pass.purpose && <Item k="Purpose" v={pass.purpose} />}
              {(pass.hostName || pass.hostDepartment) && <Item k="To meet" v={[pass.hostName, pass.hostDepartment].filter(Boolean).join(" · ")} />}
              {(pass.validFrom || pass.validUntil) && (
                <Item k="Valid" v={`${pass.validFrom ? fmtDateTime(pass.validFrom) : "—"} → ${pass.validUntil ? fmtDateTime(pass.validUntil) : pass.type === "ICU" ? "discharge" : "—"}`} />
              )}
              {pass.decidedBy && <Item k="Decided by" v={`${pass.decidedBy.name} · ${fmtDateTime(pass.decidedAt)}`} />}
              {pass.decisionNote && <Item k="Note" v={pass.decisionNote} />}
              <Item k="Registered" v={fmtDateTime(pass.createdAt)} />
              <Item k="Face consent" v={v.faceConsentAt ? fmtDateTime(v.faceConsentAt) : "—"} />
            </dl>
          </section>

          <section>
            <h2 className="mb-3 text-lg font-bold">Visits on this pass</h2>
            <div className="card overflow-x-auto">
              {pass.visits.length === 0 ? (
                <div className="p-6 text-slate">No visits yet.</div>
              ) : (
                <table className="table">
                  <thead>
                    <tr><th>In</th><th>Out</th><th>Duration</th><th>Gate</th><th>Method</th><th>Note</th></tr>
                  </thead>
                  <tbody>
                    {pass.visits.map((x) => (
                      <tr key={x.id}>
                        <td className="whitespace-nowrap">{fmtDateTime(x.checkInAt)}</td>
                        <td className="whitespace-nowrap">{x.checkOutAt ? fmtDateTime(x.checkOutAt) : <span className="pill pill-ok">Inside</span>}</td>
                        <td className="text-slate">{fmtDuration(x.checkInAt, x.checkOutAt || new Date())}</td>
                        <td className="text-slate">{x.gate}</td>
                        <td><span className="pill">{x.method}</span></td>
                        <td className="max-w-xs text-sm text-slate">{x.note || (x.staff ? `By ${x.staff.name}` : "")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>

          {audits.length > 0 && (
            <section>
              <h2 className="mb-3 text-lg font-bold">Audit trail</h2>
              <div className="card divide-y divide-line">
                {audits.map((a) => (
                  <div key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-2.5 text-sm">
                    <span className="font-mono text-xs text-slate">{fmtDateTime(a.at)}</span>
                    <span className="font-semibold">{a.action}</span>
                    <span className="ml-auto text-slate">{a.actor}</span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        <aside className="grid content-start gap-5">
          <div className="card-float p-5 text-center">
            <div className="mx-auto w-44 rounded-xl border border-line p-2 [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} />
            <div className="mt-2 font-mono text-xs tracking-[0.1em] text-slate">{pass.ref}</div>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <CopyButton text={link} label="Copy pass link" />
              <a className="btn btn-soft btn-sm" href={link} target="_blank" rel="noreferrer"><Icon name="ticket" size={16} /> Open</a>
              <a className="btn btn-soft btn-sm" target="_blank" rel="noreferrer" href={`https://wa.me/91${v.phone}?text=${shareText}`}>
                <Icon name="share" size={16} /> WhatsApp
              </a>
            </div>
            <p className="mt-2 text-xs text-slate">WhatsApp opens a chat with the visitor; paste the copied link.</p>
          </div>

          {pass.status === "ACTIVE" || pass.status === "EXPIRED" ? (
            <div className="card grid gap-3 p-5">
              <div className="label">Manage pass</div>
              {pass.type !== "ICU" && (
                <form action={extendPassAction} className="flex items-end gap-2">
                  <input type="hidden" name="passId" value={pass.id} />
                  <label className="field flex-1">
                    <span className="text-xs text-slate">Valid until</span>
                    <input type="date" name="validUntil" className="input !py-2" defaultValue={pass.validUntil ? utcToLocalInput(pass.validUntil).slice(0, 10) : ""} />
                  </label>
                  <button className="btn btn-soft btn-sm">Save</button>
                </form>
              )}
              {pass.status === "ACTIVE" && (
                <>
                  <form action={reissueQrAction}>
                    <input type="hidden" name="passId" value={pass.id} />
                    <ConfirmButton className="btn btn-soft btn-sm w-full" message="Issue a new QR? The current QR code will stop working.">
                      <Icon name="refresh" size={16} /> Issue new QR (lost phone / printout)
                    </ConfirmButton>
                  </form>
                  <form action={revokePassAction} className="grid gap-2">
                    <input type="hidden" name="passId" value={pass.id} />
                    <input name="note" className="input !py-2" placeholder="Reason for revoking" />
                    <ConfirmButton className="btn btn-danger btn-sm" message="Revoke this pass? The visitor will no longer be able to enter with it.">
                      <Icon name="x" size={16} /> Revoke pass
                    </ConfirmButton>
                  </form>
                </>
              )}
            </div>
          ) : null}

          {security && (
            <div className="card grid gap-3 p-5">
              <div className="label">Visitor record</div>
              {v.blacklisted ? (
                <form action={setBlacklistAction}>
                  <input type="hidden" name="visitorId" value={v.id} />
                  <input type="hidden" name="on" value="0" />
                  <input type="hidden" name="back" value={here} />
                  <button className="btn btn-soft btn-sm w-full">Remove restriction</button>
                </form>
              ) : (
                <form action={setBlacklistAction} className="grid gap-2">
                  <input type="hidden" name="visitorId" value={v.id} />
                  <input type="hidden" name="on" value="1" />
                  <input type="hidden" name="back" value={here} />
                  <input name="reason" className="input !py-2" placeholder="Reason (required)" />
                  <ConfirmButton className="btn btn-danger btn-sm" message="Restrict this visitor? All their passes will be revoked.">
                    <Icon name="alert" size={16} /> Restrict entry
                  </ConfirmButton>
                </form>
              )}
              {!v.faceErasedAt && v.faceDescriptor.length > 0 && (
                <form action={eraseBiometricAction}>
                  <input type="hidden" name="visitorId" value={v.id} />
                  <input type="hidden" name="back" value={here} />
                  <ConfirmButton className="btn btn-soft btn-sm w-full" message="Erase this visitor's photo and face template? They can still use their QR pass.">
                    <Icon name="trash" size={16} /> Erase face data (on request)
                  </ConfirmButton>
                </form>
              )}
              {v.passes.length > 1 && (
                <div className="mt-1 grid gap-1.5 text-sm">
                  <div className="eyebrow">Other passes</div>
                  {v.passes.filter((x) => x.id !== pass.id).map((x) => (
                    <Link key={x.id} href={`/staff/passes/${x.id}`} className="flex justify-between hover:text-blue">
                      <span>{PASS_LABEL[x.type]} · <span className="font-mono text-xs">{x.ref}</span></span>
                      <StatusPill status={x.status} />
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </>
  );
}

function Item({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="font-[family-name:var(--font-display)] text-[14px] font-semibold">{k}</dt>
      <dd className="text-slate">{v}</dd>
    </div>
  );
}
