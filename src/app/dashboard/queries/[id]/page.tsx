import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { formatINR } from "@/lib/payroll";
import { getQuery } from "@/lib/payslipQueries";
import { APP_TIMEZONE } from "@/lib/time";
import { Avatar } from "@/components/Avatar";
import { Panel } from "@/components/Panel";
import { QueryActions } from "@/components/QueryActions";
import { StatusPill } from "@/components/StatusPil";

export const metadata = {title: "Salary query" };

export default async function QueryPage({params }: {params: Promise<{id: string }> }) {
    const session = await requireSession();
    const {id} = await params;

    const q = await getQuery(session.employeeId, id);
    if(!q) notFound();

    const when = (d: Date) => new Date(d).toLocaleString("en-IN", {day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: APP_TIMEZONE });
    const s = q.snapshot;
    const figures: Array<[string, string, boolean]>=[
        ["Gross salary", formatINR(s.gross), q.line === "gross"],
        ["Unpaid days", String(s.unpaidDays), q.line === "unpaid_days" || q.line === "joining" ],
        ["Pay earned", formatINR(s.earnedGross), false],
        ["Provident fund", formatINR(s.providentFund), q.line === "provident_fund"],
        ["Professional tax", formatINR(s.professionalTax),q.line === "professional_tax"],
        ["Income tax", formatINR(s.tds), q.line === "income_tax"],
        ["Take-home", formatINR(s.net), q.line === "net"],
    ];

    const back = q.roles.hr ? "/dashboard/payroll/queries" : "/dashboard/payslip";

    return (
        <div className="mx-auto flex max-w-3xl flex-col gap-5 sm:gap-6">
      <Link href={back} className="text-sm font-semibold text-brand-ink hover:underline">
        ← Back
      </Link>

      <section className="card flex flex-col gap-3 p-5 sm:p-7">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="font-mono text-sm font-bold text-ink-3">#{String(q.ticketNo).padStart(4, "0")}</p>
          <StatusPill status={q.status === "open" ? "pending" : "approved"} />
          {q.status === "open" && q.waitingOn && (
            <span className="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-semibold text-ink-2">
              {q.waitingOn === "hr" ? "Waiting for HR" : "Waiting for the employee"}
            </span>
          )}
        </div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
          {q.lineLabel} · {q.monthLabel}
        </h1>
        <div className="flex items-center gap-3">
          <Avatar name={q.employee.name} size="md" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{q.employee.name}</p>
            <p className="truncate text-xs text-ink-3">
              {q.employee.title} · {q.employee.department}
            </p>
          </div>
        </div>
        {q.isEstimate && <p className="text-xs text-ink-3">This is about the live estimate for the month, not a published payslip.</p>}
      </section>

      <Panel title="The figures at the time" note="Exactly what was on screen when this was raised">
        <dl className="mt-2 divide-y divide-line">
          {figures.map(([label, value, hot]) => (
            <div key={label} className={`flex justify-between gap-4 px-5 py-3 text-sm sm:px-6 ${hot ? "bg-watch-soft" : ""}`}>
              <dt className={hot ? "font-semibold text-watch" : "text-ink-2"}>{label}</dt>
              <dd className={`font-semibold ${hot ? "text-watch" : ""}`}>{value}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      <Panel title="Conversation">
        <div className="mt-2 flex flex-col gap-3 px-5 pb-5 sm:px-6">
          {q.messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === "hr" ? "justify-end" : ""}`}>
              <div className={`max-w-[88%] rounded-2xl px-4 py-3 ${m.role === "hr" ? "bg-brand-soft" : "bg-surface-2"}`}>
                <p className="text-xs font-semibold text-ink-2">
                  {m.author} <span className="font-normal text-ink-3">· {m.role === "hr" ? "HR" : "Employee"} · {when(m.at)}</span>
                </p>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">{m.body}</p>
              </div>
            </div>
          ))}
        </div>

        {q.status === "open" && <QueryActions id={q.id} mode="open" canResolve={q.roles.hr} />}
        {q.status === "resolved" && q.roles.owner && <QueryActions id={q.id} mode="resolved" canResolve={false} />}
        {q.status === "resolved" && (
          <p className="px-5 pb-5 text-sm font-semibold text-present sm:px-6">Resolved{q.resolvedAt ? ` on ${when(q.resolvedAt)}` : ""}.</p>
        )}
      </Panel>
    </div>
    );    
}