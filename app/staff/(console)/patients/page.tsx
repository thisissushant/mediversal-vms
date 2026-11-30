import Link from "next/link";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { fmtDate, fmtDateTime } from "@/lib/time";
import { Empty, PageHeader } from "@/components/staff/ui";
import { ConfirmButton } from "@/components/staff/Chrome";
import { Icon } from "@/components/Icon";
import { dischargePatientAction, savePatientAction } from "../../actions";

export const metadata = { title: "ICU patients" };

type P = { id?: string; uhid?: string; name?: string; unit?: string; bed?: string; maxAttendants?: number; maxConcurrent?: number; notes?: string | null };

function PatientForm({ p, units }: { p?: P; units: string[] }) {
  return (
    <form action={savePatientAction} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
      {p?.id && <input type="hidden" name="id" value={p.id} />}
      <label className="field">
        <span className="label text-[13px]">UHID</span>
        <input name="uhid" className="input !py-2 uppercase" defaultValue={p?.uhid} required />
      </label>
      <label className="field lg:col-span-2">
        <span className="label text-[13px]">Patient name</span>
        <input name="name" className="input !py-2" defaultValue={p?.name} required />
      </label>
      <label className="field">
        <span className="label text-[13px]">Unit</span>
        <input name="unit" className="input !py-2 uppercase" defaultValue={p?.unit} list="icu-units" placeholder="MICU" required />
      </label>
      <label className="field">
        <span className="label text-[13px]">Bed</span>
        <input name="bed" className="input !py-2 uppercase" defaultValue={p?.bed} required />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="field">
          <span className="label text-[13px]" title="Registered attendant passes">Attendants</span>
          <input name="maxAttendants" type="number" min={1} max={10} className="input !py-2" defaultValue={p?.maxAttendants ?? 3} />
        </label>
        <label className="field">
          <span className="label text-[13px]" title="Visitors at bedside at the same time">At once</span>
          <input name="maxConcurrent" type="number" min={1} max={5} className="input !py-2" defaultValue={p?.maxConcurrent ?? 1} />
        </label>
      </div>
      <label className="field sm:col-span-2 lg:col-span-5">
        <span className="label text-[13px]">Note for gate staff <small>optional</small></span>
        <input name="notes" className="input !py-2" defaultValue={p?.notes || ""} placeholder="e.g. Isolation — no visitors under 12" />
      </label>
      <div className="flex items-end">
        <button className="btn btn-primary w-full">{p?.id ? "Save" : <><Icon name="plus" size={18} /> Admit</>}</button>
      </div>
      <datalist id="icu-units">
        {units.map((u) => <option key={u} value={u} />)}
      </datalist>
    </form>
  );
}

export default async function Patients({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const s = await requireStaff(["ADMIN", "SECURITY", "NURSE"]);
  const { edit } = await searchParams;
  const canEdit = s.role === "ADMIN" || s.role === "NURSE";
  const [patients, discharged] = await Promise.all([
    db.patient.findMany({
      where: { status: "ADMITTED" },
      include: {
        passes: {
          where: { status: { in: ["ACTIVE", "PENDING"] } },
          include: { visitor: { select: { name: true } }, visits: { where: { checkOutAt: null }, select: { id: true } } },
        },
      },
      orderBy: [{ unit: "asc" }, { bed: "asc" }],
    }),
    db.patient.findMany({ where: { status: "DISCHARGED" }, orderBy: { dischargedAt: "desc" }, take: 8 }),
  ]);
  const units = [...new Set(patients.map((p) => p.unit))];
  const editing = edit && canEdit ? patients.find((p) => p.id === edit) : undefined;

  return (
    <>
      <PageHeader
        kicker="ICU"
        title="ICU patients"
        sub="Visitors can only register for patients listed here. Discharging a patient closes all their attendant passes."
      />

      {editing && (
        <div className="card mb-6 border-blue p-5">
          <div className="mb-4 flex items-center justify-between">
            <div className="label">Editing {editing.name}</div>
            <Link href="/staff/patients" className="text-sm font-semibold text-slate hover:text-blue">Cancel</Link>
          </div>
          <PatientForm p={editing} units={units} />
        </div>
      )}

      {canEdit && !editing && (
        <details className="card mb-6 p-5" open={patients.length === 0}>
          <summary className="link cursor-pointer list-none">+ Admit a patient to ICU</summary>
          <div className="mt-4">
            <PatientForm units={units} />
          </div>
          <p className="mt-3 text-xs text-slate">Tip: your HIS can push admissions and discharges automatically to <code className="font-mono">/api/integrations/his/patients</code> (see README).</p>
        </details>
      )}

      <div className="card overflow-x-auto">
        {patients.length === 0 ? (
          <Empty icon="bed" title="No ICU patients">Add patients so their family can register as visitors.</Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Unit · Bed</th>
                <th>Patient</th>
                <th>Attendants</th>
                <th>At bedside</th>
                <th>Admitted</th>
                {canEdit && <th />}
              </tr>
            </thead>
            <tbody>
              {patients.map((p) => {
                const active = p.passes.filter((x) => x.status === "ACTIVE");
                const pending = p.passes.filter((x) => x.status === "PENDING");
                const inside = p.passes.reduce((n, x) => n + x.visits.length, 0);
                return (
                  <tr key={p.id} className="align-top">
                    <td className="whitespace-nowrap">
                      <span className="font-mono text-[13px] font-medium text-navy">{p.unit}</span> · <b>{p.bed}</b>
                    </td>
                    <td>
                      <div className="font-semibold">{p.name}</div>
                      <div className="mono-ref">{p.uhid}</div>
                      {p.notes && <div className="mt-1 text-xs text-warn">{p.notes}</div>}
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        {active.map((x) => (
                          <Link key={x.id} href={`/staff/passes/${x.id}`} className="pill hover:border-blue">{x.visitor.name.split(" ")[0]} · {x.relation}</Link>
                        ))}
                        {pending.map((x) => (
                          <Link key={x.id} href="/staff/approvals" className="pill pill-warn">{x.visitor.name.split(" ")[0]} · pending</Link>
                        ))}
                      </div>
                      <div className="mt-1 text-xs text-slate">{active.length + pending.length} of {p.maxAttendants}</div>
                    </td>
                    <td>
                      <span className={`pill ${inside >= p.maxConcurrent ? "pill-warn" : inside ? "pill-ok" : ""}`}>{inside} / {p.maxConcurrent}</span>
                    </td>
                    <td className="whitespace-nowrap text-slate">{fmtDate(p.admittedAt)}</td>
                    {canEdit && (
                      <td className="whitespace-nowrap text-right">
                        <Link href={`/staff/patients?edit=${p.id}`} className="btn btn-soft btn-sm">Edit</Link>{" "}
                        <form action={dischargePatientAction} className="inline">
                          <input type="hidden" name="id" value={p.id} />
                          <ConfirmButton className="btn btn-soft btn-sm" message={`Discharge ${p.name}? Their attendant passes will stop working.`}>
                            Discharge
                          </ConfirmButton>
                        </form>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {discharged.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-bold">Recently discharged</h2>
          <div className="card divide-y divide-line">
            {discharged.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center gap-3 px-5 py-2.5 text-sm">
                <span className="mono-ref">{p.uhid}</span>
                <span className="font-semibold">{p.name}</span>
                <span className="text-slate">{p.unit} · {p.bed}</span>
                <span className="ml-auto text-slate">{fmtDateTime(p.dischargedAt)}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate">To re-admit, add the patient again with the same UHID.</p>
        </section>
      )}
    </>
  );
}
