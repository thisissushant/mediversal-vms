"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "./Icon";

export function RegMessage() {
  const [msg, setMsg] = useState("");
  useEffect(() => {
    const m = sessionStorage.getItem("mv_reg_message");
    if (m) {
      setMsg(m);
      sessionStorage.removeItem("mv_reg_message");
    }
  }, []);
  if (!msg) return null;
  return (
    <div className="notice notice-ok mb-8 flex items-start gap-2 fade-up no-print" role="status">
      <Icon name="check" size={20} className="mt-0.5 shrink-0" /> {msg}
    </div>
  );
}

export function AutoRefresh({ seconds = 20 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}

export function PrintButton() {
  return (
    <button className="btn btn-ghost w-full" onClick={() => window.print()}>
      <Icon name="printer" size={18} /> Print
    </button>
  );
}

export function CopyButton({ text, label = "Copy link" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-soft btn-sm"
      onClick={async () => {
        const full = text.startsWith("/") ? window.location.origin + text : text;
        await navigator.clipboard?.writeText(full).catch(() => {});
        setDone(true);
        setTimeout(() => setDone(false), 1800);
      }}
    >
      <Icon name={done ? "check" : "link"} size={16} /> {done ? "Copied" : label}
    </button>
  );
}
