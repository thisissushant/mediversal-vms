// Time helpers. The hospital runs on one timezone (default Asia/Kolkata) while
// Vercel functions run in UTC, so every "wall clock" rule goes through here.

export type TimeWindow = { start: string; end: string; days?: number[] }; // "HH:MM", days 0=Sun..6=Sat

const TZ = () => (typeof process !== "undefined" && process.env.APP_TIMEZONE) || "Asia/Kolkata";

function parts(date: Date, tz = TZ()) {
  const f = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  });
  const o: Record<string, string> = {};
  for (const p of f.formatToParts(date)) o[p.type] = p.value;
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(o.weekday);
  return {
    y: +o.year, m: +o.month, d: +o.day, h: +o.hour, min: +o.minute, s: +o.second, weekday: wd,
  };
}

/** Minutes since local midnight + weekday, in the hospital timezone. */
export function localClock(date = new Date(), tz = TZ()) {
  const p = parts(date, tz);
  return { minutes: p.h * 60 + p.min, weekday: p.weekday };
}

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
};

export function inWindows(windows: TimeWindow[], date = new Date(), tz = TZ()) {
  if (!windows?.length) return true;
  const { minutes, weekday } = localClock(date, tz);
  return windows.some((w) => {
    if (w.days && w.days.length && !w.days.includes(weekday)) return false;
    const s = toMin(w.start), e = toMin(w.end);
    return s <= e ? minutes >= s && minutes < e : minutes >= s || minutes < e; // overnight windows
  });
}

export function describeWindows(windows: TimeWindow[]) {
  if (!windows?.length) return "Any time";
  const dn = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return windows
    .map((w) => {
      let days = "";
      if (w.days && w.days.length && w.days.length < 7) {
        const d = [...w.days].sort((a, b) => a - b);
        const contiguous = d.length > 2 && d.every((v, i) => i === 0 || v === d[i - 1] + 1);
        days = ` (${contiguous ? `${dn[d[0]]}–${dn[d[d.length - 1]]}` : d.map((x) => dn[x]).join(", ")})`;
      }
      return `${fmt12(w.start)}–${fmt12(w.end)}${days}`;
    })
    .join(" · ");
}

function fmt12(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  const ap = h >= 12 ? "PM" : "AM";
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}${m ? ":" + String(m).padStart(2, "0") : ""} ${ap}`;
}

/** Interpret "YYYY-MM-DDTHH:MM" (from <input type=datetime-local>) as hospital-local time. */
export function zonedToUtc(local: string, tz = TZ()): Date {
  const [d, t = "00:00"] = local.split("T");
  const [y, mo, da] = d.split("-").map(Number);
  const [h, mi] = t.split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, da, h, mi);
  // offset = local(guess) - guess; iterate twice for DST edges
  let ts = guess;
  for (let i = 0; i < 2; i++) {
    const p = parts(new Date(ts), tz);
    const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min);
    ts = guess - (asUtc - ts);
  }
  return new Date(ts);
}

/** Format a Date as "YYYY-MM-DDTHH:MM" in hospital time, for datetime-local inputs. */
export function utcToLocalInput(date: Date, tz = TZ()) {
  const p = parts(date, tz);
  const z = (n: number) => String(n).padStart(2, "0");
  return `${p.y}-${z(p.m)}-${z(p.d)}T${z(p.h)}:${z(p.min)}`;
}

/** Start of "today" in hospital time, as a UTC Date. */
export function startOfLocalDay(date = new Date(), tz = TZ()) {
  const p = parts(date, tz);
  const z = (n: number) => String(n).padStart(2, "0");
  return zonedToUtc(`${p.y}-${z(p.m)}-${z(p.d)}T00:00`, tz);
}

export function fmtDateTime(date: Date | string | null | undefined, tz = TZ()) {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: tz, day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true,
  }).format(new Date(date));
}

export function fmtDate(date: Date | string | null | undefined, tz = TZ()) {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en-IN", { timeZone: tz, day: "numeric", month: "short", year: "numeric" }).format(
    new Date(date),
  );
}

export function fmtTime(date: Date | string | null | undefined, tz = TZ()) {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en-IN", { timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true }).format(
    new Date(date),
  );
}

export function fmtDuration(from: Date, to: Date = new Date()) {
  const mins = Math.max(0, Math.round((to.getTime() - from.getTime()) / 60000));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  return `${h} h ${mins % 60} min`;
}
