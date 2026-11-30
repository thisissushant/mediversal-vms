import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { fail, json } from "@/lib/http";
import { getSettings } from "@/lib/settings";
import { audit } from "@/lib/audit";

// Nightly housekeeping (vercel.json → crons). Vercel sends `Authorization: Bearer $CRON_SECRET`.
export async function GET(req: Request) {
  if (!env.cronSecret || req.headers.get("authorization") !== `Bearer ${env.cronSecret}`) return fail("Unauthorized", 401);
  const s = await getSettings();
  const now = new Date();

  // 1. Expire passes past their validity.
  const expired = await db.pass.updateMany({
    where: { status: "ACTIVE", validUntil: { lt: now } },
    data: { status: "EXPIRED" },
  });

  // 2. ICU passes for discharged patients.
  const icu = await db.pass.updateMany({
    where: { type: "ICU", status: { in: ["ACTIVE", "PENDING"] }, patient: { status: "DISCHARGED" } },
    data: { status: "EXPIRED" },
  });

  // 3. Meeting requests nobody acted on within 7 days.
  const staleMeetings = await db.pass.updateMany({
    where: { type: "MEETING", status: "PENDING", createdAt: { lt: new Date(now.getTime() - 7 * 864e5) } },
    data: { status: "EXPIRED", decisionNote: "No decision within 7 days" },
  });

  // 4. Close visits left open (forgotten check-outs).
  const cutoff = new Date(now.getTime() - s.autoCheckoutHours * 3600e3);
  const closed = await db.visit.updateMany({
    where: { checkOutAt: null, checkInAt: { lt: cutoff } },
    data: { checkOutAt: now, note: "Auto-closed by nightly job (no check-out recorded)" },
  });

  // 5. Biometric retention: erase face data for visitors with no live pass for N days.
  const retentionCutoff = new Date(now.getTime() - s.biometricRetentionDays * 864e5);
  const toErase = await db.visitor.findMany({
    where: {
      faceErasedAt: null,
      NOT: { faceDescriptor: { isEmpty: true } },
      passes: { none: { OR: [{ status: { in: ["ACTIVE", "PENDING"] } }, { updatedAt: { gt: retentionCutoff } }] } },
      updatedAt: { lt: retentionCutoff },
    },
    select: { id: true },
  });
  if (toErase.length) {
    await db.visitor.updateMany({
      where: { id: { in: toErase.map((v) => v.id) } },
      data: { faceDescriptor: [], photo: null, faceErasedAt: now },
    });
  }

  // 6. Trim audit log older than 1 year.
  await db.auditLog.deleteMany({ where: { at: { lt: new Date(now.getTime() - 365 * 864e5) } } });

  const summary = {
    expired: expired.count,
    icuDischarged: icu.count,
    staleMeetings: staleMeetings.count,
    autoClosedVisits: closed.count,
    biometricsErased: toErase.length,
  };
  await audit("system", "cron.maintenance", undefined, undefined, summary);
  return json(summary);
}
