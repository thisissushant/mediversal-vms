// Optional seed. The app also has a first-run screen (/staff/setup) that creates the
// first admin, so seeding is only needed for demo data.
//   SEED_ADMIN_EMAIL=admin@mediversal.in SEED_ADMIN_PASSWORD='…' npm run db:seed
//   SEED_DEMO=1 npm run db:seed      → sample ICU patients + one user per role
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const db = new PrismaClient();

async function upsertStaff(email, data, password) {
  const passwordHash = await bcrypt.hash(password, 11);
  return db.staff.upsert({
    where: { email },
    create: { email, passwordHash, ...data },
    update: { ...data },
  });
}

async function main() {
  const { SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD, SEED_DEMO, SEED_DEMO_PASSWORD } = process.env;

  if (SEED_ADMIN_EMAIL && SEED_ADMIN_PASSWORD) {
    await upsertStaff(SEED_ADMIN_EMAIL.toLowerCase(), { name: "Administrator", role: "ADMIN", designation: "System administrator" }, SEED_ADMIN_PASSWORD);
    console.log("✓ admin", SEED_ADMIN_EMAIL);
  }

  if (SEED_DEMO === "1") {
    const pw = SEED_DEMO_PASSWORD || "Demo@12345";
    await upsertStaff("admin@demo.mediversal.in", { name: "Demo Admin", role: "ADMIN", designation: "IT Administrator" }, pw);
    await upsertStaff("security@demo.mediversal.in", { name: "Main Gate Security", role: "SECURITY", designation: "Security Supervisor" }, pw);
    await upsertStaff("icu.nurse@demo.mediversal.in", { name: "ICU Nurse Station", role: "NURSE", department: "Critical Care" }, pw);
    await upsertStaff("md@demo.mediversal.in", { name: "Dr. Arvind Sharma", role: "EXECUTIVE", designation: "Managing Director", phone: "9000000001" }, pw);
    await upsertStaff("ms@demo.mediversal.in", { name: "Dr. Neha Verma", role: "EXECUTIVE", designation: "Medical Superintendent", phone: "9000000002" }, pw);
    await upsertStaff("coo@demo.mediversal.in", { name: "Rohit Kumar", role: "EXECUTIVE", designation: "Chief Operating Officer", phone: "9000000003" }, pw);

    const patients = [
      ["MV2611001", "Ramesh Prasad", "MICU", "M-04"],
      ["MV2611002", "Sunita Devi", "MICU", "M-07"],
      ["MV2611003", "Anil Kumar Singh", "CCU", "C-02"],
      ["MV2611004", "Farida Begum", "SICU", "S-11"],
      ["MV2611005", "Baby of Kavita", "NICU", "N-03"],
    ];
    for (const [uhid, name, unit, bed] of patients) {
      await db.patient.upsert({ where: { uhid }, create: { uhid, name, unit, bed }, update: {} });
    }
    console.log(`✓ demo users (password: ${pw}) and ${patients.length} ICU patients`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
