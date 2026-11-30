import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { fail } from "@/lib/http";
import { PASS_LABEL } from "@/lib/pass";
import { zonedToUtc, fmtDateTime } from "@/lib/time";

export async function GET(req: Request) {
  const s = await getSession();
  if (!s || !["ADMIN", "SECURITY"].includes(s.role)) return fail("Unauthorized", 401);
  const url = new URL(req.url);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  const where = {
    checkInAt: {
      ...(from ? { gte: zonedToUtc(`${from}T00:00`) } : {}),
      ...(to ? { lt: new Date(zonedToUtc(`${to}T00:00`).getTime() + 864e5) } : {}),
    },
  };
  const visits = await db.visit.findMany({
    where,
    include: { visitor: true, pass: { include: { patient: true, host: true } }, staff: true },
    orderBy: { checkInAt: "desc" },
    take: 20000,
  });
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [
    ["Check-in", "Check-out", "Visitor", "Mobile", "Type", "Pass ref", "Company", "Patient/Host", "Gate", "Method", "Staff", "Note"],
    ...visits.map((v) => [
      fmtDateTime(v.checkInAt),
      v.checkOutAt ? fmtDateTime(v.checkOutAt) : "",
      v.visitor.name,
      v.visitor.phone,
      PASS_LABEL[v.pass.type],
      v.pass.ref,
      v.visitor.company || "",
      v.pass.type === "ICU"
        ? `${v.pass.patient?.unit} bed ${v.pass.patient?.bed}`
        : v.pass.host?.name || v.pass.hostName || v.pass.hostDepartment || "",
      v.gate || "",
      v.method,
      v.staff?.name || "",
      v.note || "",
    ]),
  ];
  const csv = rows.map((r) => r.map(esc).join(",")).join("\n");
  return new Response("﻿" + csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="mediversal-visits-${from || "all"}${to ? "-to-" + to : ""}.csv"`,
    },
  });
}
