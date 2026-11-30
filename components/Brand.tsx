/* eslint-disable @next/next/no-img-element */

/** Master lockup. Fixed artwork — never recoloured or stretched. Screen minimum: 120 px wide. */
export function Logo({ variant = "color", width = 168, className = "" }: { variant?: "color" | "white" | "navy"; width?: number; className?: string }) {
  return (
    <img
      src={`/brand/logo-${variant}.png`}
      alt="Mediversal — Trust · Transparency · Care"
      width={Math.max(width, 120)}
      height={Math.round((Math.max(width, 120) * 549) / 2616)}
      className={className}
      style={{ height: "auto" }}
    />
  );
}

/** Mark only — avatars, small surfaces. Minimum 24 px. */
export function Mark({ variant = "color", size = 32, className = "" }: { variant?: "color" | "white" | "navy"; size?: number; className?: string }) {
  return (
    <img
      src={`/brand/mark-${variant}.png`}
      alt=""
      width={Math.max(size, 24)}
      height={Math.round((Math.max(size, 24) * 760) / 719)}
      className={className}
      style={{ height: "auto" }}
    />
  );
}

/** The open-arms "V" line-mark device — accent corners & watermarks. Decorative only. */
export function VDevice({ className = "", opacity = 1 }: { className?: string; opacity?: number }) {
  return (
    <svg viewBox="0 0 260 300" className={className} style={{ opacity }} aria-hidden="true">
      <circle cx="130" cy="46" r="30" fill="#68C8E0" />
      <path d="M30 110 L130 290 L230 110" fill="none" stroke="#1DB59D" strokeWidth="30" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M90 110 L130 196 L170 110" fill="none" stroke="#68C8E0" strokeWidth="20" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
