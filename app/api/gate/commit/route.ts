import { db } from "@/lib/db";
import { getGateActor, readTicket } from "@/lib/auth";
import { fail, json, originOf } from "@/lib/http";
import { checkIn, checkOut, evaluatePass } from "@/lib/pass";
import { audit, notify } from "@/lib/audit";
import { fmtTime } from "@/lib/time";

export async function POST(req: Request) {
  const actor = await getGateActor();
  if (!actor) return fail("This device isn't set up as a gate kiosk.", 401);
  const { ticket, passId, override } = (await req.json().catch(() => ({}))) as {
    ticket?: string;
    passId?: string;
    override?: string;
  };
  const t = ticket ? await readTicket(ticket) : null;
  if (!t) return fail("Session timed out. Please scan again.", 410);
  if (!passId || (t.passId && t.passId !== passId)) return fail("Pass mismatch. Please scan again.");

  const pass = await db.pass.findUnique({
    where: { id: passId },
    include: { visitor: true, patient: true, host: true },
  });
  if (!pass || pass.visitorId !== t.visitorId) return fail("Pass mismatch. Please scan again.");

  const decision = await evaluatePass(pass, { mode: actor.mode });

  if (decision.action === "CHECK_OUT" && decision.openVisitId) {
    await checkOut(decision.openVisitId);
    await audit(actor.label, "visit.check_out", "Pass", pass.id, { gate: actor.gate, method: t.method });
    return json({ result: "OUT", name: pass.visitor.name, message: decision.reason });
  }

  let note: string | undefined;
  if (decision.action === "DENY") {
    const canOverride = !!actor.staff && decision.overridable && !!override?.trim();
    if (!canOverride) {
      await audit(actor.label, "visit.denied", "Pass", pass.id, { gate: actor.gate, reason: decision.reason });
      return json({ result: "DENIED", name: pass.visitor.name, message: decision.reason, overridable: decision.overridable });
    }
    note = `Override by ${actor.staff!.name}: ${override!.trim()} (rule: ${decision.reason})`;
  }

  const visit = await checkIn({
    pass,
    method: t.method,
    gate: actor.gate,
    score: t.score,
    staffId: actor.staff?.id,
    note,
  });
  await audit(actor.label, note ? "visit.check_in_override" : "visit.check_in", "Visit", visit.id, {
    gate: actor.gate,
    method: t.method,
    passRef: pass.ref,
    score: t.score,
  });

  if (pass.type === "MEETING" && pass.host) {
    await notify({
      event: "meeting.arrived",
      to: { name: pass.host.name, phone: pass.host.phone, email: pass.host.email },
      message: `${pass.visitor.name} has arrived at ${actor.gate} for your ${pass.scheduledAt ? fmtTime(pass.scheduledAt) + " " : ""}meeting.`,
      link: `${originOf(req)}/staff`,
      data: { ref: pass.ref },
    });
  }

  return json({
    result: "IN",
    name: pass.visitor.name,
    message: note ? "Entry allowed by security desk." : decision.reason,
    where:
      pass.type === "ICU"
        ? `${pass.patient?.unit} · Bed ${pass.patient?.bed}`
        : pass.type === "MEETING"
          ? `Meeting with ${pass.host?.name}`
          : pass.hostDepartment || pass.hostName || undefined,
  });
}
