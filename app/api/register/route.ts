import { register, RegistrationError } from "@/lib/register";
import { fail, json, originOf, throttle } from "@/lib/http";

export async function POST(req: Request) {
  if (!throttle(req, "register", 12, 10 * 60_000)) return fail("Too many attempts. Please ask at reception.", 429);
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail("Invalid request");
  }
  try {
    const result = await register(body, originOf(req));
    return json(result, result.existing ? 200 : 201);
  } catch (e) {
    if (e instanceof RegistrationError) return fail(e.message, 422);
    console.error(e);
    return fail("Something went wrong. Please try again or ask at reception.", 500);
  }
}
