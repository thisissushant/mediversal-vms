import { requireStaff } from "@/lib/auth";
import { getSettings, windowsToText } from "@/lib/settings";
import { PageHeader } from "@/components/staff/ui";
import { saveSettingsAction } from "../../actions";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  await requireStaff(["ADMIN"]);
  const s = await getSettings();
  return (
    <>
      <PageHeader kicker="Admin" title="Settings" sub="Entry rules applied at every kiosk and the gate desk. Times are hospital time." />
      <form action={saveSettingsAction} className="grid gap-6">
        <Section title="Visiting hours" hint="Format: 11:00-12:00, 17:00-19:00. Add @1-6 to limit days (0 = Sunday … 6 = Saturday).">
          <Text name="icuWindows" label="ICU visiting hours" value={windowsToText(s.icuWindows)} />
          <Text name="mrWindows" label="Medical representative hours" value={windowsToText(s.mrWindows)} />
          <Text name="vendorWindows" label="Vendor hours" value={windowsToText(s.vendorWindows)} />
          <Check name="enforceIcuHours" label="Enforce ICU visiting hours at the gate" hint="Security can still override with a reason." checked={s.enforceIcuHours} />
        </Section>

        <Section title="Approvals & validity">
          <Check name="icuAutoApprove" label="Activate ICU attendant passes immediately" hint="Only while under the patient's attendant limit; beyond it, the nurse station approves." checked={s.icuAutoApprove} />
          <Check name="vendorRequiresApproval" label="Vendors & medical reps need one-time approval by security" checked={s.vendorRequiresApproval} />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Num name="vendorPassDays" label="Vendor pass (days)" value={s.vendorPassDays} min={1} max={365} />
            <Num name="mrPassDays" label="Medical rep pass (days)" value={s.mrPassDays} min={1} max={365} />
            <Num name="meetingBeforeMins" label="Meeting: entry opens (min before)" value={s.meetingBeforeMins} min={0} max={600} />
            <Num name="meetingAfterMins" label="Meeting: pass valid (min after)" value={s.meetingAfterMins} min={15} max={1440} />
          </div>
        </Section>

        <Section title="Face recognition & privacy">
          <Check name="requireLiveness" label="Require a blink before a face is accepted" hint="Basic protection against holding up a photo. Recommended." checked={s.requireLiveness} />
          <div className="grid gap-4 sm:grid-cols-3">
            <Num name="faceMatchThreshold" label="Match threshold (0.30–0.60)" value={s.faceMatchThreshold} min={0.3} max={0.6} step={0.01} hint="Lower is stricter. 0.45 is a good default." />
            <Num name="biometricRetentionDays" label="Erase face data after (days)" value={s.biometricRetentionDays} min={1} max={365} hint="Counted from when the visitor's last pass ends." />
            <Num name="autoCheckoutHours" label="Auto check-out after (hours)" value={s.autoCheckoutHours} min={1} max={48} hint="Closes forgotten visits in the nightly job." />
          </div>
        </Section>

        <div><button className="btn btn-primary btn-lg">Save settings</button></div>
      </form>
    </>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="card grid gap-4 p-6">
      <div>
        <h2 className="text-lg font-bold">{title}</h2>
        {hint && <p className="text-sm text-slate">{hint}</p>}
      </div>
      {children}
    </section>
  );
}
function Text({ name, label, value }: { name: string; label: string; value: string }) {
  return (
    <label className="field">
      <span className="label text-[13px]">{label}</span>
      <input name={name} defaultValue={value} className="input !py-2 font-mono text-[14px]" />
    </label>
  );
}
function Num({ name, label, value, min, max, step, hint }: { name: string; label: string; value: number; min: number; max: number; step?: number; hint?: string }) {
  return (
    <label className="field">
      <span className="label text-[13px]">{label}</span>
      <input type="number" name={name} defaultValue={value} min={min} max={max} step={step || 1} className="input !py-2" />
      {hint && <span className="text-xs text-slate">{hint}</span>}
    </label>
  );
}
function Check({ name, label, hint, checked }: { name: string; label: string; hint?: string; checked: boolean }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input type="checkbox" name={name} defaultChecked={checked} className="mt-1 h-5 w-5 accent-[#0089B3]" />
      <span>
        <span className="font-semibold">{label}</span>
        {hint && <span className="block text-sm text-slate">{hint}</span>}
      </span>
    </label>
  );
}
