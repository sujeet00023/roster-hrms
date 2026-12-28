import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { formatINR, monthLabel } from "@/lib/payroll";
import { LINE_LABEL, MESSAGE_MAX, QUERY_LINES } from "@/lib/payslipQueries";
import { localParts } from "@/lib/time";
import { PageHeader } from "@/components/PageHeader";
import { QueryForm } from "@/components/QueryForm";
import { PayslipRecord } from "@/models/PayslipRecord";

export const metadata  = {title: "Raise a salary query" };

export default async function NewQueryPage({searchParams}: {searchParams: Promise<{month?: string}> }) {
    const session = await requireSession();
    const {month = ""} = await searchParams;
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) notFound();

    await connectDB();
    const slip = await PayslipRecord.findOne({employeeId: session.employeeId, month}).select("net gross").lean<{net: number; gross: number}>();
    const now = localParts();
    const isCurrent = month === `${now.year}-${String(now.month).padStart(2, "0")}`;
    
    if(!slip && !isCurrent) notFound();

    return (
        <div className="mx-auto flex max-w-3xl flex-col gap-5 sm:gap-6">
      <PageHeader
        title="Raise a salary query"
        subtitle={
          slip
            ? `About your ${monthLabel(month)} payslip (take-home ${formatINR(slip.net)}). HR will see the same figures you do.`
            : `About your live estimate for ${monthLabel(month)}. HR will see the figures as they are right now.`
        }
      />
      <QueryForm month={month} lines={QUERY_LINES.map((v) => ({ value: v, label: LINE_LABEL[v] }))} maxLength={MESSAGE_MAX} />
    </div>
    )
}