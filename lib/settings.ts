import "server-only";
import { db } from "./db";
import type { TimeWindow } from "./time";

export type Settings = {
  /** ICU visiting hours (hospital time). */
  icuWindows: TimeWindow[];
  /** Enforce ICU visiting hours at the gate (staff can still override). */
  enforceIcuHours: boolean;
  /** ICU attendant passes activate immediately while under the patient's attendant limit. */
  icuAutoApprove: boolean;
  /** Medical representatives may enter only within these windows. */
  mrWindows: TimeWindow[];
  /** Vendors may enter only within these windows. */
  vendorWindows: TimeWindow[];
  /** Vendor / MR registrations need a one-time approval by Admin or Security. */
  vendorRequiresApproval: boolean;
  vendorPassDays: number;
  mrPassDays: number;
  /** Meeting passes are valid from (scheduled − before) to (scheduled + after). */
  meetingBeforeMins: number;
  meetingAfterMins: number;
  /** Euclidean distance on 128-d embeddings. Lower = stricter. 0.40–0.50 is typical. */
  faceMatchThreshold: number;
  /** Require a blink before a face is accepted (basic anti-photo check). */
  requireLiveness: boolean;
  /** Face data is erased this many days after a visitor's last pass ends. */
  biometricRetentionDays: number;
  /** Open visits older than this are auto-closed by the nightly job. */
  autoCheckoutHours: number;
};

export const DEFAULT_SETTINGS: Settings = {
  icuWindows: [
    { start: "11:00", end: "12:00" },
    { start: "17:00", end: "19:00" },
  ],
  enforceIcuHours: true,
  icuAutoApprove: true,
  mrWindows: [{ start: "14:00", end: "17:00", days: [1, 2, 3, 4, 5, 6] }],
  vendorWindows: [{ start: "09:00", end: "18:00", days: [1, 2, 3, 4, 5, 6] }],
  vendorRequiresApproval: true,
  vendorPassDays: 90,
  mrPassDays: 30,
  meetingBeforeMins: 60,
  meetingAfterMins: 180,
  faceMatchThreshold: 0.45,
  requireLiveness: true,
  biometricRetentionDays: 30,
  autoCheckoutHours: 14,
};

const KEY = "app";

export async function getSettings(): Promise<Settings> {
  const row = await db.setting.findUnique({ where: { key: KEY } });
  return { ...DEFAULT_SETTINGS, ...((row?.value as Partial<Settings>) || {}) };
}

export async function saveSettings(patch: Partial<Settings>) {
  const current = await getSettings();
  const value = { ...current, ...patch };
  await db.setting.upsert({ where: { key: KEY }, create: { key: KEY, value }, update: { value } });
  return value;
}

/** Parse "11:00-12:00, 17:00-19:00 @1-6" style text into windows. */
export function parseWindows(text: string): TimeWindow[] {
  return text
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((chunk) => {
      const [range, daysPart] = chunk.split("@").map((s) => s.trim());
      const m = range.match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/);
      if (!m) throw new Error(`Couldn't read time range "${chunk}". Use HH:MM-HH:MM.`);
      const w: TimeWindow = {
        start: `${m[1].padStart(2, "0")}:${m[2]}`,
        end: `${m[3].padStart(2, "0")}:${m[4]}`,
      };
      if (daysPart) {
        const days = new Set<number>();
        for (const tok of daysPart.split(/\s+|;/).filter(Boolean)) {
          const r = tok.match(/^(\d)-(\d)$/);
          if (r) for (let d = +r[1]; d <= +r[2]; d++) days.add(d);
          else if (/^\d$/.test(tok)) days.add(+tok);
        }
        w.days = [...days].filter((d) => d >= 0 && d <= 6).sort();
      }
      return w;
    });
}

export function windowsToText(ws: TimeWindow[]) {
  return ws
    .map((w) => {
      let s = `${w.start}-${w.end}`;
      if (w.days && w.days.length && w.days.length < 7) {
        const d = [...w.days].sort();
        const contiguous = d.every((v, i) => i === 0 || v === d[i - 1] + 1);
        s += " @" + (contiguous && d.length > 1 ? `${d[0]}-${d[d.length - 1]}` : d.join(" "));
      }
      return s;
    })
    .join(", ");
}
