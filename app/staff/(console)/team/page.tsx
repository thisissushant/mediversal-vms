import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/staff";
import { PageHeader } from "@/components/staff/ui";
import { Icon } from "@/components/Icon";
import { createStaffAction, resetStaffPasswordAction, toggleStaffAction } from "../../actions";

export const metadata = { title: "Staff accounts" };

export default async function Team() {
  const me = await requireStaff(["ADMIN"]);
  const staff = await db.staff.findMany({ orderBy: [{ active: "desc" }, { role: "asc" }, { name: "asc" }] });
  return (
    <>
      <PageHeader kicker="Admin" title="Staff accounts" sub="Who can sign in, and what they can do." />

      <div className="mb-6 grid gap-3 text-sm sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Administrator", "Everything, including settings and staff accounts."],
          ["Security desk", "Gate desk, overrides, vendor & MR approvals, visit log, kiosk setup."],
          ["ICU nurse station", "ICU patients and attendant approvals."],
          ["Management", "Approves meeting requests addressed to them; invites guests. Listed on the kiosk."],
        ].map(([t, d]) => (
          <div key={t} className="rounded-xl border border-line bg-white p-4">
            <div className="font-[family-name:var(--font-display)] font-bold">{t}</div>
            <div className="text-slate">{d}</div>
          </div>
        ))}
      </div>

      <details className="card mb-6 p-5">
        <summary className="link cursor-pointer list-none">+ Add a staff member</summary>
        <form action={createStaffAction} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="field"><span className="label text-[13px]">Full name</span><input name="name" className="input !py-2" required /></label>
          <label className="field"><span className="label text-[13px]">Work email</span><input name="email" type="email" className="input !py-2" required /></label>
          <label className="field">
            <span className="label text-[13px]">Role</span>
            <select name="role" className="input !py-2" defaultValue="SECURITY">
              {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="field"><span className="label text-[13px]">Designation <small>shown on kiosk for management</small></span><input name="designation" className="input !py-2" placeholder="e.g. Managing Director" /></label>
          <label className="field"><span className="label text-[13px]">Department</span><input name="department" className="input !py-2" /></label>
          <label className="field"><span className="label text-[13px]">Mobile <small>for notifications</small></span><input name="phone" className="input !py-2" inputMode="numeric" /></label>
          <label className="field"><span className="label text-[13px]">Temporary password</span><input name="password" className="input !py-2" minLength={10} required autoComplete="new-password" /></label>
          <div className="flex items-end"><button className="btn btn-primary"><Icon name="plus" size={18} /> Add</button></div>
        </form>
      </details>

      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Name</th><th>Role</th><th>Email</th><th>Status</th><th /></tr></thead>
          <tbody>
            {staff.map((s) => (
              <tr key={s.id} className={s.active ? "" : "opacity-60"}>
                <td>
                  <div className="font-semibold">{s.name}</div>
                  <div className="text-xs text-slate">{[s.designation, s.department].filter(Boolean).join(" · ")}</div>
                </td>
                <td><span className="pill">{ROLE_LABEL[s.role]}</span></td>
                <td className="text-slate">{s.email}</td>
                <td>{s.active ? <span className="pill pill-ok">Active</span> : <span className="pill">Inactive</span>}</td>
                <td className="whitespace-nowrap text-right">
                  <details className="inline-block text-left">
                    <summary className="btn btn-soft btn-sm list-none">Reset password</summary>
                    <form action={resetStaffPasswordAction} className="mt-2 flex gap-2">
                      <input type="hidden" name="id" value={s.id} />
                      <input name="password" className="input !py-1.5 text-sm" placeholder="New temporary password" minLength={10} required />
                      <button className="btn btn-primary btn-sm">Set</button>
                    </form>
                  </details>{" "}
                  {s.id !== me.id && (
                    <form action={toggleStaffAction} className="inline">
                      <input type="hidden" name="id" value={s.id} />
                      <button className="btn btn-soft btn-sm">{s.active ? "Deactivate" : "Activate"}</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
