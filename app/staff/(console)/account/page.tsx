import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/staff";
import { PageHeader } from "@/components/staff/ui";
import { changeOwnPasswordAction, updateAvailabilityAction } from "../../actions";

export const metadata = { title: "My account" };

export default async function Account() {
  const s = await requireStaff();
  const me = await db.staff.findUniqueOrThrow({ where: { id: s.id } });
  return (
    <>
      <PageHeader kicker={ROLE_LABEL[me.role]} title="My account" sub={`${me.name} · ${me.email}`} />
      <div className="grid gap-6 lg:grid-cols-2">
        <form action={changeOwnPasswordAction} className="card grid gap-4 p-6">
          <div className="label">Change password</div>
          <label className="field"><span className="label text-[13px]">Current password</span><input type="password" name="current" className="input" required autoComplete="current-password" /></label>
          <label className="field"><span className="label text-[13px]">New password <small>at least 10 characters</small></span><input type="password" name="next" className="input" minLength={10} required autoComplete="new-password" /></label>
          <button className="btn btn-primary w-fit">Update password</button>
        </form>
        {me.role === "EXECUTIVE" && (
          <form action={updateAvailabilityAction} className="card grid content-start gap-4 p-6">
            <div className="label">Meeting requests</div>
            <label className="flex cursor-pointer items-start gap-3">
              <input type="checkbox" name="accepts" defaultChecked={me.acceptsMeetingRequests} className="mt-1 h-5 w-5 accent-[#0089B3]" />
              <span>
                <span className="font-semibold">Show me on the kiosk</span>
                <span className="block text-sm text-slate">Visitors can request a meeting with you. Turn off when travelling.</span>
              </span>
            </label>
            <label className="field"><span className="label text-[13px]">Mobile for notifications</span><input name="phone" defaultValue={me.phone || ""} className="input" inputMode="numeric" /></label>
            <button className="btn btn-primary w-fit">Save</button>
          </form>
        )}
      </div>
    </>
  );
}
