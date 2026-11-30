import { db } from "@/lib/db";
import { fail, json, throttle } from "@/lib/http";
import { normalizePhone, passToken } from "@/lib/pass";

// "Check my request" — reference + phone must both match.
export async function POST(req: Request) {
  if (!throttle(req, "status", 20, 10 * 60_000)) return fail("Too many attempts. Please ask at reception.", 429);
  const { ref, phone } = (await req.json().catch(() => ({}))) as { ref?: string; phone?: string };
  if (!ref || !phone) return fail("Enter your reference number and mobile number.");
  let r = ref.trim().toUpperCase().replace(/\s/g, "");
  if (!r.startsWith("MV-")) r = `MV-${r.replace(/^MV/, "")}`;
  const pass = await db.pass.findUnique({ where: { ref: r }, include: { visitor: { select: { phone: true } } } });
  if (!pass || pass.visitor.phone !== normalizePhone(phone)) return fail("We couldn't find a request with those details.", 404);
  return json({ token: passToken(pass) });
}
