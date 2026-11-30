"use client";
/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { FaceCapture, type FaceResult } from "../face/FaceCapture";
import { QrScanner } from "../QrScanner";
import { Icon } from "../Icon";

type Decision = { action: "CHECK_IN" | "CHECK_OUT" | "DENY"; ok: boolean; reason: string; overridable: boolean };
type PassInfo = { id: string; ref: string; type: string; label: string; status: string; detail: string; decision: Decision };
type Identified = {
  found: true;
  ticket: string;
  visitor: { name: string; category: string; company: string | null; photo: string | null; phone: string; blacklisted: boolean };
  passes: PassInfo[];
  score?: number;
  staffMode: boolean;
};
type Result = { result: "IN" | "OUT" | "DENIED"; name?: string; message: string; where?: string; overridable?: boolean };

type View =
  | { k: "scan" }
  | { k: "busy" }
  | { k: "choose"; data: Identified }
  | { k: "result"; r: Result; data?: Identified };

export function GateClient({
  gate,
  mode,
  staffMode,
  requireLiveness,
}: {
  gate: string;
  mode: "IN" | "OUT" | "BOTH";
  staffMode: boolean;
  requireLiveness: boolean;
}) {
  const [tab, setTab] = useState<"face" | "qr" | "search">("face");
  const [view, setView] = useState<View>({ k: "scan" });
  const [query, setQuery] = useState("");
  const [override, setOverride] = useState("");
  const resetTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const reset = useCallback(() => {
    clearTimeout(resetTimer.current);
    setOverride("");
    setView({ k: "scan" });
  }, []);

  const showResult = useCallback(
    (r: Result, data?: Identified) => {
      setView({ k: "result", r, data });
      clearTimeout(resetTimer.current);
      if (!staffMode) resetTimer.current = setTimeout(reset, r.result === "DENIED" ? 8000 : 5000);
    },
    [staffMode, reset],
  );

  useEffect(() => () => clearTimeout(resetTimer.current), []);

  const commit = useCallback(
    async (data: Identified, passId: string, overrideNote?: string) => {
      setView({ k: "busy" });
      const res = await fetch("/api/gate/commit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ticket: data.ticket, passId, override: overrideNote }),
      }).catch(() => null);
      const body = await res?.json().catch(() => null);
      if (!res?.ok) return showResult({ result: "DENIED", message: body?.error || "Network problem. Please try again." });
      showResult(body as Result, data);
    },
    [showResult],
  );

  const identify = useCallback(
    async (payload: Record<string, unknown>) => {
      setView({ k: "busy" });
      const res = await fetch("/api/gate/identify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      }).catch(() => null);
      const body = await res?.json().catch(() => null);
      if (!res?.ok) return showResult({ result: "DENIED", message: body?.error || "Network problem. Please try again." });
      if (!body.found) return showResult({ result: "DENIED", message: body.reason });
      const data = body as Identified;
      const actionable = data.passes.filter((p) => p.decision.ok);
      if (!data.staffMode && actionable.length === 1) return commit(data, actionable[0].id);
      if (!data.staffMode && actionable.length === 0) {
        return showResult({ result: "DENIED", name: data.visitor.name, message: data.passes[0]?.decision.reason || "No active pass found. Please register." }, data);
      }
      setView({ k: "choose", data });
    },
    [commit, showResult],
  );

  const onFace = useCallback((f: FaceResult) => identify({ method: "FACE", descriptor: f.descriptor, liveness: f.liveness }), [identify]);
  const onQr = useCallback((code: string) => identify({ method: "QR", code }), [identify]);

  const scanning = view.k === "scan";

  return (
    <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
      <div>
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex gap-2">
            {(
              [
                ["face", "Face", "face"],
                ["qr", "QR pass", "qr"],
                ...(staffMode ? [["search", "Search", "search"]] : []),
              ] as [typeof tab, string, "face" | "qr" | "search"][]
            ).map(([k, label, ic]) => (
              <button
                key={k}
                onClick={() => {
                  setTab(k);
                  reset();
                }}
                aria-pressed={tab === k}
                className="chip !px-4 !py-2.5"
              >
                <Icon name={ic} size={18} /> {label}
              </button>
            ))}
          </div>
          <span className="hidden items-center gap-1.5 text-[14px] text-slate sm:inline-flex">
            <Icon name="door" size={16} /> {gate} · {mode === "BOTH" ? "In & out" : mode === "IN" ? "Entry" : "Exit"}
          </span>
        </div>

        {tab === "face" && <FaceCapture mode="identify" requireLiveness={requireLiveness} paused={!scanning} onResult={onFace} />}
        {tab === "qr" && <QrScanner paused={!scanning} onCode={onQr} />}
        {tab === "search" && (
          <form
            className="card grid gap-3 p-6"
            onSubmit={(e) => {
              e.preventDefault();
              if (query.trim()) identify({ method: "MANUAL", query });
            }}
          >
            <div className="label">Find by pass reference or mobile number</div>
            <div className="flex gap-2">
              <input className="input input-lg" placeholder="MV-XXXXXX or 98xxxxxxxx" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
              <button className="btn btn-primary btn-lg">
                <Icon name="search" size={20} />
              </button>
            </div>
            <p className="text-sm text-slate">Use this when a visitor can&apos;t use face or QR. Every manual entry is logged against your name.</p>
          </form>
        )}
      </div>

      <div aria-live="polite">
        {view.k === "scan" && (
          <div className="card grid h-full place-items-center p-8 text-center">
            <div>
              <div className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-full bg-paper text-ink">
                <Icon name={tab === "qr" ? "qr" : tab === "search" ? "search" : "face"} size={34} />
              </div>
              <div className="font-[family-name:var(--font-display)] text-2xl font-semibold">
                {tab === "face" ? "Look at the camera" : tab === "qr" ? "Show your QR pass" : "Search a visitor"}
              </div>
              <div className="hindi text-lg text-slate">{tab === "face" ? "कैमरे की ओर देखें" : tab === "qr" ? "अपना QR पास दिखाएँ" : "आगंतुक खोजें"}</div>
              {!staffMode && (
                <p className="mx-auto mt-5 max-w-xs text-sm text-slate">
                  First visit?{" "}
                  <Link href="/" className="font-semibold text-blue underline">
                    Register here
                  </Link>
                  .
                </p>
              )}
            </div>
          </div>
        )}

        {view.k === "busy" && (
          <div className="card grid h-full place-items-center p-8 text-center">
            <div>
              <div className="mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-4 border-line border-t-blue" />
              <div className="font-[family-name:var(--font-display)] text-xl font-semibold">Checking…</div>
              <div className="hindi text-slate">जाँच हो रही है…</div>
            </div>
          </div>
        )}

        {view.k === "choose" && (
          <div className="card-float overflow-hidden fade-up">
            <VisitorHeader v={view.data.visitor} score={view.data.score} staff={view.data.staffMode} />
            <div className="grid gap-3 p-5">
              {view.data.visitor.blacklisted && <div className="notice notice-bad font-semibold">Visitor is on the restricted list. Do not admit; inform security in-charge.</div>}
              <div className="font-[family-name:var(--font-display)] font-semibold">{view.data.passes.length > 1 ? "Choose the visit" : "Pass"}</div>
              {view.data.passes.map((p) => (
                <div key={p.id} className="rounded-xl border border-line p-4 transition-colors hover:border-ink">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-[family-name:var(--font-display)] font-semibold">{p.label}</div>
                      <div className="text-sm text-slate">{p.detail}</div>
                      <div className="mono-ref mt-1">{p.ref}</div>
                    </div>
                    <span className={`pill ${p.decision.ok ? "pill-ok" : "pill-bad"}`}>{p.decision.ok ? (p.decision.action === "CHECK_OUT" ? "Inside" : "Allowed") : "Blocked"}</span>
                  </div>
                  {!p.decision.ok && <div className="mt-2 text-sm text-bad">{p.decision.reason}</div>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {p.decision.ok && (
                      <button className={`btn ${p.decision.action === "CHECK_OUT" ? "btn-navy" : "btn-accent"}`} onClick={() => commit(view.data, p.id)}>
                        <Icon name={p.decision.action === "CHECK_OUT" ? "logout" : "check"} size={18} /> {p.decision.action === "CHECK_OUT" ? "Check out" : "Check in"}
                      </button>
                    )}
                    {view.data.staffMode && !p.decision.ok && p.decision.overridable && (
                      <div className="flex w-full gap-2">
                        <input className="input" placeholder="Reason for override (required)" value={override} onChange={(e) => setOverride(e.target.value)} />
                        <button className="btn btn-primary" disabled={override.trim().length < 3} onClick={() => commit(view.data, p.id, override)}>
                          Allow
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
              <button className="btn btn-ghost mt-1" onClick={reset}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {view.k === "result" && <ResultPanel r={view.r} data={view.data} onNext={reset} staff={staffMode} />}
      </div>
    </div>
  );
}

function VisitorHeader({ v, score, staff }: { v: Identified["visitor"]; score?: number; staff: boolean }) {
  return (
    <div className="flex items-center gap-4 border-b border-line p-5">
      {v.photo ? (
        <img src={v.photo} alt="" className="h-16 w-16 rounded-full object-cover" />
      ) : (
        <div className="grid h-16 w-16 place-items-center rounded-full bg-paper text-slate">
          <Icon name="user" />
        </div>
      )}
      <div className="min-w-0">
        <div className="truncate font-[family-name:var(--font-display)] text-[20px] font-semibold">{v.name}</div>
        <div className="text-[14px] text-slate">
          {({ ICU_ATTENDANT: "ICU attendant", VENDOR: "Vendor", MEDICAL_REP: "Medical rep", GUEST: "Guest" } as Record<string, string>)[v.category] || v.category}
          {v.company ? ` · ${v.company}` : ""}
        </div>
        <div className="text-[14px] text-slate">
          {v.phone}
          {staff && score != null && <span className="pill pill-info ml-2">Face match {Math.round((1 - score) * 100)}%</span>}
        </div>
      </div>
    </div>
  );
}

function ResultPanel({ r, data, onNext, staff }: { r: Result; data?: Identified; onNext: () => void; staff: boolean }) {
  const cfg =
    r.result === "IN"
      ? { bg: "bg-ok-bg", ring: "bg-teal", icon: "check" as const, title: `Welcome, ${r.name?.split(" ")[0] || ""}`, hi: "प्रवेश की अनुमति है" }
      : r.result === "OUT"
        ? { bg: "bg-[#e6f4f9]", ring: "bg-blue", icon: "logout" as const, title: `Goodbye, ${r.name?.split(" ")[0] || ""}`, hi: "धन्यवाद, फिर मिलेंगे" }
        : { bg: "bg-bad-bg", ring: "bg-bad", icon: "x" as const, title: "Entry not allowed", hi: "प्रवेश की अनुमति नहीं है" };
  return (
    <div className={`card grid h-full place-items-center p-8 text-center ${cfg.bg} fade-up`}>
      <div>
        <div className={`pop mx-auto mb-5 grid h-24 w-24 place-items-center rounded-full ${cfg.ring} text-white`}>
          <Icon name={cfg.icon} size={50} strokeWidth={2.4} />
        </div>
        <div className="font-[family-name:var(--font-display)] text-[30px] font-bold">{cfg.title}</div>
        <div className="hindi text-xl font-bold text-slate">{cfg.hi}</div>
        {r.where && <div className="mt-3 inline-flex rounded-full bg-white px-4 py-1.5 font-[family-name:var(--font-display)] text-[15px] font-semibold text-ink shadow-[var(--shadow-soft)]">{r.where}</div>}
        <p className="mx-auto mt-3 max-w-sm text-[17px] text-ink">{r.message}</p>
        {r.result === "DENIED" && !data && (
          <Link href="/" className="btn btn-primary mt-5">
            Register as a new visitor
          </Link>
        )}
        {staff && (
          <button className="btn btn-navy mt-6" onClick={onNext}>
            Next visitor <Icon name="right" size={18} />
          </button>
        )}
      </div>
    </div>
  );
}
