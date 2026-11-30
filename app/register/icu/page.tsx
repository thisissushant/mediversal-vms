import { KioskShell } from "@/components/KioskShell";
import { RegisterWizard } from "@/components/register/RegisterWizard";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { describeWindows } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata = { title: "ICU visitor registration" };

export default async function Page() {
  const [s, units] = await Promise.all([
    getSettings(),
    db.patient.findMany({ where: { status: "ADMITTED" }, distinct: ["unit"], select: { unit: true }, orderBy: { unit: "asc" } }),
  ]);
  return (
    <KioskShell variant="flow">
      <RegisterWizard
        label="ICU visitor"
        note={<>Register once for the patient&apos;s whole stay. Visiting hours: <b className="text-ink">{describeWindows(s.icuWindows)}</b>.</>}
        initialKind="ICU"
        icuUnits={units.map((u) => u.unit)}
        requireLiveness={s.requireLiveness}
        retentionDays={s.biometricRetentionDays}
      />
    </KioskShell>
  );
}
