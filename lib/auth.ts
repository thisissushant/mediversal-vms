import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import type { StaffRole } from "@prisma/client";
import { db } from "./db";
import { env } from "./env";

const SESSION_COOKIE = "mv_staff";
const KIOSK_COOKIE = "mv_kiosk";
const SESSION_HOURS = 12;

export type StaffSession = { id: string; name: string; email: string; role: StaffRole };
export type KioskDevice = { gate: string; mode: "IN" | "OUT" | "BOTH"; pairedBy: string };

async function sign(payload: Record<string, unknown>, aud: string, expires: string) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(aud)
    .setIssuedAt()
    .setExpirationTime(expires)
    .sign(env.authSecret);
}

async function verify<T>(token: string | undefined, aud: string): Promise<T | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, env.authSecret, { audience: aud });
    return payload as T;
  } catch {
    return null;
  }
}

// ── Staff sessions ────────────────────────────────────────────────

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, 11);
}

export async function verifyLogin(email: string, password: string) {
  const staff = await db.staff.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!staff || !staff.active) return null;
  const ok = await bcrypt.compare(password, staff.passwordHash);
  return ok ? staff : null;
}

export async function startSession(s: StaffSession) {
  const token = await sign({ ...s }, "staff", `${SESSION_HOURS}h`);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_HOURS * 3600,
  });
}

export async function endSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function getSession(): Promise<StaffSession | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const s = await verify<StaffSession>(token, "staff");
  if (!s) return null;
  // Re-check the account is still active (cheap; keeps deactivation immediate).
  const staff = await db.staff.findUnique({ where: { id: s.id }, select: { active: true, role: true, name: true } });
  if (!staff?.active) return null;
  return { id: s.id, email: s.email, name: staff.name, role: staff.role };
}

/** For server components / actions: redirect to login if not signed in or role not allowed. */
export async function requireStaff(roles?: StaffRole[]): Promise<StaffSession> {
  const s = await getSession();
  if (!s) redirect("/staff/login");
  if (roles && !roles.includes(s.role)) redirect("/staff?denied=1");
  return s;
}

// ── Kiosk device pairing ──────────────────────────────────────────

export async function pairKiosk(device: KioskDevice) {
  const token = await sign({ ...device }, "kiosk", "365d");
  (await cookies()).set(KIOSK_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 365 * 24 * 3600,
  });
}

export async function unpairKiosk() {
  (await cookies()).delete(KIOSK_COOKIE);
}

export async function getKiosk(): Promise<KioskDevice | null> {
  return verify<KioskDevice>((await cookies()).get(KIOSK_COOKIE)?.value, "kiosk");
}

/** Gate endpoints accept either a paired kiosk device or a signed-in staff member. */
export async function getGateActor() {
  const [kiosk, staff] = await Promise.all([getKiosk(), getSession()]);
  if (!kiosk && !staff) return null;
  return {
    kiosk,
    staff,
    label: staff ? staff.email : `kiosk:${kiosk!.gate}`,
    gate: kiosk?.gate || "Security desk",
    mode: (kiosk?.mode || "BOTH") as KioskDevice["mode"],
  };
}

// ── Short-lived identification tickets (identify → commit) ────────

export type GateTicket = { visitorId: string; method: "FACE" | "QR" | "MANUAL"; score?: number; passId?: string };

export async function issueTicket(t: GateTicket) {
  return sign({ ...t }, "gate-ticket", "3m");
}

export async function readTicket(token: string) {
  return verify<GateTicket>(token, "gate-ticket");
}
