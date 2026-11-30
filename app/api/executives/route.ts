import { db } from "@/lib/db";
import { json } from "@/lib/http";

export async function GET() {
  const people = await db.staff.findMany({
    where: { role: "EXECUTIVE", active: true, acceptsMeetingRequests: true },
    select: { id: true, name: true, designation: true, department: true },
    orderBy: { name: "asc" },
  });
  const units = await db.patient.findMany({ where: { status: "ADMITTED" }, distinct: ["unit"], select: { unit: true } });
  return json({ executives: people, icuUnits: units.map((u) => u.unit).sort() });
}
