import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { AuthFrame } from "@/components/staff/AuthFrame";
import { setupAdminAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "First-time setup" };

export default async function Setup({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  if ((await db.staff.count()) > 0) redirect("/staff/login");
  const { err } = await searchParams;
  return (
    <AuthFrame title="First-time setup" sub="Create the first administrator account. This screen disappears once an account exists.">
      <form action={setupAdminAction} className="grid gap-4">
        {err && <div className="notice notice-bad">{err}</div>}
        <div className="fgroup">
          <label className="fbox">
            <span>Your name</span>
            <input name="name" required />
          </label>
          <label className="fbox">
            <span>Work email</span>
            <input name="email" type="email" required />
          </label>
          <label className="fbox">
            <span>Password · at least 10 characters</span>
            <input name="password" type="password" minLength={10} required autoComplete="new-password" />
          </label>
        </div>
        <button className="btn btn-primary btn-lg mt-1 w-full">Create administrator</button>
      </form>
    </AuthFrame>
  );
}
