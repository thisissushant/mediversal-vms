import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/staff/AuthFrame";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { loginAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Staff sign in" };

export default async function Login({ searchParams }: { searchParams: Promise<{ err?: string; next?: string }> }) {
  const { err, next } = await searchParams;
  if ((await db.staff.count()) === 0) redirect("/staff/setup");
  if (await getSession()) redirect(next || "/staff");
  return (
    <AuthFrame title="Welcome back" sub="Security desk, ICU nurse stations and management.">
      <form action={loginAction} className="grid gap-4">
        {err && <div className="notice notice-bad">{err}</div>}
        <input type="hidden" name="next" value={next || ""} />
        <div className="fgroup">
          <label className="fbox">
            <span>Work email</span>
            <input name="email" type="email" autoComplete="username" required autoFocus />
          </label>
          <label className="fbox">
            <span>Password</span>
            <input name="password" type="password" autoComplete="current-password" required />
          </label>
        </div>
        <button className="btn btn-primary btn-lg mt-1 w-full">Continue</button>
      </form>
    </AuthFrame>
  );
}
