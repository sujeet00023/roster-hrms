import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { canOffboard } from "@/lib/offboarding";
import { localDayStart } from "@/lib/time";
import { Employee } from "@/models/Employee";
import { OffboardStartForm } from "@/components/OffboardStartForm";
import { PageHeader } from "@/components/PageHeader";

export const metadata = {title: "Start offboarding" };

export default async function NewOffboardingPage({searchParams}: {searchParams: Promise<{employee?: string}> }) {
    const session = await requireSession();
    if(!(await canOffboard(session.employeeId))) notFound();
    const {employee = ""} = await searchParams;

    await connectDB();

    const people = await Employee.find({status: {$in: ["active", "on_leave"] }, _id: {$ne: session.employeeId }})
    .select("name title department")
    .sort({name: 1 })
    .lean<{_id: {toString(): string }; name: string; title: string; department: string}[]>();

    const today = localDayStart();
    const in30 = new Date(today.getTime() + 30 * 86400000);

    return(
         <div className="mx-auto flex max-w-3xl flex-col gap-5 sm:gap-6">
      <PageHeader title="Start offboarding" subtitle="This creates the shared checklist. Nothing is disabled or paid out until you complete it." />
      <OffboardStartForm
        people={people.map((p) => ({ id: p._id.toString(), name: p.name, title: p.title, department: p.department }))}
        today={today.toISOString().slice(0, 10)} 
        defaultLastDay={in30.toISOString().slice(0, 10)}
        initialEmployeeId={people.some((p) => p._id.toString() === employee) ? employee : ""}
      />
    </div>
    );
}