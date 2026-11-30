import { KioskShell } from "@/components/KioskShell";
import { StatusForm } from "./StatusForm";

export const metadata = { title: "Check request status" };

export default function StatusPage() {
  return (
    <KioskShell back={null}>
      <div className="mx-auto max-w-[520px] pt-4">
      <StatusForm />
      </div>
    </KioskShell>
  );
}
