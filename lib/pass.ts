import "server-only";
import { createHmac, randomInt, timingSafeEqual } from "crypto";
import type { Pass, Patient, Visitor, PassType, EntryMethod } from "@prisma/client";
import { db } from "./db";
import { env } from "./env";
import { getSettings, type Settings } from "./settings";
import { inWindows, describeWindows } from "./time";

// ── Human reference codes ─────────────────────────────────────────

const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // no 0/O/1/I

export async function newPassRef() {
  for (let i = 0; i < 6; i++) {
    let s = "";
    for (let j = 0; j < 6; j++) s += ALPHABET[randomInt(ALPHABET.length)];
    const ref = `MV-${s}`;
    if (!(await db.pass.findUnique({ where: { ref }, select: { id: true } }))) return ref;
  }
  throw new Error("Could not allocate pass reference");
}

// ── Signed QR tokens: MV1.<passId>.<version>.<sig> ─────────────────

function sig(passId: string, version: number) {
  return createHmac("sha256", env.qrSecret).update(`${passId}.${version}`).digest("base64url").slice(0, 22);
}

export function passToken(pass: Pick<Pass, "id" | "tokenVersion">) {
  return `MV1.${pass.id}.${pass.tokenVersion}.${sig(pass.id, pass.tokenVersion)}`;
}

export function parsePassToken(raw: string): { passId: string; version: number } | null {
  const text = raw.trim();
  // Accept the bare token or a pass URL that ends in it.
  const token = text.includes("/p/") ? decodeURIComponent(text.split("/p/").pop()!.split(/[?#]/)[0]) : text;
  const m = token.match(/^MV1\.([a-z0-9]{10,40})\.(\d{1,6})\.([A-Za-z0-9_-]{22})$/);
  if (!m) return null;
  const [, passId, v, s] = m;
  const expected = Buffer.from(sig(passId, +v));
  const given = Buffer.from(s);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return { passId, version: +v };
}

export function passUrl(token: string, origin?: string) {
  return `${env.appUrl || origin || ""}/p/${token}`;
}

// ── Face matching ─────────────────────────────────────────────────

export function euclidean(a: number[], b: number[]) {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return Math.sqrt(s);
}

export function isDescriptor(x: unknown): x is number[] {
  return Array.isArray(x) && x.length === 128 && x.every((n) => typeof n === "number" && Number.isFinite(n));
}

/**
 * Finds the closest enrolled visitor. Linear scan is fine for a few thousand enrolled
 * faces; for larger estates move descriptors to pgvector (see README).
 */
export async function findFaceMatch(descriptor: number[], opts: { onlyWithLivePasses?: boolean } = {}) {
  const settings = await getSettings();
  const candidates = await db.visitor.findMany({
    where: {
      faceErasedAt: null,
      NOT: { faceDescriptor: { isEmpty: true } },
      ...(opts.onlyWithLivePasses ? { passes: { some: { status: { in: ["ACTIVE", "PENDING"] } } } } : {}),
    },
    select: { id: true, faceDescriptor: true },
  });
  let best: { id: string; distance: number } | null = null;
  let second = Infinity;
  for (const c of candidates) {
    if (c.faceDescriptor.length !== 128) continue;
    const d = euclidean(descriptor, c.faceDescriptor);
    if (!best || d < best.distance) {
      if (best) second = best.distance;
      best = { id: c.id, distance: d };
    } else if (d < second) second = d;
  }
  if (!best || best.distance > settings.faceMatchThreshold) return null;
  // Ambiguity guard: two enrolled people almost equally close → don't guess.
  if (second - best.distance < 0.04 && second <= settings.faceMatchThreshold) return null;
  return best;
}

// ── Entry rules ───────────────────────────────────────────────────

export type PassWithRelations = Pass & { visitor: Visitor; patient: Patient | null };

export type Decision = {
  action: "CHECK_IN" | "CHECK_OUT" | "DENY";
  ok: boolean;
  /** Plain-language reason shown to the visitor / guard. */
  reason: string;
  /** Soft failures (hours, occupancy) can be overridden by staff at the desk. */
  overridable: boolean;
  openVisitId?: string;
};

export const PASS_LABEL: Record<PassType, string> = {
  ICU: "ICU Attendant",
  VENDOR: "Vendor",
  MEDICAL_REP: "Medical Representative",
  MEETING: "Management Meeting",
};

export async function evaluatePass(
  pass: PassWithRelations,
  opts: { mode?: "IN" | "OUT" | "BOTH"; settings?: Settings; now?: Date } = {},
): Promise<Decision> {
  const now = opts.now || new Date();
  const settings = opts.settings || (await getSettings());
  const mode = opts.mode || "BOTH";

  const open = await db.visit.findFirst({
    where: { passId: pass.id, checkOutAt: null },
    orderBy: { checkInAt: "desc" },
    select: { id: true },
  });

  // Leaving is always allowed if they're inside.
  if (open && mode !== "IN") {
    return { action: "CHECK_OUT", ok: true, reason: "Visit closed. Thank you.", overridable: false, openVisitId: open.id };
  }
  if (mode === "OUT") {
    return { action: "DENY", ok: false, reason: "No open visit found on this pass.", overridable: false };
  }
  if (open) {
    return { action: "DENY", ok: false, reason: "Already checked in. Please use the exit kiosk.", overridable: false, openVisitId: open.id };
  }

  const deny = (reason: string, overridable = false): Decision => ({ action: "DENY", ok: false, reason, overridable });

  if (pass.visitor.blacklisted) return deny("Entry restricted. Please contact the security desk.");
  if (pass.status === "PENDING")
    return deny(pass.type === "MEETING" ? "Your meeting request is awaiting approval." : "Your pass is awaiting approval.");
  if (pass.status === "REJECTED") return deny("This request was not approved.");
  if (pass.status === "REVOKED") return deny("This pass has been cancelled. Please contact the security desk.");
  if (pass.status === "EXPIRED") return deny("This pass has expired.");
  if (pass.validFrom && now < pass.validFrom) {
    return deny(
      pass.type === "MEETING" ? "Too early for your scheduled meeting. Please wait at reception." : "This pass isn't valid yet.",
      true,
    );
  }
  if (pass.validUntil && now > pass.validUntil) return deny("This pass has expired.");

  if (pass.maxEntries) {
    const used = await db.visit.count({ where: { passId: pass.id } });
    if (used >= pass.maxEntries) return deny("This pass has no entries left.");
  }

  switch (pass.type) {
    case "ICU": {
      if (!pass.patient || pass.patient.status !== "ADMITTED") return deny("The patient is no longer admitted in ICU.");
      if (settings.enforceIcuHours && !inWindows(settings.icuWindows, now)) {
        return deny(`Outside ICU visiting hours (${describeWindows(settings.icuWindows)}).`, true);
      }
      const inside = await db.visit.count({
        where: { checkOutAt: null, pass: { patientId: pass.patientId, type: "ICU" } },
      });
      if (inside >= pass.patient.maxConcurrent) {
        return deny(
          `${inside} visitor${inside > 1 ? "s are" : " is"} already with this patient. Please wait for them to come out.`,
          true,
        );
      }
      break;
    }
    case "MEDICAL_REP":
      if (!inWindows(settings.mrWindows, now))
        return deny(`Medical representatives are seen ${describeWindows(settings.mrWindows)}.`, true);
      break;
    case "VENDOR":
      if (!inWindows(settings.vendorWindows, now))
        return deny(`Vendor entry hours are ${describeWindows(settings.vendorWindows)}.`, true);
      break;
    case "MEETING":
      break;
  }

  return { action: "CHECK_IN", ok: true, reason: "Entry allowed. Welcome to Mediversal.", overridable: false };
}

export async function checkIn(args: {
  pass: PassWithRelations;
  method: EntryMethod;
  gate: string;
  score?: number;
  staffId?: string;
  note?: string;
}) {
  return db.visit.create({
    data: {
      passId: args.pass.id,
      visitorId: args.pass.visitorId,
      method: args.method,
      gate: args.gate,
      matchScore: args.score,
      staffId: args.staffId,
      note: args.note,
    },
  });
}

export async function checkOut(visitId: string, note?: string) {
  return db.visit.update({ where: { id: visitId }, data: { checkOutAt: new Date(), ...(note ? { note } : {}) } });
}

export function maskName(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0] + "•".repeat(Math.min(Math.max(w.length - 1, 2), 5)))
    .join(" ");
}

export function maskPhone(phone: string) {
  const d = phone.replace(/\D/g, "");
  return d.length >= 4 ? `••••••${d.slice(-4)}` : "••••";
}

export function normalizePhone(p: string) {
  const d = p.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) return d.slice(2);
  if (d.length === 11 && d.startsWith("0")) return d.slice(1);
  return d;
}
