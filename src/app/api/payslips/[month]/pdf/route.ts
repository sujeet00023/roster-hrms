import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { COMPANY_NAME, PAYSLIP_PDF_NOTE } from "@/lib/company";
import { connectDB } from "@/lib/db";
import { monthLabel } from "@/lib/payroll";
import { renderPayslipPdf } from "@/lib/pdf/payslipPdf";
import { APP_TIMEZONE } from "@/lib/time";
import { PayslipRecord, type PayslipRecordDoc } from "@/models/PayslipRecord";

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

export async function GET(_req: Request, ctx: {params: Promise<{month: string }>}) {
    const session = await getSession();
    if(!session) return NextResponse.json({ error: "Not authenticated" }, {status: 401});

    const {month} = await ctx.params;
    const m = MONTH.exec(month);
    if(!m) return NextResponse.json({error: "Invalid month "}, {status: 400 });

    await connectDB();
    const slip = await PayslipRecord.findOne({employeeId: session.employeeId, month }).lean<PayslipRecordDoc>();
    if(!slip) return NextResponse.json({ error: "No published payslip for that month"}, {status: 404 });

    const year = Number(m[1]);
    const mon = Number(m[2]);
    const first = new Date(Date.UTC(year, mon - 1, 1));
    const last = new Date(Date.UTC(year, mon, 0));
    const day = (d: Date) => d.toLocaleDateString("en-IN", {day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

    const pdf = await renderPayslipPdf({
        companyName: COMPANY_NAME,
        note: PAYSLIP_PDF_NOTE,
        monthLabel: monthLabel(month),
        periodLabel: `${day(first)} - ${day(last)}`,
        employee: {name: slip.name, title: slip.title, department: slip.department },
        weekdaysInMonth: slip.weekdaysInMonth,
        unpaidDays: slip.unpaidDays,
        preJoinDays: slip.preJoinDays,
        gross: slip.gross,
        lopDeduction: slip.lopDeduction,
        joiningDeduction: slip.joiningDeduction,
        earnedGross: slip.earnedGross,
        basic: slip.basic,
        providentFund: slip.providentFund,
        professionalTax: slip.professionalTax,
        tds: slip.tds,
        net: slip.net,
        generatedOn: new Date().toLocaleDateString("en-IN", {day: "numeric", month: "short", year: "numeric", timeZone:APP_TIMEZONE }),

    });

    return new NextResponse(new Uint8Array(pdf), {
        status: 200,
        headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `attachment; filename= "Payslip-${month}.pdf"`,
            "Content-Length": String(pdf.length),
            "Cache-Control": "private, no-store",
        },
    });
    
}