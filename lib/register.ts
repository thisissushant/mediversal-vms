import "server-only";
import { z } from "zod";
import type { PassStatus, PassType, VisitorCategory } from "@prisma/client";
import { db } from "./db";
import { getSettings } from "./settings";
import { findFaceMatch, newPassRef, normalizePhone, passToken, PASS_LABEL } from "./pass";
import { audit, notify } from "./audit";
import { zonedToUtc, fmtDateTime } from "./time";

const face = z.object({
  descriptor: z.array(z.number().finite()).length(128),
  photo: z
    .string()
    .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/, "Invalid photo")
    .max(120_000, "Photo too large"),
  liveness: z.boolean(),
});

const base = {
  name: z.string().trim().min(2, "Please enter your full name").max(80),
  phone: z
    .string()
    .transform(normalizePhone)
    .pipe(z.string().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit mobile number")),
  idType: z.string().trim().max(40).optional(),
  idNumber: z.string().trim().max(40).optional(),
  consent: z.literal(true, { error: "Consent is required to store your face for entry" }),
  face,
};

export const registrationSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("ICU"),
    ...base,
    patientId: z.string().min(5),
    relation: z.string().trim().min(2, "Please tell us your relation to the patient").max(40),
  }),
  z.object({
    kind: z.enum(["VENDOR", "MEDICAL_REP"]),
    ...base,
    company: z.string().trim().min(2, "Company name is required").max(80),
    purpose: z.string().trim().min(3, "Please describe the purpose").max(200),
    hostDepartment: z.string().trim().max(80).optional(),
    hostName: z.string().trim().max(80).optional(),
  }),
  z.object({
    kind: z.literal("MEETING"),
    ...base,
    company: z.string().trim().max(80).optional(),
    hostId: z.string().min(5, "Choose whom you'd like to meet"),
    purpose: z.string().trim().min(3, "Please describe the purpose of the meeting").max(300),
    preferredAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).optional().or(z.literal("")),
  }),
]);

export type RegistrationInput = z.input<typeof registrationSchema>;

const CATEGORY: Record<PassType, VisitorCategory> = {
  ICU: "ICU_ATTENDANT",
  VENDOR: "VENDOR",
  MEDICAL_REP: "MEDICAL_REP",
  MEETING: "GUEST",
};

export class RegistrationError extends Error {}

export async function register(raw: unknown, origin: string) {
  const parsed = registrationSchema.safeParse(raw);
  if (!parsed.success) {
    throw new RegistrationError(parsed.error.issues[0]?.message || "Please check the form");
  }
  const input = parsed.data;
  const settings = await getSettings();
  if (settings.requireLiveness && !input.face.liveness) {
    throw new RegistrationError("Face check incomplete — please blink once when asked.");
  }
  const type = input.kind as PassType;
  const idLast4 = input.idNumber ? input.idNumber.replace(/\s/g, "").slice(-4).toUpperCase() : undefined;

  // 1. Resolve the visitor — the same face registering again reuses their record,
  //    so one person never ends up with two competing face profiles.
  const match = await findFaceMatch(input.face.descriptor);
  let visitor = match ? await db.visitor.findUnique({ where: { id: match.id } }) : null;
  if (visitor?.blacklisted) {
    await audit("public", "register.blocked", "Visitor", visitor.id, { kind: type });
    throw new RegistrationError("We can't complete this registration here. Please visit the security desk.");
  }

  const visitorData = {
    name: input.name,
    phone: input.phone,
    category: CATEGORY[type],
    company: "company" in input ? input.company || null : null,
    idType: input.idType || null,
    idLast4: idLast4 || null,
    photo: input.face.photo,
    faceDescriptor: input.face.descriptor,
    faceConsentAt: new Date(),
    faceErasedAt: null,
  };

  if (visitor) {
    if (visitor.phone !== input.phone) {
      await audit("public", "visitor.phone_changed", "Visitor", visitor.id, { from: visitor.phone, to: input.phone });
    }
    // Keep the original category and any details the new form didn't ask for.
    visitor = await db.visitor.update({
      where: { id: visitor.id },
      data: {
        ...visitorData,
        category: visitor.category,
        company: visitorData.company || visitor.company,
        idType: visitorData.idType || visitor.idType,
        idLast4: visitorData.idLast4 || visitor.idLast4,
      },
    });
  } else {
    visitor = await db.visitor.create({ data: visitorData });
  }

  // 2. Idempotency — an existing live pass for the same purpose is returned as-is.
  const existing = await db.pass.findFirst({
    where: {
      visitorId: visitor.id,
      type,
      status: { in: ["ACTIVE", "PENDING"] },
      ...(input.kind === "ICU" ? { patientId: input.patientId } : {}),
      ...(input.kind === "MEETING" ? { hostId: input.hostId } : {}),
    },
  });
  if (existing) {
    return {
      ref: existing.ref,
      status: existing.status,
      token: passToken(existing),
      existing: true,
      message:
        existing.status === "ACTIVE"
          ? "You're already registered. Your pass is below — next time just look at the camera."
          : "We already have your request. It's awaiting approval.",
    };
  }

  // 3. Create the pass according to the rules for each visitor type.
  const ref = await newPassRef();
  let status: PassStatus = "PENDING";
  let message = "";
  const now = new Date();
  const data: Parameters<typeof db.pass.create>[0]["data"] = {
    ref,
    type,
    visitorId: visitor.id,
    status,
  };

  if (input.kind === "ICU") {
    const patient = await db.patient.findUnique({ where: { id: input.patientId } });
    if (!patient || patient.status !== "ADMITTED") throw new RegistrationError("Patient not found in ICU. Please check with the nurse station.");
    const live = await db.pass.count({ where: { patientId: patient.id, type: "ICU", status: { in: ["ACTIVE", "PENDING"] } } });
    const underCap = live < patient.maxAttendants;
    status = settings.icuAutoApprove && underCap ? "ACTIVE" : "PENDING";
    message =
      status === "ACTIVE"
        ? "Registered. From your next visit, just look at the camera or show this QR code."
        : underCap
          ? "Registered. The ICU nurse station will verify and activate your pass shortly."
          : `This patient already has ${live} registered attendants. The ICU nurse station needs to approve your pass.`;
    Object.assign(data, {
      status,
      patientId: patient.id,
      relation: input.relation,
      validFrom: now,
      decisionNote: underCap ? null : "Attendant limit reached at registration",
    });
  } else if (input.kind === "VENDOR" || input.kind === "MEDICAL_REP") {
    const days = input.kind === "VENDOR" ? settings.vendorPassDays : settings.mrPassDays;
    status = settings.vendorRequiresApproval ? "PENDING" : "ACTIVE";
    message =
      status === "ACTIVE"
        ? "Registered. Show this QR code or look at the camera at the gate."
        : "Registered. The security desk will verify your details once; after approval this QR and your face work at the gate.";
    Object.assign(data, {
      status,
      purpose: input.purpose,
      hostDepartment: input.hostDepartment || null,
      hostName: input.hostName || null,
      validFrom: status === "ACTIVE" ? now : null,
      validUntil: status === "ACTIVE" ? new Date(now.getTime() + days * 864e5) : null,
    });
  } else if (input.kind === "MEETING") {
    const host = await db.staff.findFirst({
      where: { id: input.hostId, role: "EXECUTIVE", active: true, acceptsMeetingRequests: true },
    });
    if (!host) throw new RegistrationError("That person isn't accepting requests right now. Please ask at reception.");
    status = "PENDING";
    message = `Request sent to ${host.name}. You'll get your entry QR on this page once it's approved.`;
    Object.assign(data, {
      status,
      hostId: host.id,
      purpose: input.purpose,
      preferredAt: input.preferredAt ? zonedToUtc(input.preferredAt) : null,
    });
  } else {
    throw new RegistrationError("Unknown visitor type");
  }

  const pass = await db.pass.create({ data });
  const token = passToken(pass);
  const link = `${origin}/p/${token}`;
  await audit("public", "pass.created", "Pass", pass.id, { ref, type, status, faceReused: !!match });

  await notify({
    event: "pass.created",
    to: { name: visitor.name, phone: visitor.phone },
    message: `Mediversal: ${PASS_LABEL[type]} ${status === "ACTIVE" ? "pass ready" : "request received"} (${ref}). ${link}`,
    link,
    data: { ref, type, status },
  });

  if (input.kind === "MEETING" && pass.hostId) {
    const host = await db.staff.findUnique({ where: { id: pass.hostId } });
    await notify({
      event: "meeting.requested",
      to: { name: host?.name, phone: host?.phone, email: host?.email },
      message: `Meeting request from ${visitor.name}${"company" in input && input.company ? ` (${input.company})` : ""}: ${input.purpose}${pass.preferredAt ? ` — prefers ${fmtDateTime(pass.preferredAt)}` : ""}. Review: ${origin}/staff/approvals`,
      link: `${origin}/staff/approvals`,
      data: { ref },
    });
  }

  return { ref, status, token, existing: false, message };
}
