import { z } from "zod";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { fail, json } from "@/lib/http";
import { audit } from "@/lib/audit";

// Hospital Information System hook: push ICU admissions, transfers and discharges.
// Auth: `Authorization: Bearer $HIS_API_KEY`.
const schema = z.object({
  uhid: z.string().trim().min(3).max(40),
  name: z.string().trim().min(1).max(120),
  unit: z.string().trim().min(2).max(40),
  bed: z.string().trim().min(1).max(20),
  status: z.enum(["ADMITTED", "DISCHARGED"]).default("ADMITTED"),
  maxAttendants: z.number().int().min(1).max(10).optional(),
  maxConcurrent: z.number().int().min(1).max(5).optional(),
});

export async function POST(req: Request) {
  if (!env.hisApiKey || req.headers.get("authorization") !== `Bearer ${env.hisApiKey}`) return fail("Unauthorized", 401);
  const body = await req.json().catch(() => null);
  const list = Array.isArray(body) ? body : [body];
  const results = [];
  for (const item of list) {
    const p = schema.safeParse(item);
    if (!p.success) {
      results.push({ ok: false, error: p.error.issues[0]?.message, uhid: item?.uhid });
      continue;
    }
    const d = p.data;
    const uhid = d.uhid.toUpperCase();
    const discharged = d.status === "DISCHARGED";
    const patient = await db.patient.upsert({
      where: { uhid },
      create: { ...d, uhid, dischargedAt: discharged ? new Date() : null },
      update: { ...d, uhid, dischargedAt: discharged ? new Date() : null, ...(discharged ? {} : { dischargedAt: null }) },
    });
    if (discharged) {
      await db.pass.updateMany({
        where: { patientId: patient.id, status: { in: ["ACTIVE", "PENDING"] } },
        data: { status: "EXPIRED", decisionNote: "Patient discharged" },
      });
    }
    results.push({ ok: true, uhid, id: patient.id, status: patient.status });
  }
  await audit("his", "his.patients_sync", "Patient", undefined, { count: results.length });
  return json({ results });
}
