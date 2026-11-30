"use client";
import { useEffect, useState } from "react";

export function Clock({ tz = "Asia/Kolkata", tone = "dark" }: { tz?: string; tone?: "dark" | "light" }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);
  if (!now) return <span className="inline-block h-5 w-24" />;
  const time = new Intl.DateTimeFormat("en-IN", { timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true }).format(now);
  const date = new Intl.DateTimeFormat("en-IN", { timeZone: tz, weekday: "short", day: "numeric", month: "short" }).format(now);
  return (
    <span className={`font-[family-name:var(--font-display)] text-[14px] ${tone === "dark" ? "text-ink" : "text-white"}`}>
      <b className="font-semibold">{time}</b> <span className={tone === "dark" ? "text-slate" : "text-white/70"}>· {date}</span>
    </span>
  );
}
