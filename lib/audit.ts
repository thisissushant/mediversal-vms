import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { env } from "./env";

export async function audit(
  actor: string,
  action: string,
  entity?: string,
  entityId?: string,
  meta?: Prisma.InputJsonValue,
) {
  try {
    await db.auditLog.create({ data: { actor, action, entity, entityId, meta } });
  } catch (e) {
    console.error("audit failed", e);
  }
}

export type Notification = {
  event:
    | "pass.created"
    | "pass.approved"
    | "pass.rejected"
    | "pass.revoked"
    | "meeting.requested"
    | "meeting.arrived"
    | "visit.checked_in"
    | "visit.checked_out";
  to?: { name?: string; phone?: string | null; email?: string | null };
  message: string;
  link?: string;
  data?: Record<string, unknown>;
};

/**
 * Notification hook. Every event is POSTed to NOTIFY_WEBHOOK_URL (if set) so you can
 * route it to an SMS / WhatsApp Business / email provider without changing this app.
 */
export async function notify(n: Notification) {
  if (!env.notifyWebhook) {
    if (process.env.NODE_ENV !== "production") console.info("[notify]", n.event, n.to?.phone || n.to?.email, n.message);
    return;
  }
  try {
    await fetch(env.notifyWebhook, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...n, at: new Date().toISOString(), source: "mediversal-vms" }),
      signal: AbortSignal.timeout(4000),
    });
  } catch (e) {
    console.error("notify failed", e);
  }
}
