/**
 * Wipes and reseeds the database with a small demo org: a CEO, two
 * department heads, a couple of team leads, their reports, one HR
 * generalist, and one IT admin. Everyone's password is "password123" -
 * this is a local demo, not a real deployment.
 *
 * Run with: npm run seed
 */
import "dotenv/config";
import mongoose from "mongoose";
import { Employee } from "../src/models/Employee";
import { AuditLog } from "../src/models/AuditLog";
import { Attendance } from "../src/models/Attendance";
import { LeaveRequest } from "../src/models/LeaveRequest";
import { Device } from "../src/models/Device";
import { Holiday } from "../src/models/Holiday";
import { OffboardingCase } from "../src/models/OffboardingCase";
import { PayrollRun } from "../src/models/PayrollRun";
import { taskKeysFor } from "../src/lib/offboardingRules";
import { PayslipRecord } from "../src/models/PayslipRecord";
import { SystemFlag } from "../src/models/SystemFlag";
import { hashPassword } from "../src/lib/auth";
import { gradePunch } from "../src/lib/attendance";
import { localDayStart } from "../src/lib/time";
import { ROLE_TEMPLATES, type CapabilityGrant } from "../src/types/capabilities";

// Deterministic pseudo-random generator so re-seeding produces the same
// demo data every time instead of a different roster each run.
function mulberry32(seed: number) {
  let a = seed | 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function minsOf(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}
function hhmm(mins: number): string {
  const h = Math.floor(mins / 60)
    .toString()
    .padStart(2, "0");
  const m = (mins % 60).toString().padStart(2, "0");
  return `${h}:${m}`;
}

const MONGODB_URI = process.env.MONGODB_URI;
if (!MONGODB_URI) throw new Error("Set MONGODB_URI in .env.local before seeding.");

function grantsFor(...templates: (keyof typeof ROLE_TEMPLATES)[]): CapabilityGrant[] {
  return templates.flatMap((t) => ROLE_TEMPLATES[t]);
}

async function main() {
  await mongoose.connect(MONGODB_URI as string);
  console.log("Connected. Wiping existing demo data...");
  await Employee.deleteMany({});
  await AuditLog.deleteMany({});
  await Attendance.deleteMany({});
  await LeaveRequest.deleteMany({});
  await SystemFlag.deleteMany({});
  await Holiday.deleteMany({});
  await Device.deleteMany({});
  await OffboardingCase.deleteMany({});
  await PayrollRun.deleteMany({});
  await PayslipRecord.deleteMany({});

  const pw = await hashPassword("password123");
  const on = (date: string) => new Date(date);

  // --- Create the org top-down so we can wire managerId as we go ---

  const ceo = await Employee.create({
        name: "Sujeet Khupase",
        email: "sujeetpatil@gmail.com",
    passwordHash: pw,
    title: "Chief Executive Officer",
    department: "Leadership",
    managerId: null,
    joinedAt: on("2019-01-10"),
    ctcAnnual: 4200000,
    capabilities: grantsFor("employee", "hr_generalist"), // sees everything HR sees, plus self
  });

  const engHead = await Employee.create({
    name: "Rohan Deshmukh",
        email: "rohan53@gmail.com",
    passwordHash: pw,
    title: "VP of Engineering",
    department: "Engineering",
    managerId: ceo._id,
    joinedAt: on("2021-01-11"),
    ctcAnnual: 3100000,
    capabilities: grantsFor("employee", "team_lead"),
  });

  const salesHead = await Employee.create({
    name: "Pooja Agarwal",
    email: "poojaagarwal@gmail.com",
    passwordHash: pw,
    title: "VP of Sales",
    department: "Sales",
    managerId: ceo._id,
    joinedAt: on("2021-09-06"),
    ctcAnnual: 2600000,
    capabilities: grantsFor("employee", "team_lead"),
  });

  const hrGeneralist = await Employee.create({
    name: "Lakshmi Subramanian",
    email: "lakshmi@gmail.com",
    passwordHash: pw,
    title: "HR Generalist",
    department: "People",
    managerId: ceo._id,
    joinedAt: on("2023-12-04"),
    ctcAnnual: 1240000,
    capabilities: grantsFor("employee", "hr_generalist"),
  });

  const itAdmin = await Employee.create({
    name: "Kabir Shah",
    email: "kabir@gmail.com",
    passwordHash: pw,
    title: "IT Systems Administrator",
    department: "IT",
    managerId: ceo._id,
    joinedAt: on("2022-05-22"),
    ctcAnnual: 1540000,
    // IT admin deliberately does NOT get hr_generalist grants - system
    // scope, never org scope. This is the separation-of-duties line.
    capabilities: grantsFor("employee", "it_admin"),
  });

  const frontendLead = await Employee.create({
    name: "Ishita Bose",
    email: "ishita@kitelabs.dev",
    passwordHash: pw,
    title: "Frontend Team Lead",
    department: "Engineering",
    managerId: engHead._id,
    joinedAt: on("2022-08-01"),
    ctcAnnual: 1980000,
    capabilities: grantsFor("employee", "team_lead"),
  });

  const backendLead = await Employee.create({
    name: "Aarav Menon",
    email: "aarav@gmail.com",
    passwordHash: pw,
    title: "Backend Team Lead",
    department: "Engineering",
    managerId: engHead._id,
    joinedAt: on("2022-03-14"),
    ctcAnnual: 2050000,
    capabilities: grantsFor("employee", "team_lead"),
  });

  const allEmployees = [ceo, engHead, salesHead, hrGeneralist, itAdmin, frontendLead, backendLead];

  const individualContributors = [
     { name: "Meera Nair", email: "meera.nair@gmail.com", title: "QA Engineer", managerId: backendLead._id, joinedAt: "2024-02-19", ctc: 860000 },
    { name: "Tanvi Rege", email: "tanvi@gmail.com", title: "Backend Engineer", managerId: backendLead._id, joinedAt: "2026-04-06", ctc: 980000 },
    { name: "Farhan Qureshi", email: "farhan@gmail.com", title: "Mobile Engineer", managerId: frontendLead._id, joinedAt: "2022-11-07", ctc: 1450000 },
    { name: "Riya Malhotra", email: "riya@gmail.com", title: "Frontend Engineer", managerId: frontendLead._id, joinedAt: "2026-05-04", ctc: 760000 },
    { name: "Siddharth Rao", email: "siddharth@gmail.com", title: "SDR", managerId: salesHead._id, joinedAt: "2024-01-08", ctc: 640000 },
    { name: "Nikita Joshi", email: "nikita@gmail.com", title: "Account Executive", managerId: salesHead._id, joinedAt: "2023-10-16", ctc: 1160000 },
  ];

  for (const ic of individualContributors) {
    const doc = await Employee.create({
      name: ic.name,
      email: ic.email,
      passwordHash: pw,
      title: ic.title,
      department: "Engineering",
      managerId: ic.managerId,
      joinedAt: on(ic.joinedAt),
      ctcAnnual: ic.ctc,
      capabilities: grantsFor("employee"),
    });
    allEmployees.push(doc);
  }

  // --- 30 days of attendance per employee, deterministic per employee ---
  console.log("Generating attendance history...");
  // ~75 days so that last month is fully covered and can be run from the payroll page.
  const DAYS = 75;
  const today = localDayStart();

  for (const emp of allEmployees) {
    const rnd = mulberry32(emp.email.length * 7919 + emp.name.length * 104729);
    for (let k = DAYS - 1; k >= 0; k--) {
      const date = new Date(today.getTime() - k * 86400000);
      const day = date.getUTCDay();
      if (day === 0 || day === 6) continue; // weekend, no row
      if (date < emp.joinedAt) continue; // before they joined, no row

      const r = rnd();
      if (r < 0.05) continue; // unexplained absence - no punch at all, status computed as "absent" on read

      const drift = Math.round((rnd() - 0.35) * 70);
      const checkInMins = minsOf(emp.shiftStart) + drift;
      const lengthMins = 480 + Math.round(rnd() * 170);
      const checkOutMins = checkInMins + lengthMins;
      const checkInStr = hhmm(Math.max(0, checkInMins));
      const checkOutStr = hhmm(Math.max(0, checkOutMins));

      await Attendance.create({
        employeeId: emp._id,
        date,
        checkIn: checkInStr,
        checkOut: checkOutStr,
        status: gradePunch(emp.shiftStart, checkInStr, checkOutStr),
      });
    }
  }

  // Two company holidays, nudged onto weekdays: one last month-ish (already paid for), one coming up.
  const onWeekday = (d: Date) => {
    const out = new Date(d);
    while (out.getUTCDay() === 0 || out.getUTCDay() === 6) out.setUTCDate(out.getUTCDate() + 1);
    return out;
  };
  await Holiday.create({ date: onWeekday(new Date(today.getTime() - 40 * 86400000)), name: "Founders' Day", createdBy: ceo._id });
  await Holiday.create({ date: onWeekday(new Date(today.getTime() + 12 * 86400000)), name: "Winter Break", createdBy: ceo._id });

  // A small device inventory: some handed out, some in stock.
  const owner = (email: string) => allEmployees.find((e) => e.email === email);
  const issued = new Date(today.getTime() - 90 * 86400000);
  const devices: Array<[string, "laptop" | "phone" | "monitor", string, string, string?]> = [
    ["LT-0001", "laptop", "MacBook Air 13\" M2", "C02XK1A9", "tanvi@gamil.com"],
    ["LT-0002", "laptop", "MacBook Pro 14\" M3", "C02YJ7B2", "ishita@gamil.com"],
    ["LT-0003", "laptop", "ThinkPad T14", "PF3QZ81D", "kabir@gamil.com"],
    ["LT-0004", "laptop", "ThinkPad T14", "PF3QZ99K", "lakshmi@gamil.com"],
    ["LT-0005", "laptop", "MacBook Air 13\" M2", "C02XK3C7"],
    ["MN-0001", "monitor", "Dell U2723QE 27\"", "CN0H4F21", "ishita@gamil.com"],
    ["MN-0002", "monitor", "Dell U2723QE 27\"", "CN0H4F44"],
    ["PH-0001", "phone", "Pixel 8", "R58M71ZXQ2", "pooja@gamil.com"],
    ["LT-0006", "laptop", "ThinkPad T14", "PF3QZ77M", "aarav@gamil.com"],
  ];
  for (const [assetTag, type, deviceModel, serialNumber, email] of devices) {
    const who = email ? owner(email) : undefined;
    await Device.create({ assetTag, type, deviceModel, serialNumber, assignedTo: who?._id ?? null, assignedAt: who ? issued : null });
  }

  // A resignation in progress: Aarav, a team lead with two direct reports and a laptop, gave notice
  // 20 days ago and leaves in 5 - so every role (HR, his manager, IT) has something to do.
  const aaravLeaving = allEmployees.find((e) => e.email === "aarav@gmail.com");
  if (aaravLeaving) {
    const lastDay = new Date(today.getTime() + 5 * 86400000);
    await OffboardingCase.create({
      employeeId: aaravLeaving._id,
      initiatedBy: hrGeneralist._id,
      reason: "resignation",
      noticeGivenOn: new Date(today.getTime() - 20 * 86400000),
      lastWorkingDay: lastDay,
      noticeWaived: false,
      taskKeys: taskKeysFor(true),
    });
    await Employee.updateOne({ _id: aaravLeaving._id }, { $set: { status: "offboarding", lastWorkingDay: lastDay } });
  }

  // Mark yesterday as an unpaid absence for one employee so the payslip
  // and attendance views have something interesting to show immediately.
  const demoAbsentee = allEmployees.find((e) => e.email === "tanvi@gmail.com");
  if (demoAbsentee) {
    const yesterday = new Date(today.getTime() - 86400000);
    await Attendance.findOneAndUpdate(
      { employeeId: demoAbsentee._id, date: yesterday },
      { $set: { checkIn: null, checkOut: null, status: "absent" } },
      { upsert: true }
    );
  }

  // A couple of leave requests so the Leave page has history on first login.
     const ishita = allEmployees.find((e) => e.email === "ishita@gmail.com");
    if(ishita) {
    await LeaveRequest.create({
      employeeId: ishita._id,
      type: "casual",
      from: new Date(today.getTime() + 5 * 86400000),
      days: 1,
      reason: "Personal work",
      status: "approved",
      decidedAt: new Date(),
      decisionNote: "1 day(s), balance available, team covered — approved automatically.",
      autoDecided: true,
    });
    ishita.leaveBalance.casual -= 1;
    await ishita.save();
  }
  const aarav = allEmployees.find((e) => e.email === "aarav@gmail.com");
  if (aarav) {
    await LeaveRequest.create({
      employeeId: aarav._id,
      type: "earned",
      from: new Date(today.getTime() + 12 * 86400000),
      days: 5,
      reason: "Family trip",
      status: "pending",
      decisionNote: "5 days is over the 2-day auto-approval limit — sent for review.",
      autoDecided: false,
    });
  }

  // --- Team-surface demo data: requests waiting on different leads, plus a
  // mixed picture of who is in, away, or not in yet today. ---
  const tanviDoc = allEmployees.find((e) => e.email === "tanvi@gmail.com");
  if (tanviDoc) {
    await LeaveRequest.create({
      employeeId: tanviDoc._id,
      type: "earned",
      from: new Date(today.getTime() + 9 * 86400000),
      days: 3,
      reason: "Cousin's wedding",
      status: "pending",
      decisionNote: "3 days is over the 2-day auto-approval limit — sent for review.",
    });
  }
  const riyaDoc = allEmployees.find((e) => e.email === "riya@gmail.com");
  if (riyaDoc) {
    await LeaveRequest.create({
      employeeId: riyaDoc._id,
      type: "sick",
      from: new Date(today.getTime() + 2 * 86400000),
      days: 4,
      reason: "Minor surgery and recovery",
      status: "pending",
      decisionNote: "4 days is over the 2-day auto-approval limit — sent for review.",
    });
  }

  // Farhan hasn't punched in today.
  const farhanDoc = allEmployees.find((e) => e.email === "farhan@gmail.com");
  if (farhanDoc) await Attendance.deleteOne({ employeeId: farhanDoc._id, date: today });

  // Meera Nair is on approved leave today.
  const meeraNairDoc = allEmployees.find((e) => e.email === "meera.nair@gmail.com");
  if (meeraNairDoc) {
    await Attendance.deleteOne({ employeeId: meeraNairDoc._id, date: today });
    await LeaveRequest.create({
      employeeId: meeraNairDoc._id,
      type: "casual",
      from: today,
      days: 1,
      reason: "Personal errand",
      status: "approved",
      decidedAt: new Date(),
      decisionNote: "1 day(s), balance available, team covered — approved automatically.",
      autoDecided: true,
    });
    meeraNairDoc.leaveBalance.casual -= 1;
    await meeraNairDoc.save();
  }

  console.log(`Seeded ${await Employee.countDocuments()} employees.`);
  console.log("\nDemo logins (all use password: password123)");
  console.log("  CEO           sujeet@gmail.com");
  console.log("  Eng VP        rohan53@gmail.com");
  console.log("  Team lead     ishita@gmail.com   (has a pending request from Riya)");
  console.log("  Team lead     aarav@gmail.com    (has a pending request from Tanvi)");
  console.log("  Engineer      tanvi@gmail.com");
  console.log("  HR generalist lakshmi@gmail.com");
  console.log("  IT admin      kabir@gmail.com");

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
