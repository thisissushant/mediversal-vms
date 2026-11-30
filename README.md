# Mediversal Visitor Management System

Visitor registration and entry for Mediversal Healthcare. It covers three groups of visitors:

| Visitor | First visit | Next visits | Who approves |
|---|---|---|---|
| **ICU attendant** | Finds the patient by UHID or unit and bed, says how they're related, then captures their face. | Face or QR. Valid until the patient is discharged. | Automatic up to the patient's attendant limit (default 3). Beyond that, the ICU nurse station approves. |
| **Vendor / Medical rep** | Company, purpose and whom they're meeting, plus ID and face. | Face or QR. Valid for 90 days (vendors) or 30 days (reps). MR entry hours are enforced. | Security desk verifies once. |
| **Meeting with management** | Picks a director, gives a purpose and preferred time, and captures their face. | Face or QR, within a window around the approved time. | The director or executive themselves. |

Executives can also **invite a guest** from the console. The guest gets a pre-approved QR link without registering at the kiosk.

Built with Next.js 16 (App Router), Prisma and Postgres. Ready for Vercel.

## Design

The UI borrows Airbnb's interaction language and keeps Mediversal's identity:

- **Brand (from the Mediversal guidelines):** the master logo (never recoloured), the Blue/Navy/Teal/Sky palette, Manrope + Source Sans 3, Mukta for Hindi, and 2px line icons. The signature call-to-action is a brand-blue gradient; the Teal→Ocean gradient appears only on the check-in hero, as the guide allows.
- **Airbnb-style patterns:**
  - a white canvas
  - a pill navigation bar
  - photo-first cards with floating badges
  - registration that asks one question per screen, with selectable tiles, grouped floating-label inputs, and a fixed footer with a progress bar
  - the pass page laid out like a booking confirmation, with a sticky QR card
  - a staff "Today" view with filter chips and visit cards
  - a top-tab console with a user menu
  - toast confirmations
- **Photography** in `public/photos/` comes from the brand guide's example imagery. Replace it with real Mediversal photos (same file names) before launch.

---

## How face and QR entry work

- **Face recognition runs on the device.** The kiosk browser uses `@vladmandic/face-api` (TinyFaceDetector, 68-point landmarks and a 128-d recognition net; the models are in `public/models`, about 6.8 MB). Only the 128-number face template and a small 240×300 photo for the guard go to the server. The server finds the closest enrolled visitor by Euclidean distance (default threshold 0.45). If two people are almost equally close, it refuses to guess.
- **Liveness:** the visitor must blink. The camera tracks eye openness with the landmarks while the same face stays in frame. This stops the most common trick, holding up a printed photo or a phone. It is *not* certified anti-spoofing. For a higher assurance level, add a hardware depth/IR camera or a commercial liveness SDK.
- **QR codes** contain `MV1.<passId>.<version>.<HMAC>`, signed with `QR_SECRET`. Nobody can forge a pass without the secret. "Issue new QR" in the console bumps the version, so a lost printout or phone stops working at once.
- **The gate checks every rule again at every scan:** pass status, validity, patient still admitted, ICU visiting hours, how many visitors are already at the bedside, MR/vendor hours, and the restricted list. Security staff can override *soft* rules (hours, occupancy, early arrival) with a written reason. Every override is logged against their name.
- **Kiosks are paired devices.** Face and QR check-in work only on a browser paired under *Staff → Kiosk devices*, or for signed-in staff at the gate desk. Registration pages are public, so a lobby tablet or a visitor's own phone works.

## Roles

| Role | Can do |
|---|---|
| Administrator | Everything, including staff accounts and settings |
| Security desk | Gate desk with search and override, vendor and MR approvals, passes, visit log and CSV export, kiosk pairing, restricting visitors, erasing face data |
| ICU nurse station | ICU patients (admit, edit, discharge), ICU attendant approvals |
| Management (Executive) | Approves meeting requests addressed to them, invites guests, can switch off their kiosk listing |

---

## Deploy to Vercel

1. **Push this folder to a Git repo** (GitHub, GitLab or Bitbucket) and **import it in Vercel**. The framework is detected as Next.js automatically.
2. **Add a database:** Vercel project → *Storage* → *Create* → **Neon (Postgres)** → connect it to the project. This sets `DATABASE_URL` and `DATABASE_URL_UNPOOLED`. Supabase or any other Postgres also works; set both variables yourself.
3. **Add environment variables** (*Settings → Environment Variables*). Generate each secret with `openssl rand -base64 32`:

   | Variable | Required | Purpose |
   |---|---|---|
   | `AUTH_SECRET` | yes | Signs staff sessions, kiosk pairing and gate tickets |
   | `QR_SECRET` | yes | Signs pass QR codes. Rotating it invalidates every QR, but face entry still works. |
   | `CRON_SECRET` | yes | Protects the nightly maintenance job (Vercel sends it automatically) |
   | `APP_TIMEZONE` | no | Defaults to `Asia/Kolkata` |
   | `APP_URL` | no | Public URL for links sent to visitors, e.g. `https://visitors.mediversal.in` |
   | `NOTIFY_WEBHOOK_URL` | no | Every notification is POSTed here as JSON (see below) |
   | `HIS_API_KEY` | no | Turns on the HIS patient-sync endpoint |

4. **Deploy.** The build command (`npm run build`) runs `prisma migrate deploy`, which creates the tables.
5. Open `https://<your-app>/staff/login`. The first visit shows **First-time setup**, where you create the administrator. Then:
   - **ICU patients:** add the admitted patients, or connect your HIS (below).
   - **Staff accounts:** add security, ICU nurse station and management users. A management user's *designation* is what visitors see on the kiosk.
   - **Kiosk devices:** on each kiosk tablet, sign in, pair the device, **sign out**, then open `/gate` full-screen.
   - **Settings:** visiting hours, MR hours, pass lengths, face threshold, data retention.
6. **Custom domain** (optional): *Settings → Domains*. HTTPS is mandatory, because browsers only allow the camera on secure origins. Vercel provides it.

The nightly job (`vercel.json`, 02:00 IST) does five things:
- expires passes that have run out
- closes ICU passes of discharged patients
- times out meeting requests nobody decided on within 7 days
- auto-checks-out forgotten visits
- erases face data N days after a visitor's last pass ends

### Local development

```bash
cp .env.example .env          # point DATABASE_URL / DATABASE_URL_UNPOOLED at a local Postgres
npm install
npx prisma migrate deploy
SEED_DEMO=1 npm run db:seed   # optional: demo users (password Demo@12345) + 5 ICU patients
npm run dev                   # http://localhost:3000
```

Camera access works on `localhost` without HTTPS.

---

## Integrations

**Notifications (SMS / WhatsApp / email).** Set `NOTIFY_WEBHOOK_URL`. Each event is POSTed as:

```json
{ "event": "pass.approved", "to": { "name": "…", "phone": "98…", "email": null },
  "message": "Mediversal: Your meeting with … is confirmed …", "link": "https://…/p/…", "at": "…" }
```

Events: `pass.created`, `pass.approved`, `pass.rejected`, `pass.revoked`, `meeting.requested` (to the executive), `meeting.arrived` (to the executive when their guest checks in). Point it at a small function that calls your WhatsApp Business / SMS provider (Gupshup, MSG91, Twilio and so on), or at Zapier or Make.

**HIS patient sync.** `POST /api/integrations/his/patients` with `Authorization: Bearer $HIS_API_KEY`. Send one object or an array:

```json
[{ "uhid": "MV2611001", "name": "Ramesh Prasad", "unit": "MICU", "bed": "M-04", "status": "ADMITTED" },
 { "uhid": "MV2610876", "name": "…", "unit": "CCU", "bed": "C-01", "status": "DISCHARGED" }]
```

Discharging closes every attendant pass for that patient straight away.

**CSV export.** *Visit log → Export CSV* (Admin and Security).

---

## Privacy (DPDP Act, 2023)

- Visitors give explicit consent before face capture. The consent screen is in English and Hindi, and the consent time is stored.
- Only the last 4 characters of ID numbers are stored.
- Face data is erased automatically after the retention period, and staff can erase it on request (*Pass → Erase face data*). The visitor keeps their QR pass.
- The pass page shows ICU patients' names masked (e.g. `R••••• P•••••`). Patient lookup needs an exact UHID or unit and bed, and returns only the masked name.
- Every approval, override, check-in, restriction and erasure is in the audit log (kept for 1 year).

## Production hardening checklist

- **Rate limiting:** public endpoints have a light per-instance throttle. On Vercel, also add *Firewall → Rate limiting* rules for `/api/register`, `/api/patients/lookup` and `/api/pass/status`.
- **Kiosk hardware:** use a front camera at face height (about 1.5 m) with even, front-facing light. Run the browser in kiosk or guided-access mode. A USB/Bluetooth QR scanner works too, because it types into the code box.
- **Scale:** matching is a linear scan, which is fine for tens of thousands of enrolled faces. Beyond that, move `faceDescriptor` to a `pgvector` column with an index.
- **Liveness:** test the blink check on your actual kiosk cameras and lighting before go-live, and decide whether you need a commercial liveness SDK.

## Project map

```
app/
  page.tsx                  kiosk home
  register/{icu,vendor,meeting}/   registration flows
  gate/                     face / QR check-in (kiosk or staff desk)
  p/[token]/                visitor's pass page with QR
  status/                   find a pass by reference + mobile
  staff/(console)/          dashboard, approvals, invite, passes, patients, visits, kiosk, team, settings, account
  staff/actions.ts          all staff server actions
  api/                      register, lookup, gate identify/commit, cron, HIS, export
components/face/            camera, on-device face engine, blink liveness
lib/                        auth, pass rules, settings, time zone helpers, audit/notify
prisma/                     schema, migration, seed
public/brand, public/models, public/vendor   logos, face models, face-api bundle
```
