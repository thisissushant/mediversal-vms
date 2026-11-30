import Link from "next/link";
import { KioskShell } from "@/components/KioskShell";
import { GateClient } from "@/components/gate/GateClient";
import { Icon } from "@/components/Icon";
import { getGateActor } from "@/lib/auth";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Check in" };

export default async function GatePage() {
  const [actor, s] = await Promise.all([getGateActor(), getSettings()]);
  if (!actor) {
    return (
      <KioskShell kicker="Returning visitor" title="Check in" titleHi="चेक-इन">
        <div className="card flex items-start gap-4 p-6">
          <div className="text-blue">
            <Icon name="monitor" />
          </div>
          <div>
            <div className="label">This screen isn&apos;t set up as a check-in kiosk</div>
            <p className="mt-1 text-slate">
              Face and QR check-in only run on hospital kiosks and at the security desk. Please use the kiosk at the entrance, or ask the security desk.
            </p>
            <Link href="/staff/kiosk" className="btn btn-ghost btn-sm mt-4">
              <Icon name="lock" size={16} /> Staff: set up this device
            </Link>
          </div>
        </div>
      </KioskShell>
    );
  }
  return (
    <KioskShell kicker="Returning visitor" title="Check in or out" titleHi="चेक-इन / चेक-आउट" wide back={actor.staff && !actor.kiosk ? "/staff" : "/"}>
      <GateClient gate={actor.gate} mode={actor.mode} staffMode={!!actor.staff} requireLiveness={s.requireLiveness && !actor.staff} />
    </KioskShell>
  );
}
