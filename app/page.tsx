/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { KioskShell } from "@/components/KioskShell";
import { Icon, type IconName } from "@/components/Icon";
import { VDevice } from "@/components/Brand";
import { getSettings } from "@/lib/settings";
import { describeWindows } from "@/lib/time";

export const dynamic = "force-dynamic";

export default async function Home() {
  const s = await getSettings();
  const listings: { href: string; photo: string; badge: string; title: string; hi: string; lines: string[]; strong: string }[] = [
    {
      href: "/register/icu",
      photo: "/photos/icu-ward.jpg",
      badge: "Register once per stay",
      title: "ICU visitor",
      hi: "आईसीयू आगंतुक",
      lines: ["Family & attendants of ICU patients", "Find the patient by UHID or bed"],
      strong: `Visiting ${describeWindows(s.icuWindows)}`,
    },
    {
      href: "/register/vendor",
      photo: "/photos/vendor-heart-model.jpg",
      badge: "One-time verification",
      title: "Vendor or medical rep",
      hi: "विक्रेता / मेडिकल प्रतिनिधि",
      lines: ["Suppliers, service engineers, MRs", `Pass valid ${s.mrPassDays}–${s.vendorPassDays} days after approval`],
      strong: `MRs ${describeWindows(s.mrWindows)}`,
    },
    {
      href: "/register/meeting",
      photo: "/photos/meeting-consult.jpg",
      badge: "Approved by the director",
      title: "Meet management",
      hi: "प्रबंधन से मुलाक़ात",
      lines: ["Directors & senior management", "Your QR arrives once they approve"],
      strong: "Request a time",
    },
  ];

  return (
    <KioskShell back={null} wide>
      <section className="fade-up">
        <h1 className="text-[32px] font-bold leading-[1.1] sm:text-[44px]">Welcome to Mediversal</h1>
        <p className="mt-2 text-[18px] text-slate">
          Visited before? Just look at the camera. <span className="hindi">स्वागत है</span>
        </p>
      </section>

      {/* Hero: returning visitor (Teal → Ocean gradient, brand-approved for hero fills) */}
      <Link
        href="/gate"
        className="group relative mt-8 flex flex-col overflow-hidden rounded-[22px] bg-gradient-to-br from-[#1DB59D] via-[#0089B3] to-[#005DA0] p-7 text-white shadow-[var(--shadow-float)] transition-shadow hover:shadow-[var(--shadow-lift)] sm:flex-row sm:items-center sm:p-10 fade-up"
      >
        <VDevice className="pointer-events-none absolute -right-8 -top-10 h-72 w-72" opacity={0.16} />
        <div className="relative flex-1">
          <span className="pill pill-float mb-4 !text-[12.5px]">
            <Icon name="face" size={14} /> Returning visitor
          </span>
          <div className="max-w-2xl font-[family-name:var(--font-display)] text-[28px] font-bold leading-tight text-white sm:text-[36px]">
            Check in with your face or QR pass
          </div>
          <div className="hindi mt-1 text-[17px] text-white/85">पुनः आगमन — चेहरा या QR पास से प्रवेश करें</div>
        </div>
        <span className="relative mt-6 inline-flex w-fit items-center gap-2 rounded-xl bg-white px-6 py-3.5 font-[family-name:var(--font-display)] text-[16px] font-semibold text-ink transition-transform group-hover:scale-[1.02] sm:mt-0">
          Check in <Icon name="right" size={18} />
        </span>
      </Link>

      <section className="mt-14">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-[24px] font-bold">First visit? Register here</h2>
            <p className="text-slate">
              Takes about a minute · <span className="hindi">पहली बार? यहाँ पंजीकरण करें</span>
            </p>
          </div>
          <Link href="/status" className="link text-[15px]">
            Already registered? Find my pass
          </Link>
        </div>

        <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {listings.map((l, i) => (
            <Link key={l.href} href={l.href} className="group block fade-up" style={{ animationDelay: `${60 + i * 50}ms` }}>
              <div className="photo aspect-[20/17]">
                <img src={l.photo} alt="" />
                <span className="pill pill-float absolute left-3 top-3">{l.badge}</span>
                <span className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-white/90 text-ink shadow-[var(--shadow-soft)] transition-transform group-hover:translate-x-0.5">
                  <Icon name="right" size={17} strokeWidth={2.4} />
                </span>
              </div>
              <div className="mt-3 flex items-baseline justify-between gap-2">
                <div className="font-[family-name:var(--font-display)] text-[17px] font-semibold">{l.title}</div>
                <div className="hindi shrink-0 text-[14px] text-slate">{l.hi}</div>
              </div>
              {l.lines.map((t) => (
                <div key={t} className="text-[15px] text-slate">{t}</div>
              ))}
              <div className="mt-1 text-[15px]">
                <b className="font-[family-name:var(--font-display)] font-semibold">{l.strong}</b>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="mt-16 border-t border-line pt-10">
        <h2 className="mb-6 text-[22px] font-bold">Things to know</h2>
        <div className="grid gap-8 sm:grid-cols-3">
          {(
            [
              ["clock", "Visiting hours", [`ICU: ${describeWindows(s.icuWindows)}`, `Medical reps: ${describeWindows(s.mrWindows)}`]],
              ["users", "At the bedside", ["Visitors at an ICU bed are limited — usually one at a time.", "If someone is already inside, please wait in the lounge."]],
              ["shield", "Your face data", [`Used only for entry, never shared, and deleted ${s.biometricRetentionDays} days after your pass ends.`, "Ask the security desk to delete it any time."]],
            ] as [IconName, string, string[]][]
          ).map(([ic, t, lines]) => (
            <div key={t}>
              <Icon name={ic} size={26} className="mb-3 text-ink" />
              <div className="font-[family-name:var(--font-display)] font-semibold">{t}</div>
              {lines.map((x) => (
                <p key={x} className="mt-1 text-[15px] text-slate">{x}</p>
              ))}
            </div>
          ))}
        </div>
      </section>
    </KioskShell>
  );
}
