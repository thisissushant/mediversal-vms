"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function StatusForm() {
  const router = useRouter();
  const [ref, setRef] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="card-float overflow-hidden"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        const res = await fetch("/api/pass/status", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ref, phone }),
        }).catch(() => null);
        const data = await res?.json().catch(() => null);
        setBusy(false);
        if (!res?.ok) return setError(data?.error || "Please try again.");
        router.push(`/p/${data.token}`);
      }}
    >
      <div className="border-b border-line px-6 py-4 text-center font-[family-name:var(--font-display)] font-semibold">Find your pass</div>
      <div className="grid gap-5 p-6">
        <div className="text-[20px] font-[family-name:var(--font-display)] font-semibold">Enter your reference and mobile number</div>
        {error && <div className="notice notice-bad">{error}</div>}
        <div className="fgroup">
          <label className="fbox">
            <span>Reference number · <span className="hindi">सन्दर्भ संख्या</span></span>
            <input className="font-mono uppercase" placeholder="MV-XXXXXX" value={ref} onChange={(e) => setRef(e.target.value)} />
          </label>
          <label className="fbox">
            <span>Mobile number · <span className="hindi">मोबाइल नंबर</span></span>
            <input inputMode="numeric" maxLength={10} placeholder="10-digit mobile" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))} />
          </label>
        </div>
        <p className="text-[14px] text-slate">The reference starts with MV- and was shown when you registered, and sent to your mobile.</p>
        <button className="btn btn-primary btn-lg w-full" disabled={busy}>
          {busy ? "Looking…" : "Continue"}
        </button>
      </div>
    </form>
  );
}
