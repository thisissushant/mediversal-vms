import { db } from "@/lib/db";
import { getGateActor, issueTicket } from "@/lib/auth";
import { fail, json } from "@/lib/http";
import { getSettings } from "@/lib/settings";
import {
  evaluatePass,
  findFaceMatch,
  isDescriptor,
  maskPhone,
  normalizePhone,
  parsePassToken,
  PASS_LABEL,
  type PassWithRelations,
} from "@/lib/pass";
import { fmtDateTime } from "@/lib/time";
import { audit } from "@/lib/audit";

type Body =
  | { method: "FACE"; descriptor: number[]; liveness?: boolean }
  | { method: "QR"; code: string }
  | { method: "MANUAL"; query: string };

const include = { visitor: true, patient: true, host: { select: { name: true, designation: true } } } as const;

export async function POST(req: Request) {
  const actor = await getGateActor();
  if (!actor) return fail("This device isn't set up as a gate kiosk.", 401);
  const body = (await req.json().catch(() => null)) as Body | null;
  if (!body) return fail("Invalid request");
  const settings = await getSettings();

  let visitorId: string | null = null;
  let passes: (PassWithRelations & { host: { name: string; designation: string | null } | null })[] = [];
  let score: number | undefined;
  let onlyPassId: string | undefined;

  if (body.method === "FACE") {
    if (!isDescriptor(body.descriptor)) return fail("Invalid face data");
    if (settings.requireLiveness && !body.liveness && !actor.staff) return fail("Please blink once so we know it's you.", 422);
    const m = await findFaceMatch(body.descriptor);
    if (!m) {
      await audit(actor.label, "gate.face_no_match", undefined, undefined, { gate: actor.gate });
      return json({ found: false, reason: "We couldn't recognise you. Please scan your QR pass or register as a new visitor." });
    }
    visitorId = m.id;
    score = m.distance;
  } else if (body.method === "QR") {
    const t = parsePassToken(body.code || "");
    if (!t) return json({ found: false, reason: "This QR code isn't a valid Mediversal pass." });
    const pass = await db.pass.findUnique({ where: { id: t.passId }, include });
    if (!pass) return json({ found: false, reason: "Pass not found." });
    if (pass.tokenVersion !== t.version) {
      return json({ found: false, reason: "This QR code has been replaced. Please use your latest pass." });
    }
    visitorId = pass.visitorId;
    passes = [pass];
    onlyPassId = pass.id;
  } else if (body.method === "MANUAL") {
    if (!actor.staff) return fail("Manual lookup is available at the security desk only.", 403);
    const q = (body.query || "").trim();
    const ref = q.toUpperCase().startsWith("MV-") ? q.toUpperCase() : null;
    const phone = normalizePhone(q);
    const pass = ref ? await db.pass.findUnique({ where: { ref }, select: { visitorId: true } }) : null;
    const visitor = pass
      ? { id: pass.visitorId }
      : phone.length === 10
        ? await db.visitor.findFirst({ where: { phone }, orderBy: { updatedAt: "desc" }, select: { id: true } })
        : null;
    if (!visitor) return json({ found: false, reason: "No visitor found for that reference or mobile number." });
    visitorId = visitor.id;
  } else {
    return fail("Unknown method");
  }

  if (!onlyPassId) {
    passes = await db.pass.findMany({
      where: { visitorId: visitorId!, status: { in: ["ACTIVE", "PENDING"] } },
      include,
      orderBy: { createdAt: "desc" },
    });
    if (!passes.length) {
      const last = await db.pass.findFirst({ where: { visitorId: visitorId! }, include, orderBy: { createdAt: "desc" } });
      if (last) passes = [last];
    }
  }

  const visitor = passes[0]?.visitor || (await db.visitor.findUnique({ where: { id: visitorId! } }));
  if (!visitor) return json({ found: false, reason: "Visitor not found." });

  const evaluated = await Promise.all(
    passes.map(async (p) => {
      const decision = await evaluatePass(p, { mode: actor.mode, settings });
      return {
        id: p.id,
        ref: p.ref,
        type: p.type,
        label: PASS_LABEL[p.type],
        status: p.status,
        detail:
          p.type === "ICU"
            ? `${p.patient?.unit} · Bed ${p.patient?.bed}${p.relation ? ` · ${p.relation}` : ""}`
            : p.type === "MEETING"
              ? `With ${p.host?.name}${p.scheduledAt ? ` · ${fmtDateTime(p.scheduledAt)}` : ""}`
              : [p.purpose, p.hostName || p.hostDepartment].filter(Boolean).join(" · "),
        decision,
      };
    }),
  );

  const ticket = await issueTicket({ visitorId: visitor.id, method: body.method, score, passId: onlyPassId });
  return json({
    found: true,
    ticket,
    visitor: {
      name: visitor.name,
      category: visitor.category,
      company: visitor.company,
      photo: visitor.photo,
      phone: actor.staff ? visitor.phone : maskPhone(visitor.phone),
      blacklisted: visitor.blacklisted,
    },
    passes: evaluated,
    score,
    staffMode: !!actor.staff,
  });
}
