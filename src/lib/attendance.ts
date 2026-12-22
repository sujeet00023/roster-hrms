import { connectDB } from "./db";
import { Attendance, type AttendanceDoc } from "@/models/Attendance";
import { Employee  } from "@/models/Employee";
import { start } from "node:repl";
import { localDayStart, localHHMM, zonedToInstant } from "./time";

function minsOf(hhmm: string): number {
    const [h, m] = hhmm.split(":").map(Number);
    return h * 60 + m;
}

/* function startOfDay(d: Date): Date {
    const out = new Date(d);
    out.setUTCHours(0,0,0,0);
    return out;
} */

/** Grades a punch against the employee's own shift start. Late = more than 15 minutes after shift start. */
export function gradePunch(
   shiftStart: string,
   checkIn: string,
   checkOut: string,
): "present" | "late" | "half_day" {
    const loggedMinutes = minsOf(checkOut) - minsOf(checkIn);
    if(loggedMinutes < 240 ) return "half_day";
    return minsOf(checkIn) - minsOf(shiftStart) > 15 ? "late": "present";
} 

export interface AttendanceRow {
    date: Date;
    status: AttendanceDoc["status"];
  /** Company wall-clock "HH:MM". This is what lateness is graded on. */
    checkIn: string | null;
    checkOut: string | null;

  /** The exact moments (ISO), to show in the viewer's own timezone. */
    checkInAt: string | null;
    checkOutAt: string | null;
}

export function punchInstant(date: Date, hhmm: string | null, at: Date | null | undefined): string | null {
    if(at)return new Date(at).toISOString();
    if(!hhmm) return null;
    return zonedToInstant(new Date(date), hhmm).toISOString();
}

function toRow(r: AttendanceDoc): AttendanceRow {
    return {
        date: r.date,
        status: r.status,
        checkIn: r.checkIn,
        checkOut: r.checkOut,
        checkInAt: punchInstant(r.date, r.checkIn, r.checkInAt),
        checkOutAt: punchInstant(r.date, r.checkOut, r.checkOutAt),
    }
}

/** Last `days` calendar days of attendance for one employee, oldest first. */
export async function getAttendanceHistory(employeeId: string, days = 30): Promise<AttendanceRow[]> {
    await connectDB();
    const since = localDayStart(new Date(Date.now() - days * 86400000));
    const rows = await Attendance.find({employeeId, date: {$gte: since } })
     .sort({date: 1})
     .lean<AttendanceDoc[]>();
    return rows.map(toRow);
}

/** Today's row for one employee, or null if nothing recorded yet. */
export async function getTodayAttendance(employeeId: string): Promise<AttendanceRow | null> {
    await connectDB();
    const today = localDayStart();
    const row = await Attendance.findOne({ employeeId, date: today }).lean<AttendanceDoc>();
    return row ? toRow(row) : null;
}

/** Average hours per working day over the last 21 calendar days. */
export async function getAverageWeeklyHours(employeeId: string): Promise<number> {
    const history = await getAttendanceHistory(employeeId, 21);
    let mins = 0;
    let workingDays = 0;
    for (const row of history) {
        if(row.checkIn && row.checkOut) {
            mins += minsOf(row.checkOut) - minsOf(row.checkIn);
            workingDays += 1;
        }
    }
    if(workingDays === 0) return 0;
    return (mins / 60 / workingDays) * 5;
}
/** Records (or overwrites) today's check-in for the given employee. */
export async function checkIn(employeeId: string): Promise<AttendanceRow> {
    await connectDB();
    const employee = await Employee.findById(employeeId).select("shiftStart");
    if(!employee) throw new Error("Employee not found");

    const today = localDayStart();
    const now = new Date();
    const hhmm = localHHMM(now);
    const status = minsOf(hhmm) - minsOf(employee.shiftStart) > 15 ? "late" : "present";

    const doc = await Attendance.findOneAndUpdate(
        {employeeId, date: today },
        {$set: {checkIn: hhmm, checkInAt: now, status } },
        {upsert: true, new: true }
    ).lean<AttendanceDoc>();

    return toRow(doc!);

}
/** Records today's check-out and re-grades the day (e.g. into half_day if it was short). */
export async function checkOut(employeeId: string): Promise<AttendanceRow> {
    await connectDB();
    const employee = await Employee.findById(employeeId).select("shiftStart");
    if(!employee) throw new Error("employee not found ");

    const today = localDayStart();
    const existing = await Attendance.findOne({ employeeId, date: today } );
    if(!existing || !existing.checkIn){
        throw new Error("Check in before checking out.");
    }

    const now = new Date();
    const hhmm = localHHMM(now);
    const status = gradePunch(employee.shiftStart, existing.checkIn, hhmm);
    existing.checkOutAt = now;
    existing.status = gradePunch(employee.shiftStart, existing.checkIn, hhmm);
    await existing.save();

    return toRow(existing.toObject() as AttendanceDoc);
}