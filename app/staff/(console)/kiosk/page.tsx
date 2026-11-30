import Link from "next/link";
import { getKiosk, requireStaff } from "@/lib/auth";
import { PageHeader } from "@/components/staff/ui";
import { Icon } from "@/components/Icon";
import { pairKioskAction, unpairKioskAction } from "../../actions";

export const metadata = { title: "Kiosk devices" };

export default async function KioskPage() {
  await requireStaff(["ADMIN", "SECURITY"]);
  const kiosk = await getKiosk();
  return (
    <>
      <PageHeader kicker="Devices" title="Kiosk devices" sub="Face and QR check-in only work on devices paired here (or for signed-in staff at the gate desk)." />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-6">
          <div className="label mb-1">This device</div>
          {kiosk ? (
            <>
              <div className="flex items-center gap-3 rounded-xl bg-ok-bg p-4 text-ok">
                <Icon name="monitor" />
                <div>
                  <div className="font-bold">{kiosk.gate}</div>
                  <div className="text-sm">{kiosk.mode === "BOTH" ? "Entry & exit" : kiosk.mode === "IN" ? "Entry only" : "Exit only"} · paired by {kiosk.pairedBy}</div>
                </div>
              </div>
              <div className="mt-4 flex gap-2">
                <Link href="/gate" className="btn btn-primary"><Icon name="face" size={18} /> Open check-in</Link>
                <form action={unpairKioskAction}><button className="btn btn-soft">Remove kiosk mode</button></form>
              </div>
            </>
          ) : (
            <p className="text-slate">Not paired. Pair it below to use it as a check-in kiosk.</p>
          )}
          <form action={pairKioskAction} className="mt-6 grid gap-3 border-t border-line pt-5">
            <label className="field">
              <span className="label text-[13px]">Kiosk name</span>
              <input name="gate" className="input !py-2" defaultValue={kiosk?.gate || ""} placeholder="e.g. Main entrance, ICU floor 3" required />
            </label>
            <label className="field">
              <span className="label text-[13px]">Direction</span>
              <select name="mode" className="input !py-2" defaultValue={kiosk?.mode || "BOTH"}>
                <option value="BOTH">Entry & exit (scan again to check out)</option>
                <option value="IN">Entry only</option>
                <option value="OUT">Exit only</option>
              </select>
            </label>
            <button className="btn btn-accent w-fit">{kiosk ? "Update this kiosk" : "Pair this device as a kiosk"}</button>
          </form>
        </section>
        <section className="card p-6">
          <div className="label mb-3">Setting up a kiosk</div>
          <ol className="grid list-decimal gap-2.5 pl-5 text-[15px] text-slate">
            <li>Use a tablet or all-in-one with a front camera, mounted at face height (about 1.5 m), with even light on the visitor&apos;s face.</li>
            <li>Open this site on the device, sign in, and pair it here. The pairing lasts a year.</li>
            <li><b className="text-ink">Sign out</b> — the device stays a kiosk, without staff access.</li>
            <li>Open <code className="font-mono text-ink">/gate</code> and allow camera access. Put the browser in kiosk / guided-access mode so visitors can&apos;t leave the page.</li>
            <li>The home screen <code className="font-mono text-ink">/</code> works on any device — a lobby tablet for new registrations does not need pairing.</li>
          </ol>
          <div className="notice notice-info mt-5 text-sm">A USB or Bluetooth QR scanner works too — it types the code into the box under the camera.</div>
        </section>
      </div>
    </>
  );
}
