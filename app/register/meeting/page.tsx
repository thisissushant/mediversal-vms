import { KioskShell } from "@/components/KioskShell";
import { RegisterWizard } from "@/components/register/RegisterWizard";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Request a meeting" };

export default async function Page() {
  const [s, executives] = await Promise.all([
    getSettings(),
    db.staff.findMany({
      where: { role: "EXECUTIVE", active: true, acceptsMeetingRequests: true },
      select: { id: true, name: true, designation: true, department: true },
      orderBy: { name: "asc" },
    }),
  ]);
  return (
    <KioskShell variant="flow">
      <RegisterWizard
        label="Meeting request"
        note="Your request goes straight to their office. Once approved, your entry QR appears on your pass page and is sent to your mobile."
        initialKind="MEETING"
        executives={executives}
        requireLiveness={s.requireLiveness}
        retentionDays={s.biometricRetentionDays}
      />
    </KioskShell>
  );
}
