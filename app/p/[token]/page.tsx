/* eslint-disable @next/next/no-img-element */
import QRCode from "qrcode";
import Link from "next/link";
import { KioskShell } from "@/components/KioskShell";
import { Icon } from "@/components/Icon";
import { AutoRefresh, PrintButton, RegMessage } from "@/components/PassExtras";
import { db } from "@/lib/db";
import { maskName, parsePassToken, PASS_LABEL } from "@/lib/pass";
import { fmtDate, fmtDateTime, describeWindows } from "@/lib/time";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Visitor pass" };

const STATUS: Record<string, { cls: string; label: string }> = {
  ACTIVE: { cls: "pill-ok", label: "Active" },
  PENDING: { cls: "pill-warn", label: "Awaiting approval" },
  REJECTED: { cls: "pill-bad", label: "Not approved" },
  REVOKED: { cls: "pill-bad", label: "Cancelled" },
  EXPIRED: { cls: "", label: "Expired" },
};

export default async function PassPage({ params }: { params: Promise<{ token: string }> }) {
  const { token: raw } = await params;
  const token = decodeURIComponent(raw);
  const t = parsePassToken(token);
  const pass = t
    ? await db.pass.findUnique({ where: { id: t.passId }, include: { visitor: true, patient: true, host: true } })
    : null;

  if (!pass || !t) {
    return (
      <KioskShell title="Pass not found" titleHi="पास नहीं मिला">
        <div className="card p-6 text-slate">This link isn&apos;t a valid Mediversal pass. Please check the link, or ask at reception.</div>
      </KioskShell>
    );
  }
  if (pass.tokenVersion !== t.version) {
    return (
      <KioskShell title="This pass was replaced" titleHi="यह पास बदल दिया गया है">
        <div className="card p-6 text-slate">
          A newer pass was issued for this visit, so this QR code no longer works. Use the latest link sent to your mobile, or look up your pass with reference{" "}
          <b className="font-mono text-ink">{pass.ref}</b> on the <Link className="text-blue underline" href="/status">status page</Link>.
        </div>
      </KioskShell>
    );
  }

  const s = await getSettings();
  const active = pass.status === "ACTIVE";
  const qrSvg = active
    ? await QRCode.toString(token, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0B3474", light: "#FFFFFF" } })
    : null;
  const qrPng = active ? await QRCode.toDataURL(token, { margin: 2, width: 720, errorCorrectionLevel: "M", color: { dark: "#0B3474", light: "#FFFFFF" } }) : null;
  const st = STATUS[pass.status];

  const rows: [string, string][] = [];
  if (pass.type === "ICU" && pass.patient) {
    rows.push(["Patient", maskName(pass.patient.name)], ["Ward", `${pass.patient.unit} · Bed ${pass.patient.bed}`]);
    if (pass.relation) rows.push(["Relation", pass.relation]);
    rows.push(["Visiting hours", describeWindows(s.icuWindows)]);
  }
  if (pass.type === "VENDOR" || pass.type === "MEDICAL_REP") {
    if (pass.visitor.company) rows.push(["Company", pass.visitor.company]);
    if (pass.purpose) rows.push(["Purpose", pass.purpose]);
    if (pass.hostDepartment || pass.hostName) rows.push(["To meet", [pass.hostName, pass.hostDepartment].filter(Boolean).join(" · ")]);
    if (pass.type === "MEDICAL_REP") rows.push(["Entry hours", describeWindows(s.mrWindows)]);
  }
  if (pass.type === "MEETING") {
    rows.push(["Meeting with", `${pass.host?.name}${pass.host?.designation ? ` · ${pass.host.designation}` : ""}`]);
    if (pass.scheduledAt) rows.push(["Scheduled", fmtDateTime(pass.scheduledAt)]);
    else if (pass.preferredAt) rows.push(["Requested for", fmtDateTime(pass.preferredAt)]);
    if (pass.purpose) rows.push(["Purpose", pass.purpose]);
  }
  if (active && pass.validUntil) rows.push(["Valid until", fmtDateTime(pass.validUntil)]);
  if (active && !pass.validUntil && pass.type === "ICU") rows.push(["Valid until", "Patient's discharge"]);

  const pendingText =
    pass.type === "MEETING"
      ? `Your request is with ${pass.host?.name}'s office. This page updates automatically — keep it open or come back with the link sent to your mobile.`
      : pass.type === "ICU"
        ? "The ICU nurse station will verify and activate your pass. This page updates automatically."
        : "The security desk will verify your details once. After approval, your QR code appears here.";

  const heading = active
    ? ["Your entry pass is ready", "आपका प्रवेश पास तैयार है"]
    : pass.status === "PENDING"
      ? [pass.type === "MEETING" ? "Request sent" : "Almost there", "अनुरोध भेजा गया"]
      : ["This pass can't be used", "यह पास मान्य नहीं है"];

  return (
    <KioskShell back={null} wide>
      {pass.status === "PENDING" && <AutoRefresh seconds={20} />}
      <RegMessage />
      <div className="grid gap-10 lg:grid-cols-[1fr_400px] lg:gap-16">
        <div className="min-w-0">
          <div className="eyebrow mb-2">{PASS_LABEL[pass.type]} pass · <span className="mono-ref">{pass.ref}</span></div>
          <h1 className="text-[32px] font-bold leading-tight sm:text-[40px]">{heading[0]}</h1>
          <div className="hindi mt-1 text-[17px] text-slate">{heading[1]}</div>

          <div className="mt-8 flex items-center gap-4 border-b border-line pb-8">
            {pass.visitor.photo ? (
              <img src={pass.visitor.photo} alt="" className="h-16 w-16 rounded-full object-cover" />
            ) : (
              <div className="grid h-16 w-16 place-items-center rounded-full bg-paper text-slate">
                <Icon name="user" size={28} />
              </div>
            )}
            <div>
              <div className="font-[family-name:var(--font-display)] text-[19px] font-semibold">{pass.visitor.name}</div>
              <div className="text-slate">{pass.visitor.company || PASS_LABEL[pass.type]}</div>
            </div>
          </div>

          <dl className="divide-y divide-line">
            {rows.map(([k, v]) => (
              <div key={k} className="py-5">
                <dt className="font-[family-name:var(--font-display)] font-semibold">{k}</dt>
                <dd className="text-slate">{v}</dd>
              </div>
            ))}
          </dl>

          {active && (
            <div className="mt-2 border-t border-line pt-8">
              <h2 className="mb-5 text-[20px] font-semibold">Next time</h2>
              <div className="grid gap-6 sm:grid-cols-2">
                <div className="flex gap-4">
                  <Icon name="face" size={26} className="shrink-0" />
                  <div>
                    <div className="font-[family-name:var(--font-display)] font-semibold">Just look at the camera</div>
                    <div className="text-[15px] text-slate">The check-in kiosk recognises you — no forms.</div>
                  </div>
                </div>
                <div className="flex gap-4">
                  <Icon name="qr" size={26} className="shrink-0" />
                  <div>
                    <div className="font-[family-name:var(--font-display)] font-semibold">Keep this QR as a backup</div>
                    <div className="text-[15px] text-slate">Save it to your phone or print it.</div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <aside className="lg:pt-2">
          <div className="card-float p-6 lg:sticky lg:top-28">
            <div className="flex items-center justify-between">
              <span className="mono-ref">{pass.ref}</span>
              <span className={`pill ${st.cls}`}>{st.label}</span>
            </div>
            {active && qrSvg ? (
              <>
                <div className="mx-auto mt-5 w-full max-w-[300px] rounded-2xl border border-line p-4 [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: qrSvg }} />
                <div className="mt-3 text-center text-[14px] text-slate">Show this at the gate · <span className="hindi">गेट पर दिखाएँ</span></div>
                <div className="mt-6 grid gap-3 no-print">
                  <a className="btn btn-primary btn-lg w-full" href={qrPng!} download={`${pass.ref}.png`}>
                    <Icon name="download" size={18} /> Save QR to phone
                  </a>
                  <PrintButton />
                </div>
              </>
            ) : (
              <div className="mt-6">
                <div className={`mx-auto grid h-16 w-16 place-items-center rounded-full ${pass.status === "PENDING" ? "bg-warn-bg text-warn" : "bg-bad-bg text-bad"}`}>
                  <Icon name={pass.status === "PENDING" ? "clock" : "x"} size={30} />
                </div>
                <div className="mt-4 text-center font-[family-name:var(--font-display)] text-[19px] font-semibold">
                  {pass.status === "PENDING" ? "Awaiting approval" : st.label}
                </div>
                <p className="mt-2 text-center text-[15px] text-slate">
                  {pass.status === "PENDING" && pendingText}
                  {pass.status === "REJECTED" && <>This request wasn&apos;t approved.{pass.decisionNote ? ` Note: ${pass.decisionNote}` : ""}</>}
                  {pass.status === "REVOKED" && <>This pass has been cancelled. Please contact the security desk.</>}
                  {pass.status === "EXPIRED" && <>This pass expired{pass.validUntil ? ` on ${fmtDate(pass.validUntil)}` : ""}. Please register again if you need to visit.</>}
                </p>
              </div>
            )}
            <div className="divider my-6" />
            <Link href="/" className="btn btn-soft w-full no-print">
              Done
            </Link>
          </div>
        </aside>
      </div>
    </KioskShell>
  );
}
