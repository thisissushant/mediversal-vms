import "server-only";
import { headers } from "next/headers";
import type { Prisma, PassType, StaffRole } from "@prisma/client";
import type { StaffSession } from "./auth";

export const ROLE_LABEL: Record<StaffRole, string> = {
  ADMIN: "Administrator",
  SECURITY: "Security desk",
  NURSE: "ICU nurse station",
  EXECUTIVE: "Management",
};

/** Which passes a staff member may approve / reject. */
export function approvalScope(s: StaffSession): Prisma.PassWhereInput {
  switch (s.role) {
    case "ADMIN":
      return {};
    case "SECURITY":
      return { type: { in: ["VENDOR", "MEDICAL_REP"] } };
    case "NURSE":
      return { type: "ICU" };
    case "EXECUTIVE":
      return { type: "MEETING", hostId: s.id };
  }
}

/** Which passes a staff member may view and manage in the Passes list. */
export function passScope(s: StaffSession): Prisma.PassWhereInput {
  switch (s.role) {
    case "ADMIN":
    case "SECURITY":
      return {};
    case "NURSE":
      return { type: "ICU" };
    case "EXECUTIVE":
      return { type: "MEETING", hostId: s.id };
  }
}

export function canDecide(s: StaffSession, pass: { type: PassType; hostId: string | null }) {
  if (s.role === "ADMIN") return true;
  if (s.role === "SECURITY") return pass.type === "VENDOR" || pass.type === "MEDICAL_REP";
  if (s.role === "NURSE") return pass.type === "ICU";
  return pass.type === "MEETING" && pass.hostId === s.id;
}

export function canManage(s: StaffSession, pass: { type: PassType; hostId: string | null }) {
  if (s.role === "ADMIN" || s.role === "SECURITY") return true;
  return canDecide(s, pass);
}

export async function requestOrigin() {
  const fromEnv = (process.env.APP_URL || "").replace(/\/$/, "");
  if (fromEnv) return fromEnv;
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host");
  const proto = h.get("x-forwarded-proto") || "https";
  return `${proto}://${host}`;
}

export type NavItem = { href: string; label: string; icon: string; roles: StaffRole[]; place: "tab" | "menu" };

export const NAV: NavItem[] = [
  { href: "/staff", label: "Today", icon: "home", roles: ["ADMIN", "SECURITY", "NURSE", "EXECUTIVE"], place: "tab" },
  { href: "/staff/approvals", label: "Approvals", icon: "inbox", roles: ["ADMIN", "SECURITY", "NURSE", "EXECUTIVE"], place: "tab" },
  { href: "/staff/invite", label: "Invite a guest", icon: "calendar", roles: ["ADMIN", "EXECUTIVE"], place: "tab" },
  { href: "/staff/passes", label: "Passes", icon: "ticket", roles: ["ADMIN", "SECURITY", "NURSE"], place: "tab" },
  { href: "/staff/patients", label: "ICU patients", icon: "bed", roles: ["ADMIN", "SECURITY", "NURSE"], place: "tab" },
  { href: "/staff/visits", label: "Visit log", icon: "list", roles: ["ADMIN", "SECURITY"], place: "tab" },
  { href: "/staff/kiosk", label: "Kiosk devices", icon: "monitor", roles: ["ADMIN", "SECURITY"], place: "menu" },
  { href: "/staff/team", label: "Staff accounts", icon: "users", roles: ["ADMIN"], place: "menu" },
  { href: "/staff/settings", label: "Settings", icon: "sliders", roles: ["ADMIN"], place: "menu" },
];
