"use client";
/* eslint-disable @next/next/no-img-element */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { FaceCapture, type FaceResult } from "../face/FaceCapture";
import { Icon } from "../Icon";

export type Kind = "ICU" | "VENDOR" | "MEDICAL_REP" | "MEETING";
type Exec = { id: string; name: string; designation: string | null; department: string | null };
type Patient = { id: string; maskedName: string; unit: string; bed: string };

const ID_TYPES = ["Aadhaar", "Driving Licence", "Voter ID", "PAN", "Passport", "Company ID"];
const RELATIONS = ["Spouse", "Son", "Daughter", "Father", "Mother", "Brother", "Sister", "Relative", "Friend", "Other"];

export function RegisterWizard({
  initialKind,
  executives = [],
  icuUnits = [],
  requireLiveness,
  retentionDays,
  label,
  note,
}: {
  label: string;
  note?: React.ReactNode;
  initialKind: Kind;
  executives?: Exec[];
  icuUnits?: string[];
  requireLiveness: boolean;
  retentionDays: number;
}) {
  const router = useRouter();
  const [kind, setKind] = useState<Kind>(initialKind);
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // context
  const [lookup, setLookup] = useState({ uhid: "", unit: icuUnits[0] || "", bed: "", by: "uhid" as "uhid" | "bed" });
  const [patient, setPatient] = useState<Patient | null>(null);
  const [ctx, setCtx] = useState({ company: "", purpose: "", hostDepartment: "", hostName: "", hostId: "", preferredAt: "", relation: "" });
  // person
  const [person, setPerson] = useState({ name: "", phone: "", idType: kind === "MEETING" ? "" : "Aadhaar", idNumber: "" });
  // face
  const [consent, setConsent] = useState(false);
  const [face, setFace] = useState<FaceResult | null>(null);
  const [camKey, setCamKey] = useState(0);

  const STEPS = 3;
  const idRequired = kind !== "MEETING";

  async function findPatient() {
    setError("");
    setBusy(true);
    setPatient(null);
    const q = lookup.by === "uhid" ? `uhid=${encodeURIComponent(lookup.uhid)}` : `unit=${encodeURIComponent(lookup.unit)}&bed=${encodeURIComponent(lookup.bed)}`;
    const res = await fetch(`/api/patients/lookup?${q}`).catch(() => null);
    const data = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) return setError(data?.error || "Couldn't search right now. Please try again.");
    if (!data.patients.length) return setError("No admitted ICU patient matches. Please check the UHID or bed number with the nurse station.");
    setPatient(data.patients[0]);
  }

  function next() {
    setError("");
    if (step === 0) {
      if (kind === "ICU" && !patient) return setError("Find and confirm the patient first.");
      if (kind === "ICU" && !ctx.relation) return setError("Select your relation to the patient.");
      if ((kind === "VENDOR" || kind === "MEDICAL_REP") && ctx.company.trim().length < 2) return setError("Enter your company name.");
      if (kind !== "ICU" && ctx.purpose.trim().length < 3) return setError("Tell us the purpose of your visit.");
      if (kind === "MEETING" && !ctx.hostId) return setError("Choose whom you'd like to meet.");
    }
    if (step === 1) {
      if (person.name.trim().length < 2) return setError("Enter your full name.");
      if (!/^[6-9]\d{9}$/.test(person.phone.replace(/\D/g, "").slice(-10))) return setError("Enter a valid 10-digit mobile number.");
      if (idRequired && person.idNumber.replace(/\s/g, "").length < 4) return setError("Enter your ID number (we keep only the last 4 characters).");
    }
    setStep((s) => s + 1);
  }

  async function submit() {
    if (!face) return;
    setBusy(true);
    setError("");
    const body = {
      kind,
      name: person.name,
      phone: person.phone,
      idType: person.idNumber ? person.idType : undefined,
      idNumber: person.idNumber || undefined,
      consent,
      face,
      ...(kind === "ICU" ? { patientId: patient?.id, relation: ctx.relation } : {}),
      ...(kind === "VENDOR" || kind === "MEDICAL_REP"
        ? { company: ctx.company, purpose: ctx.purpose, hostDepartment: ctx.hostDepartment, hostName: ctx.hostName }
        : {}),
      ...(kind === "MEETING" ? { company: ctx.company, hostId: ctx.hostId, purpose: ctx.purpose, preferredAt: ctx.preferredAt } : {}),
    };
    const res = await fetch("/api/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!res?.ok) {
      setBusy(false);
      setError(data?.error || "Couldn't register right now. Please try again or ask at reception.");
      return;
    }
    sessionStorage.setItem("mv_reg_message", data.message || "");
    router.push(`/p/${data.token}?new=1`);
  }

  const headline =
    step === 0
      ? kind === "ICU"
        ? ["Who are you visiting?", "आप किससे मिलने आए हैं?"]
        : kind === "MEETING"
          ? ["Whom would you like to meet?", "आप किससे मिलना चाहते हैं?"]
          : ["What brings you here?", "आपके आने का कारण?"]
      : step === 1
        ? ["Tell us about you", "अपने बारे में बताएँ"]
        : !consent
          ? ["Your face is your entry pass", "आपका चेहरा ही आपका प्रवेश पास है"]
          : face
            ? [`Looks good, ${person.name.split(" ")[0]}`, "फ़ोटो सही है"]
            : ["Look at the camera", "कैमरे की ओर देखें"];

  return (
    <div className="pb-36">
      <div className="fade-up" key={`h${step}${consent}${!!face}`}>
        <div className="eyebrow mb-3">
          {label} · Step {step + 1} of {STEPS}
        </div>
        <h1 className="text-[30px] font-bold leading-tight sm:text-[38px]">{headline[0]}</h1>
        <div className="hindi mt-1 text-[17px] text-slate">{headline[1]}</div>
        {step === 0 && note && <p className="mt-3 max-w-xl text-[16px] text-slate">{note}</p>}
      </div>

      {error && (
        <div className="notice notice-bad mt-6 flex items-start gap-2 fade-up" role="alert">
          <Icon name="alert" size={20} className="mt-0.5 shrink-0" /> {error}
        </div>
      )}

      <div className="mt-8">
        {step === 0 && kind === "ICU" && (
          <section className="grid gap-8 fade-up">
            <div className="grid gap-4">
              <div className="flex gap-2">
                {(["uhid", "bed"] as const).map((b) => (
                  <button key={b} type="button" aria-pressed={lookup.by === b} onClick={() => setLookup({ ...lookup, by: b })} className="chip">
                    {b === "uhid" ? "By UHID" : "By unit & bed"}
                  </button>
                ))}
              </div>
              <form
                className="flex flex-col gap-3 sm:flex-row sm:items-stretch"
                onSubmit={(e) => {
                  e.preventDefault();
                  findPatient();
                }}
              >
                {lookup.by === "uhid" ? (
                  <label className="fbox flex-1">
                    <span>UHID on the admission slip</span>
                    <input className="uppercase" placeholder="e.g. MV2400123" value={lookup.uhid} onChange={(e) => setLookup({ ...lookup, uhid: e.target.value })} aria-label="UHID" />
                  </label>
                ) : (
                  <div className="frow flex-1">
                    <label className="fbox !rounded-l-[10px]">
                      <span>ICU unit</span>
                      <select value={lookup.unit} onChange={(e) => setLookup({ ...lookup, unit: e.target.value })} aria-label="ICU unit">
                        {icuUnits.length === 0 && <option value="">No units</option>}
                        {icuUnits.map((u) => (
                          <option key={u}>{u}</option>
                        ))}
                      </select>
                    </label>
                    <label className="fbox !rounded-r-[10px]">
                      <span>Bed number</span>
                      <input placeholder="e.g. M-04" value={lookup.bed} onChange={(e) => setLookup({ ...lookup, bed: e.target.value })} aria-label="Bed number" />
                    </label>
                  </div>
                )}
                <button className="btn btn-dark btn-lg" disabled={busy}>
                  <Icon name="search" size={19} /> Find
                </button>
              </form>
            </div>

            {patient && (
              <div className="card-float flex items-center gap-4 p-5 fade-up">
                <div className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-paper text-ink">
                  <Icon name="bed" size={26} />
                </div>
                <div className="flex-1">
                  <div className="font-[family-name:var(--font-display)] text-[19px] font-semibold">{patient.maskedName}</div>
                  <div className="text-slate">
                    {patient.unit} · Bed {patient.bed}
                  </div>
                </div>
                <span className="grid h-8 w-8 place-items-center rounded-full bg-teal text-white">
                  <Icon name="check" size={18} strokeWidth={2.6} />
                </span>
              </div>
            )}

            {patient && (
              <div className="fade-up">
                <h2 className="text-[20px] font-semibold">Your relation to the patient</h2>
                <div className="hindi mb-4 text-slate">मरीज़ से आपका संबंध</div>
                <div className="flex flex-wrap gap-2.5">
                  {RELATIONS.map((r) => (
                    <button type="button" key={r} aria-pressed={ctx.relation === r} onClick={() => setCtx({ ...ctx, relation: r })} className="chip !px-5 !py-2.5 !text-[15px]">
                      {r}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {step === 0 && (kind === "VENDOR" || kind === "MEDICAL_REP") && (
          <section className="grid gap-8 fade-up">
            <div className="grid grid-cols-2 gap-3">
              {(
                [
                  ["VENDOR", "Vendor or service", "Deliveries, AMC, engineers, accounts", "briefcase"],
                  ["MEDICAL_REP", "Medical representative", "Product detailing with doctors", "capsule"],
                ] as const
              ).map(([k, t, d, ic]) => (
                <button type="button" key={k} aria-pressed={kind === k} onClick={() => setKind(k)} className="tile min-h-36">
                  <Icon name={ic} size={30} />
                  <span>
                    <span className="block font-[family-name:var(--font-display)] text-[17px] font-semibold">{t}</span>
                    <span className="text-[14px] text-slate">{d}</span>
                  </span>
                </button>
              ))}
            </div>
            <div className="fgroup">
              <label className="fbox">
                <span>Company</span>
                <input value={ctx.company} onChange={(e) => setCtx({ ...ctx, company: e.target.value })} placeholder="Company or firm name" />
              </label>
              <label className="fbox">
                <span>Purpose of visit</span>
                <input
                  value={ctx.purpose}
                  onChange={(e) => setCtx({ ...ctx, purpose: e.target.value })}
                  placeholder={kind === "MEDICAL_REP" ? "e.g. Product detailing — cardiology" : "e.g. Delivery, AMC service, invoice follow-up"}
                />
              </label>
              <div className="frow -mt-px">
                <label className="fbox !rounded-bl-[10px]">
                  <span>Department <i className="not-italic text-mist">· optional</i></span>
                  <input value={ctx.hostDepartment} onChange={(e) => setCtx({ ...ctx, hostDepartment: e.target.value })} placeholder="e.g. Purchase, Biomedical" />
                </label>
                <label className="fbox !rounded-br-[10px]">
                  <span>Whom to meet <i className="not-italic text-mist">· optional</i></span>
                  <input value={ctx.hostName} onChange={(e) => setCtx({ ...ctx, hostName: e.target.value })} placeholder="Name, if known" />
                </label>
              </div>
            </div>
          </section>
        )}

        {step === 0 && kind === "MEETING" && (
          <section className="grid gap-8 fade-up">
            {executives.length === 0 && <div className="notice notice-info">No one is accepting requests at the moment. Please ask at reception.</div>}
            <div className="grid gap-3 sm:grid-cols-2">
              {executives.map((e) => (
                <button type="button" key={e.id} aria-pressed={ctx.hostId === e.id} onClick={() => setCtx({ ...ctx, hostId: e.id })} className="tile !flex-row !items-center !gap-4">
                  <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-navy font-[family-name:var(--font-display)] text-[20px] font-bold text-white">
                    {e.name.replace(/^(Dr\.?|Mr\.?|Ms\.?|Mrs\.?)\s+/i, "").slice(0, 1)}
                  </span>
                  <span>
                    <span className="block font-[family-name:var(--font-display)] text-[17px] font-semibold">{e.name}</span>
                    <span className="text-[14px] text-slate">{e.designation || e.department || "Management"}</span>
                  </span>
                </button>
              ))}
            </div>
            <div className="fgroup">
              <label className="fbox">
                <span>Purpose of meeting</span>
                <textarea rows={3} className="resize-none" value={ctx.purpose} onChange={(e) => setCtx({ ...ctx, purpose: e.target.value })} placeholder="A short note for the director's office" />
              </label>
              <div className="frow -mt-px">
                <label className="fbox !rounded-bl-[10px]">
                  <span>Organisation <i className="not-italic text-mist">· optional</i></span>
                  <input value={ctx.company} onChange={(e) => setCtx({ ...ctx, company: e.target.value })} placeholder="Company / organisation" />
                </label>
                <label className="fbox !rounded-br-[10px]">
                  <span>Preferred time <i className="not-italic text-mist">· optional</i></span>
                  <input type="datetime-local" value={ctx.preferredAt} onChange={(e) => setCtx({ ...ctx, preferredAt: e.target.value })} />
                </label>
              </div>
            </div>
          </section>
        )}

        {step === 1 && (
          <section className="grid gap-4 fade-up">
            <div className="fgroup">
              <label className="fbox">
                <span>Full name · <span className="hindi">पूरा नाम</span></span>
                <input value={person.name} onChange={(e) => setPerson({ ...person, name: e.target.value })} placeholder="As on your ID" autoComplete="name" />
              </label>
              <label className="fbox">
                <span>Mobile number · <span className="hindi">मोबाइल नंबर</span></span>
                <span className="!flex items-baseline gap-2 !text-[17px] !text-ink">
                  <span className="text-slate">+91</span>
                  <input
                    inputMode="numeric"
                    maxLength={10}
                    value={person.phone}
                    onChange={(e) => setPerson({ ...person, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })}
                    placeholder="10-digit mobile"
                    autoComplete="tel-national"
                  />
                </span>
              </label>
              <div className="frow -mt-px">
                <label className="fbox !rounded-bl-[10px]">
                  <span>ID type</span>
                  <select value={person.idType} onChange={(e) => setPerson({ ...person, idType: e.target.value })}>
                    {!idRequired && <option value="">—</option>}
                    {ID_TYPES.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
                <label className="fbox !rounded-br-[10px]">
                  <span>ID number {idRequired ? "" : <i className="not-italic text-mist">· optional</i>}</span>
                  <input className="uppercase" value={person.idNumber} onChange={(e) => setPerson({ ...person, idNumber: e.target.value })} autoComplete="off" />
                </label>
              </div>
            </div>
            <p className="flex items-start gap-2 text-[14px] text-slate">
              <Icon name="lock" size={16} className="mt-0.5 shrink-0" /> Your pass link is sent to this mobile. We keep only the last 4 characters of your ID.
            </p>
          </section>
        )}

        {step === 2 && (
          <section className="fade-up">
            {!consent ? (
              <div className="grid gap-6">
                <div className="grid gap-5 sm:grid-cols-3">
                  {(
                    [
                      ["face", "Faster entry", "Next time, just look at the camera — no forms, no queue."],
                      ["shield", "Only for entry", "Never shared or used for anything else."],
                      ["clock", `Deleted in ${retentionDays} days`, "Automatically, after your pass ends. Or ask security any time."],
                    ] as const
                  ).map(([ic, t, d]) => (
                    <div key={t} className="border-t border-line pt-4">
                      <Icon name={ic} size={26} />
                      <div className="mt-2 font-[family-name:var(--font-display)] font-semibold">{t}</div>
                      <div className="text-[15px] text-slate">{d}</div>
                    </div>
                  ))}
                </div>
                <p className="hindi text-[15px] text-slate">
                  आपकी फ़ोटो और चेहरे की पहचान केवल अस्पताल में प्रवेश के लिए उपयोग की जाएगी और पास समाप्त होने के {retentionDays} दिन बाद हटा दी जाएगी।
                </p>
                <label className="card flex cursor-pointer items-center gap-4 p-5 transition-colors hover:border-ink">
                  <input type="checkbox" className="h-6 w-6 shrink-0 accent-[#11242F]" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                  <span>
                    <span className="block font-[family-name:var(--font-display)] font-semibold">I agree to Mediversal storing my photo and face template for entry</span>
                    <span className="hindi text-slate">मैं सहमत हूँ</span>
                  </span>
                </label>
              </div>
            ) : face ? (
              <div className="card-float mx-auto flex max-w-md flex-col items-center p-8 text-center">
                <img src={face.photo} alt="Your captured photo" className="h-36 w-36 rounded-full object-cover ring-4 ring-paper" />
                <div className="mt-4 font-[family-name:var(--font-display)] text-[22px] font-bold">{person.name}</div>
                <div className="text-slate">+91 {person.phone}</div>
                <div className="pill pill-ok mt-3">
                  <Icon name="check" size={13} strokeWidth={2.6} /> Face captured
                </div>
                <button
                  className="link mt-5 text-[15px]"
                  onClick={() => {
                    setFace(null);
                    setCamKey((k) => k + 1);
                  }}
                  disabled={busy}
                >
                  Retake photo
                </button>
              </div>
            ) : (
              <div className="mx-auto w-full max-w-xl">
                <FaceCapture key={camKey} mode="enroll" requireLiveness={requireLiveness} onResult={setFace} />
                <p className="mt-3 text-center text-[14px] text-slate">Remove masks and sunglasses. Good light on your face helps.</p>
              </div>
            )}
          </section>
        )}
      </div>

      {/* fixed footer — progress + navigation */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white">
        <div className="grid grid-cols-3 gap-1.5">
          {Array.from({ length: STEPS }).map((_, i) => (
            <div key={i} className="h-1.5 bg-cloud">
              <div
                className="h-full bg-ink transition-all duration-500"
                style={{ width: i < step ? "100%" : i === step ? (step === 2 ? (face ? "100%" : consent ? "60%" : "25%") : "50%") : "0%" }}
              />
            </div>
          ))}
        </div>
        <div className="mx-auto flex max-w-[1440px] items-center justify-between px-5 py-4 sm:px-10">
          {step > 0 ? (
            <button className="link text-[16px]" onClick={() => (step === 2 && consent && !face ? setConsent(false) : setStep(step - 1))} disabled={busy}>
              Back
            </button>
          ) : (
            <a href="/" className="link text-[16px]">
              Cancel
            </a>
          )}
          {step < 2 ? (
            <button className="btn btn-dark btn-lg" onClick={next}>
              Next
            </button>
          ) : (
            <button className="btn btn-primary btn-lg" onClick={submit} disabled={!face || busy}>
              {busy ? "Registering…" : kind === "MEETING" ? "Send request" : "Complete registration"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
