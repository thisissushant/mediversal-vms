import Link from "next/link";
import { Logo } from "./Brand";
import { Icon } from "./Icon";
import { Clock } from "./Clock";

/**
 * Visitor-facing frame. `variant="flow"` is the focused, distraction-free header
 * used inside step-by-step registration (logo + Exit), like a host-onboarding flow.
 */
export function KioskShell({
  children,
  title,
  titleHi,
  kicker,
  back = "/",
  wide = false,
  variant = "default",
  bare = false,
}: {
  children: React.ReactNode;
  title?: string;
  titleHi?: string;
  kicker?: string;
  back?: string | null;
  wide?: boolean;
  variant?: "default" | "flow";
  bare?: boolean;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-white">
      <header className="no-print sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur">
        <div className={`mx-auto flex w-full items-center justify-between gap-4 px-5 py-4 sm:px-10 ${variant === "flow" ? "max-w-[1440px]" : "max-w-[1440px]"}`}>
          <Link href="/" aria-label="Mediversal visitor home" className="shrink-0">
            <Logo width={150} />
          </Link>

          {variant === "default" ? (
            <>
              <nav aria-label="Visitor options" className="hidden items-center rounded-full border border-line bg-white py-1.5 pl-2 pr-1.5 shadow-[var(--shadow-soft)] transition-shadow hover:shadow-[var(--shadow-float)] lg:flex">
                <Link href="/register/icu" className="rounded-full px-4 py-1.5 font-[family-name:var(--font-display)] text-[14px] font-semibold hover:bg-paper">
                  ICU visitor
                </Link>
                <span className="h-6 w-px bg-line" />
                <Link href="/register/vendor" className="rounded-full px-4 py-1.5 font-[family-name:var(--font-display)] text-[14px] font-semibold hover:bg-paper">
                  Vendor or rep
                </Link>
                <span className="h-6 w-px bg-line" />
                <Link href="/register/meeting" className="rounded-full px-4 py-1.5 font-[family-name:var(--font-display)] text-[14px] font-semibold text-slate hover:bg-paper">
                  Meet management
                </Link>
                <Link href="/gate" aria-label="Check in" className="ml-1 grid h-9 w-9 place-items-center rounded-full bg-gradient-to-r from-[#0094bf] to-[#005da0] text-white">
                  <Icon name="face" size={18} strokeWidth={2.4} />
                </Link>
              </nav>
              <div className="flex items-center gap-2">
                <span className="hidden xl:inline">
                  <Clock />
                </span>
                <Link href="/status" className="hidden rounded-full px-4 py-2.5 font-[family-name:var(--font-display)] text-[14px] font-semibold hover:bg-paper sm:inline-flex">
                  Find my pass
                </Link>
                <Link
                  href="/staff/login"
                  aria-label="Staff sign in"
                  className="flex items-center gap-2.5 rounded-full border border-line py-1.5 pl-3.5 pr-1.5 transition-shadow hover:shadow-[var(--shadow-soft)]"
                >
                  <Icon name="list" size={16} strokeWidth={2.4} />
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-slate text-white">
                    <Icon name="user" size={17} strokeWidth={2.2} />
                  </span>
                </Link>
              </div>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <span className="hidden text-[14px] text-slate sm:inline">
                Questions? <span className="hindi">सहायता:</span> ask the security desk
              </span>
              <Link href="/" className="btn btn-soft btn-sm btn-pill">
                Exit
              </Link>
            </div>
          )}
        </div>
      </header>

      <main className={`mx-auto w-full flex-1 px-5 sm:px-10 ${bare ? "" : "py-8 sm:py-12"} ${wide ? "max-w-[1280px]" : "max-w-[760px]"}`}>
        {(title || (back && variant === "default")) && (
          <div className="mb-8 fade-up">
            {back && variant === "default" && (
              <Link href={back} className="mb-6 -ml-2 inline-grid h-9 w-9 place-items-center rounded-full hover:bg-paper no-print" aria-label="Back">
                <Icon name="left" size={20} />
              </Link>
            )}
            {kicker && <div className="kicker mb-2">{kicker}</div>}
            {title && <h1 className="text-[30px] font-bold sm:text-[36px]">{title}</h1>}
            {titleHi && <div className="hindi mt-1 text-[17px] text-slate">{titleHi}</div>}
          </div>
        )}
        {children}
      </main>

      {variant === "default" && (
        <footer className="no-print mt-12 border-t border-line bg-paper">
          <div className="mx-auto grid max-w-[1280px] gap-8 px-5 py-10 text-[14px] sm:grid-cols-3 sm:px-10">
            <div className="grid content-start gap-2.5">
              <div className="font-[family-name:var(--font-display)] font-semibold">Visitors</div>
              <Link href="/register/icu" className="hover:underline">ICU visitor registration</Link>
              <Link href="/register/vendor" className="hover:underline">Vendors & medical representatives</Link>
              <Link href="/register/meeting" className="hover:underline">Request a meeting with management</Link>
            </div>
            <div className="grid content-start gap-2.5">
              <div className="font-[family-name:var(--font-display)] font-semibold">Already registered</div>
              <Link href="/gate" className="hover:underline">Check in or out</Link>
              <Link href="/status" className="hover:underline">Find my pass</Link>
            </div>
            <div className="grid content-start gap-2.5">
              <div className="font-[family-name:var(--font-display)] font-semibold">Help</div>
              <span className="text-slate">Please ask at the security desk.</span>
              <span className="hindi text-slate">सहायता के लिए सुरक्षा डेस्क पर संपर्क करें।</span>
              <Link href="/staff/login" className="hover:underline">Staff sign in</Link>
            </div>
          </div>
          <div className="border-t border-line">
            <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-2 px-5 py-5 text-[13px] text-slate sm:px-10">
              <span>© Mediversal Healthcare · Trust · Transparency · Care</span>
              <span>Visitor Management · आगंतुक प्रबंधन</span>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
