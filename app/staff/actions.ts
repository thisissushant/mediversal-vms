"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { StaffRole } from "@prisma/client";
import { db } from "@/lib/db";
import { hashPassword, pairKiosk, requireStaff, startSession, unpairKiosk, verifyLogin } from "@/lib/auth";
import { audit, notify } from "@/lib/audit";
import { getSettings, parseWindows, saveSettings } from "@/lib/settings";
import { newPassRef, normalizePhone, passToken, PASS_LABEL, checkOut } from "@/lib/pass";
import { canDecide, canManage, requestOrigin } from "@/lib/staff";
import { zonedToUtc, fmtDateTime } from "@/lib/time";

// ── helpers ───────────────────────────────────────────────────────

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (f: FormData, fallback: string) => {
  const b = str(f, "back");
  return b.startsWith("/staff") || b === "/gate" ? b : fallback;
};
function go(path: string, kind: "ok" | "err", msg: string): never {
  const [p, q] = path.split("?");
  const sp = new URLSearchParams(q);
  sp.delete("ok");
  sp.delete("err");
  sp.set(kind, msg);
  redirect(`${p}?${sp.toString()}`);
}

// ── auth ──────────────────────────────────────────────────────────

export async function loginAction(form: FormData) {
  const email = str(form, "email");
  const password = String(form.get("password") ?? "");
  const staff = await verifyLogin(email, password);
  if (!staff) {
    await audit(`login:${email.toLowerCase()}`, "auth.login_failed");
    redirect("/staff/login?err=" + encodeURIComponent("Incorrect email or password."));
  }
  await startSession({ id: staff.id, name: staff.name, email: staff.email, role: staff.role });
  await audit(staff.email, "auth.login");
  const next = str(form, "next");
  redirect(next.startsWith("/staff") || next === "/gate" ? next : "/staff");
}

export async function setupAdminAction(form: FormData) {
  if ((await db.staff.count()) > 0) redirect("/staff/login");
  const name = str(form, "name");
  const email = str(form, "email").toLowerCase();
  const password = String(form.get("password") ?? "");
  if (name.length < 2 || !/^\S+@\S+\.\S+$/.test(email) || password.length < 10) {
    redirect("/staff/setup?err=" + encodeURIComponent("Enter a name, a valid email and a password of at least 10 characters."));
  }
  const staff = await db.staff.create({
    data: { name, email, role: "ADMIN", designation: "System administrator", passwordHash: await hashPassword(password) },
  });
  await audit(email, "auth.first_admin_created", "Staff", staff.id);
  await startSession({ id: staff.id, name: staff.name, email: staff.email, role: staff.role });
  redirect("/staff?ok=" + encodeURIComponent("Welcome! Add your ICU patients, staff and kiosk devices to get started."));
}

export async function changeOwnPasswordAction(form: FormData) {
  const s = await requireStaff();
  const current = String(form.get("current") ?? "");
  const next = String(form.get("next") ?? "");
  const ok = await verifyLogin(s.email, current);
  if (!ok) go("/staff/account", "err", "Current password is incorrect.");
  if (next.length < 10) go("/staff/account", "err", "New password must be at least 10 characters.");
  await db.staff.update({ where: { id: s.id }, data: { passwordHash: await hashPassword(next) } });
  await audit(s.email, "auth.password_changed", "Staff", s.id);
  go("/staff/account", "ok", "Password updated.");
}

export async function updateAvailabilityAction(form: FormData) {
  const s = await requireStaff(["EXECUTIVE"]);
  const accepts = form.get("accepts") === "on";
  await db.staff.update({ where: { id: s.id }, data: { acceptsMeetingRequests: accepts, phone: str(form, "phone") || null } });
  go("/staff/account", "ok", accepts ? "You're listed on the kiosk for meeting requests." : "You're hidden from the kiosk meeting list.");
}

// ── approvals ─────────────────────────────────────────────────────

export async function approvePassAction(form: FormData) {
  const s = await requireStaff();
  const to = back(form, "/staff/approvals");
  const pass = await db.pass.findUnique({ where: { id: str(form, "passId") }, include: { visitor: true, host: true } });
  if (!pass || !canDecide(s, pass)) go(to, "err", "You can't approve this pass.");
  if (pass.status !== "PENDING") go(to, "err", "This request was already decided.");
  const settings = await getSettings();
  const now = new Date();
  const note = str(form, "note") || null;
  const data: Record<string, unknown> = { status: "ACTIVE", decidedById: s.id, decidedAt: now, decisionNote: note };

  if (pass.type === "MEETING") {
    const at = str(form, "scheduledAt");
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at)) go(to, "err", "Choose the meeting date and time.");
    const scheduledAt = zonedToUtc(at);
    Object.assign(data, {
      scheduledAt,
      validFrom: new Date(scheduledAt.getTime() - settings.meetingBeforeMins * 60e3),
      validUntil: new Date(scheduledAt.getTime() + settings.meetingAfterMins * 60e3),
      maxEntries: 1,
    });
  } else if (pass.type === "VENDOR" || pass.type === "MEDICAL_REP") {
    const days = Math.min(365, Math.max(1, Number(str(form, "days")) || (pass.type === "VENDOR" ? settings.vendorPassDays : settings.mrPassDays)));
    Object.assign(data, { validFrom: now, validUntil: new Date(now.getTime() + days * 864e5) });
  } else {
    Object.assign(data, { validFrom: now });
  }

  const updated = await db.pass.update({ where: { id: pass.id }, data });
  await audit(s.email, "pass.approved", "Pass", pass.id, { ref: pass.ref });
  const link = `${await requestOrigin()}/p/${passToken(updated)}`;
  await notify({
    event: "pass.approved",
    to: { name: pass.visitor.name, phone: pass.visitor.phone },
    message:
      pass.type === "MEETING"
        ? `Mediversal: Your meeting with ${pass.host?.name} is confirmed for ${fmtDateTime(updated.scheduledAt)}. Your entry pass: ${link}`
        : `Mediversal: Your ${PASS_LABEL[pass.type]} pass ${pass.ref} is approved. ${link}`,
    link,
    data: { ref: pass.ref },
  });
  revalidatePath("/staff", "layout");
  go(to, "ok", `Approved ${pass.visitor.name} (${pass.ref}).`);
}

export async function rejectPassAction(form: FormData) {
  const s = await requireStaff();
  const to = back(form, "/staff/approvals");
  const pass = await db.pass.findUnique({ where: { id: str(form, "passId") }, include: { visitor: true } });
  if (!pass || !canDecide(s, pass)) go(to, "err", "You can't decide this pass.");
  if (pass.status !== "PENDING") go(to, "err", "This request was already decided.");
  const note = str(form, "note") || null;
  await db.pass.update({ where: { id: pass.id }, data: { status: "REJECTED", decidedById: s.id, decidedAt: new Date(), decisionNote: note } });
  await audit(s.email, "pass.rejected", "Pass", pass.id, { ref: pass.ref, note });
  await notify({
    event: "pass.rejected",
    to: { name: pass.visitor.name, phone: pass.visitor.phone },
    message: `Mediversal: Your request ${pass.ref} could not be approved.${note ? " " + note : ""}`,
  });
  revalidatePath("/staff", "layout");
  go(to, "ok", `Declined ${pass.visitor.name} (${pass.ref}).`);
}

// ── pass management ───────────────────────────────────────────────

async function managedPass(form: FormData) {
  const s = await requireStaff();
  const pass = await db.pass.findUnique({ where: { id: str(form, "passId") }, include: { visitor: true } });
  const to = back(form, `/staff/passes/${str(form, "passId")}`);
  if (!pass || !canManage(s, pass)) go(to, "err", "You can't manage this pass.");
  return { s, pass, to };
}

export async function revokePassAction(form: FormData) {
  const { s, pass, to } = await managedPass(form);
  const note = str(form, "note") || "Revoked by staff";
  await db.pass.update({ where: { id: pass.id }, data: { status: "REVOKED", decisionNote: note, decidedById: s.id, decidedAt: new Date() } });
  await audit(s.email, "pass.revoked", "Pass", pass.id, { note });
  await notify({ event: "pass.revoked", to: { name: pass.visitor.name, phone: pass.visitor.phone }, message: `Mediversal: Your pass ${pass.ref} has been cancelled.` });
  revalidatePath("/staff", "layout");
  go(to, "ok", "Pass revoked. The QR code and face entry no longer work for it.");
}

export async function reissueQrAction(form: FormData) {
  const { s, pass, to } = await managedPass(form);
  const updated = await db.pass.update({ where: { id: pass.id }, data: { tokenVersion: { increment: 1 } } });
  await audit(s.email, "pass.qr_reissued", "Pass", pass.id);
  const link = `${await requestOrigin()}/p/${passToken(updated)}`;
  await notify({ event: "pass.approved", to: { name: pass.visitor.name, phone: pass.visitor.phone }, message: `Mediversal: New QR for pass ${pass.ref}: ${link}`, link });
  go(to, "ok", "New QR issued. The old QR code stops working immediately.");
}

export async function extendPassAction(form: FormData) {
  const { s, pass, to } = await managedPass(form);
  const until = str(form, "validUntil");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(until)) go(to, "err", "Choose a date.");
  const validUntil = zonedToUtc(`${until}T23:59`);
  await db.pass.update({
    where: { id: pass.id },
    data: { validUntil, ...(pass.status === "EXPIRED" ? { status: "ACTIVE" } : {}) },
  });
  await audit(s.email, "pass.validity_changed", "Pass", pass.id, { validUntil });
  go(to, "ok", "Validity updated.");
}

export async function setBlacklistAction(form: FormData) {
  const s = await requireStaff(["ADMIN", "SECURITY"]);
  const visitorId = str(form, "visitorId");
  const on = str(form, "on") === "1";
  const reason = str(form, "reason") || null;
  const to = back(form, "/staff/passes");
  if (on && !reason) go(to, "err", "Give a reason for restricting entry.");
  await db.visitor.update({ where: { id: visitorId }, data: { blacklisted: on, blacklistReason: on ? reason : null } });
  if (on) await db.pass.updateMany({ where: { visitorId, status: { in: ["ACTIVE", "PENDING"] } }, data: { status: "REVOKED", decisionNote: `Restricted: ${reason}` } });
  await audit(s.email, on ? "visitor.restricted" : "visitor.unrestricted", "Visitor", visitorId, { reason });
  go(to, "ok", on ? "Visitor restricted and their passes revoked." : "Restriction removed.");
}

export async function eraseBiometricAction(form: FormData) {
  const s = await requireStaff(["ADMIN", "SECURITY"]);
  const visitorId = str(form, "visitorId");
  await db.visitor.update({ where: { id: visitorId }, data: { faceDescriptor: [], photo: null, faceErasedAt: new Date() } });
  await audit(s.email, "visitor.biometric_erased", "Visitor", visitorId);
  go(back(form, "/staff/passes"), "ok", "Face data erased. The visitor can still enter with their QR pass.");
}

export async function checkoutVisitAction(form: FormData) {
  const s = await requireStaff(["ADMIN", "SECURITY", "NURSE"]);
  const id = str(form, "visitId");
  await checkOut(id, `Checked out by ${s.name}`);
  await audit(s.email, "visit.check_out_manual", "Visit", id);
  revalidatePath("/staff", "layout");
  go(back(form, "/staff"), "ok", "Visitor checked out.");
}

// ── ICU patients ─────────────────────────────────────────────────

export async function savePatientAction(form: FormData) {
  const s = await requireStaff(["ADMIN", "NURSE"]);
  const id = str(form, "id");
  const data = {
    uhid: str(form, "uhid").toUpperCase(),
    name: str(form, "name"),
    unit: str(form, "unit").toUpperCase(),
    bed: str(form, "bed").toUpperCase(),
    maxAttendants: Math.min(10, Math.max(1, Number(str(form, "maxAttendants")) || 3)),
    maxConcurrent: Math.min(5, Math.max(1, Number(str(form, "maxConcurrent")) || 1)),
    notes: str(form, "notes") || null,
  };
  if (!data.uhid || !data.name || !data.unit || !data.bed) go("/staff/patients", "err", "UHID, name, unit and bed are required.");
  const clash = await db.patient.findUnique({ where: { uhid: data.uhid } });
  if (clash && clash.id !== id) {
    if (clash.status === "DISCHARGED" && !id) {
      // Re-admission: reuse the record.
      await db.patient.update({ where: { id: clash.id }, data: { ...data, status: "ADMITTED", admittedAt: new Date(), dischargedAt: null } });
      await audit(s.email, "patient.readmitted", "Patient", clash.id);
      go("/staff/patients", "ok", `${data.name} re-admitted to ${data.unit}.`);
    }
    go("/staff/patients", "err", `UHID ${data.uhid} is already admitted.`);
  }
  if (id) {
    await db.patient.update({ where: { id }, data });
    await audit(s.email, "patient.updated", "Patient", id);
  } else {
    const p = await db.patient.create({ data });
    await audit(s.email, "patient.admitted", "Patient", p.id);
  }
  revalidatePath("/staff/patients");
  go("/staff/patients", "ok", id ? "Patient updated." : `${data.name} added to ${data.unit}.`);
}

export async function dischargePatientAction(form: FormData) {
  const s = await requireStaff(["ADMIN", "NURSE"]);
  const id = str(form, "id");
  const p = await db.patient.update({ where: { id }, data: { status: "DISCHARGED", dischargedAt: new Date() } });
  const r = await db.pass.updateMany({
    where: { patientId: id, status: { in: ["ACTIVE", "PENDING"] } },
    data: { status: "EXPIRED", decisionNote: "Patient discharged / transferred out of ICU" },
  });
  await audit(s.email, "patient.discharged", "Patient", id, { passesClosed: r.count });
  revalidatePath("/staff/patients");
  go("/staff/patients", "ok", `${p.name} discharged. ${r.count} attendant pass${r.count === 1 ? "" : "es"} closed.`);
}

// ── staff accounts ───────────────────────────────────────────────

const ROLES: StaffRole[] = ["ADMIN", "SECURITY", "NURSE", "EXECUTIVE"];

export async function createStaffAction(form: FormData) {
  const s = await requireStaff(["ADMIN"]);
  const role = str(form, "role") as StaffRole;
  const email = str(form, "email").toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!ROLES.includes(role)) go("/staff/team", "err", "Choose a role.");
  if (!/^\S+@\S+\.\S+$/.test(email)) go("/staff/team", "err", "Enter a valid email.");
  if (password.length < 10) go("/staff/team", "err", "Temporary password must be at least 10 characters.");
  if (await db.staff.findUnique({ where: { email } })) go("/staff/team", "err", "That email already has an account.");
  const st = await db.staff.create({
    data: {
      name: str(form, "name"),
      email,
      role,
      designation: str(form, "designation") || null,
      department: str(form, "department") || null,
      phone: normalizePhone(str(form, "phone")) || null,
      passwordHash: await hashPassword(password),
    },
  });
  await audit(s.email, "staff.created", "Staff", st.id, { role });
  go("/staff/team", "ok", `${st.name} added. Share the temporary password securely; they can change it under My account.`);
}

export async function toggleStaffAction(form: FormData) {
  const s = await requireStaff(["ADMIN"]);
  const id = str(form, "id");
  if (id === s.id) go("/staff/team", "err", "You can't deactivate yourself.");
  const st = await db.staff.findUnique({ where: { id } });
  if (!st) go("/staff/team", "err", "Not found.");
  await db.staff.update({ where: { id }, data: { active: !st.active } });
  await audit(s.email, st.active ? "staff.deactivated" : "staff.activated", "Staff", id);
  go("/staff/team", "ok", `${st.name} ${st.active ? "deactivated" : "re-activated"}.`);
}

export async function resetStaffPasswordAction(form: FormData) {
  const s = await requireStaff(["ADMIN"]);
  const id = str(form, "id");
  const password = String(form.get("password") ?? "");
  if (password.length < 10) go("/staff/team", "err", "Temporary password must be at least 10 characters.");
  await db.staff.update({ where: { id }, data: { passwordHash: await hashPassword(password) } });
  await audit(s.email, "staff.password_reset", "Staff", id);
  go("/staff/team", "ok", "Password reset.");
}

// ── settings ─────────────────────────────────────────────────────

export async function saveSettingsAction(form: FormData) {
  const s = await requireStaff(["ADMIN"]);
  const num = (k: string, min: number, max: number) => Math.min(max, Math.max(min, Number(str(form, k))));
  let patch;
  try {
    patch = {
      icuWindows: parseWindows(str(form, "icuWindows")),
      mrWindows: parseWindows(str(form, "mrWindows")),
      vendorWindows: parseWindows(str(form, "vendorWindows")),
      enforceIcuHours: form.get("enforceIcuHours") === "on",
      icuAutoApprove: form.get("icuAutoApprove") === "on",
      vendorRequiresApproval: form.get("vendorRequiresApproval") === "on",
      requireLiveness: form.get("requireLiveness") === "on",
      vendorPassDays: num("vendorPassDays", 1, 365),
      mrPassDays: num("mrPassDays", 1, 365),
      meetingBeforeMins: num("meetingBeforeMins", 0, 600),
      meetingAfterMins: num("meetingAfterMins", 15, 1440),
      faceMatchThreshold: num("faceMatchThreshold", 0.3, 0.6),
      biometricRetentionDays: num("biometricRetentionDays", 1, 365),
      autoCheckoutHours: num("autoCheckoutHours", 1, 48),
    };
  } catch (e) {
    go("/staff/settings", "err", (e as Error).message);
  }
  await saveSettings(patch);
  await audit(s.email, "settings.updated", undefined, undefined, patch);
  go("/staff/settings", "ok", "Settings saved.");
}

// ── kiosk devices ────────────────────────────────────────────────

export async function pairKioskAction(form: FormData) {
  const s = await requireStaff(["ADMIN", "SECURITY"]);
  const gate = str(form, "gate") || "Main entrance";
  const mode = (["IN", "OUT", "BOTH"].includes(str(form, "mode")) ? str(form, "mode") : "BOTH") as "IN" | "OUT" | "BOTH";
  await pairKiosk({ gate, mode, pairedBy: s.email });
  await audit(s.email, "kiosk.paired", undefined, undefined, { gate, mode });
  go("/staff/kiosk", "ok", `This device is now the “${gate}” kiosk. Sign out, then open /gate in full-screen.`);
}

export async function unpairKioskAction() {
  const s = await requireStaff(["ADMIN", "SECURITY"]);
  await unpairKiosk();
  await audit(s.email, "kiosk.unpaired");
  go("/staff/kiosk", "ok", "Kiosk mode removed from this device.");
}

// ── executive invites ────────────────────────────────────────────

export async function inviteGuestAction(form: FormData) {
  const s = await requireStaff(["ADMIN", "EXECUTIVE"]);
  const name = str(form, "name");
  const phone = normalizePhone(str(form, "phone"));
  const at = str(form, "scheduledAt");
  const hostId = s.role === "EXECUTIVE" ? s.id : str(form, "hostId");
  if (name.length < 2) go("/staff/invite", "err", "Enter the guest's name.");
  if (!/^[6-9]\d{9}$/.test(phone)) go("/staff/invite", "err", "Enter a valid 10-digit mobile number.");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at)) go("/staff/invite", "err", "Choose the meeting date and time.");
  const host = await db.staff.findFirst({ where: { id: hostId, role: "EXECUTIVE", active: true } });
  if (!host) go("/staff/invite", "err", "Choose whom the guest is meeting.");
  const settings = await getSettings();
  const scheduledAt = zonedToUtc(at);
  const visitor =
    (await db.visitor.findFirst({ where: { phone, category: "GUEST", blacklisted: false }, orderBy: { updatedAt: "desc" } })) ||
    (await db.visitor.create({ data: { name, phone, category: "GUEST", company: str(form, "company") || null } }));
  const pass = await db.pass.create({
    data: {
      ref: await newPassRef(),
      type: "MEETING",
      status: "ACTIVE",
      visitorId: visitor.id,
      hostId: host.id,
      purpose: str(form, "purpose") || "Meeting",
      scheduledAt,
      validFrom: new Date(scheduledAt.getTime() - settings.meetingBeforeMins * 60e3),
      validUntil: new Date(scheduledAt.getTime() + settings.meetingAfterMins * 60e3),
      maxEntries: 1,
      decidedById: s.id,
      decidedAt: new Date(),
      decisionNote: "Pre-approved invite",
    },
  });
  const link = `${await requestOrigin()}/p/${passToken(pass)}`;
  await audit(s.email, "pass.invite_created", "Pass", pass.id, { ref: pass.ref });
  await notify({
    event: "pass.approved",
    to: { name, phone },
    message: `Mediversal: ${host.name} has invited you on ${fmtDateTime(scheduledAt)}. Show this QR at the gate: ${link}`,
    link,
  });
  redirect(`/staff/passes/${pass.id}?ok=${encodeURIComponent("Invite created. Share the pass link with your guest.")}`);
}
