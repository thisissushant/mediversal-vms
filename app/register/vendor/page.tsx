import { KioskShell } from "@/components/KioskShell";
import { RegisterWizard } from "@/components/register/RegisterWizard";
import { getSettings } from "@/lib/settings";
import { describeWindows } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata = { title: "Vendor & medical representative registration" };

export default async function Page({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const [{ type }, s] = await Promise.all([searchParams, getSettings()]);
  return (
    <KioskShell variant="flow">
      <RegisterWizard
        label="Vendor or medical rep"
        note={
          <>
            Security verifies you once; then your pass works for {s.vendorPassDays} days (vendors) or {s.mrPassDays} days (medical reps). Medical reps are seen{" "}
            <b className="text-ink">{describeWindows(s.mrWindows)}</b>.
          </>
        }
        initialKind={type === "mr" ? "MEDICAL_REP" : "VENDOR"}
        requireLiveness={s.requireLiveness}
        retentionDays={s.biometricRetentionDays}
      />
    </KioskShell>
  );
}
