import Link from "next/link";
import { KioskShell } from "@/components/KioskShell";

export default function NotFound() {
  return (
    <KioskShell title="Page not found" titleHi="पृष्ठ नहीं मिला" back={null}>
      <div className="card p-6">
        <p className="text-slate">The page you were looking for doesn&apos;t exist.</p>
        <Link href="/" className="btn btn-primary mt-4">Go to visitor home</Link>
      </div>
    </KioskShell>
  );
}
