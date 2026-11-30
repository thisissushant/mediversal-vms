import { db } from "@/lib/db";
import { fail, json, throttle } from "@/lib/http";
import { maskName } from "@/lib/pass";

// Visitors find their patient by exact UHID, or by ICU unit + bed number.
// Only a masked name is returned, so the endpoint can't be used to browse patients.
export async function GET(req: Request) {
  if (!throttle(req, "lookup", 30, 10 * 60_000)) return fail("Too many lookups. Please ask at the nurse station.", 429);
  const url = new URL(req.url);
  const uhid = (url.searchParams.get("uhid") || "").trim().toUpperCase();
  const unit = (url.searchParams.get("unit") || "").trim();
  const bed = (url.searchParams.get("bed") || "").trim().toUpperCase();

  let patients;
  if (uhid.length >= 4) {
    patients = await db.patient.findMany({ where: { uhid, status: "ADMITTED" }, take: 1 });
  } else if (unit && bed) {
    patients = await db.patient.findMany({
      where: { unit: { equals: unit, mode: "insensitive" }, bed: { equals: bed, mode: "insensitive" }, status: "ADMITTED" },
      take: 1,
    });
  } else {
    return fail("Enter the patient's UHID, or the ICU unit and bed number.");
  }
  return json({
    patients: patients.map((p) => ({ id: p.id, maskedName: maskName(p.name), unit: p.unit, bed: p.bed })),
  });
}
