import { getSession } from "@/lib/auth";
import { getCurrentPayslip, formatINR, monthLabel } from "@/lib/payroll";
import { PageHeader } from "@/components/PageHeader";
import { Panel } from "@/components/Panel";
import { IconInfo, IconDownload } from "@/components/Icons";
import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { getMyPayslips } from "@/lib/payrollRun";
import { listMyQueries } from "@/lib/payslipQueries";
import { localParts } from "@/lib/time";
import { PayBreakdown } from "@/components/PayBreakdown";
import { StatusPill } from "@/components/StatusPil";

export const metadata = {title: "Payslip" };



/* function Line ({label, value, muted = false, negative = false}: {label: string; value: string; muted?: boolean, negative?: boolean } ) {
    return (
      <div className="flex items-center justify-between gap-4 px-5 py-3 sm:px-6">
      <span className={`text-sm ${muted ? "pl-3 text-ink-3" : "text-ink-2"}`}>{label}</span>
      <span className={`text-sm font-semibold ${negative ? "text-away" : muted ? "text-ink-3" : "text-ink"}`}>{value}</span>
    </div>
    );
} */

export default async function PayslipPage() {
    const session = await requireSession();
    const [slip, published, queries] = await Promise.all([
      getCurrentPayslip(session.employeeId),
      getMyPayslips(session.employeeId),
      listMyQueries(session.employeeId),
    ]);
    const now = localParts();
    const currentMonth = `${now.year} - ${String(now.month).padStart(2, "0")}`;

    const deducted = slip.lopDeduction + slip.joiningDeduction;
    const pct = (n: number) => (slip.gross >0 ? Math.max(0, (n/slip.gross) * 100): 0);

    const segments = [
      {label: "Take-home", value: slip.net, color: "var(--present)"},
      {label: "Provident fund", value: slip.providentFund, color: "var(--brand)" },
      {lable: "Tax", value: slip.tds + slip.professionalTax, color: "var(--watch)"},
      {label: "Unpaid / not yet joined", value: deducted, color: "var(--away)" },

    ].filter((s) => s.value > 0);

    return (
      <div className="flex flex-col gap-5 sm:gap-6">
      <PageHeader title="Payslip" subtitle={`${slip.month} so far, worked out from this month's attendance.`} />

      <section className="relative overflow-hidden rounded-3xl p-6 text-white shadow-pop sm:p-8" style={{ backgroundImage: "var(--grad)" }}>
        <div className="pointer-events-none absolute -right-16 -top-20 h-72 w-72 rounded-full bg-white/10 blur-2xl" />
        <div className="relative">
          <p className="text-sm font-medium text-white/80">Estimated take-home · {slip.month}</p>
          <p className="mt-1 font-display text-5xl font-extrabold tracking-tight sm:text-6xl">{formatINR(slip.net)}</p>
          <p className="mt-2 text-sm text-white/80">
            from a gross of {formatINR(slip.gross)}
            {slip.unpaidDays > 0 ? ` · ${slip.unpaidDays} unpaid day${slip.unpaidDays > 1 ? "s" : ""}` : ""}
          </p>

          <div className="mt-6 flex h-3 overflow-hidden rounded-full bg-white/20" role="img" aria-label="How your gross salary splits between take-home and deductions">
            {segments.map((s) => (
              <div key={s.label} style={{ width: `${pct(s.value)}%`, background: s.color }} className="h-full" />
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-white/85">
            {segments.map((s) => (
              <span key={s.label} className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full ring-1 ring-white/60" style={{ background: s.color }} />
                {s.label} · {Math.round(pct(s.value))}%
              </span>
            ))}
          </div>
        </div>
      </section>

      <Panel title="This month's breakdown">
        <div className="mt-2">
          <PayBreakdown p={slip} />
        </div>
      </Panel>

      <p className="flex items-start gap-2.5 rounded-2xl bg-surface-2 px-4 py-3.5 text-sm leading-relaxed text-ink-2">
        <IconInfo className="mt-0.5 h-4 w-4 flex-none text-ink-3" />
        <span>
          This is a live estimate. Your payslip is fixed when HR publishes payroll after the month ends, and then it appears below.{" "}
          <Link href={`/dashboard/payslip/query/new?month=${currentMonth}`} className="font-semibold text-brand-ink hover:underline">
            Something look wrong? Raise a query.
          </Link>
        </span>
      </p>

      <Panel title="Published payslips" note="Fixed figures from past payroll runs">
        {published.length === 0 ? (
          <p className="px-5 pb-6 pt-3 text-sm text-ink-2 sm:px-6">No payslips have been published for you yet.</p>
        ) : (
          <div className="mt-2 divide-y divide-line">
            {published.map((p) => (
              <details key={p.month} className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 transition hover:bg-surface-2 sm:px-6 [&::-webkit-details-marker]:hidden">
                  <span className="font-display text-base font-bold">{monthLabel(p.month)}</span>
                  <span className="font-display text-lg font-extrabold text-present">{formatINR(p.net)}</span>
                </summary>
                <div className="border-t border-line bg-surface-2/40">
                  <PayBreakdown p={p} />
                  <div className="flex flex-wrap gap-2 border-t border-line px-5 py-4 sm:px-6">
                    <a href={`/api/payslips/${p.month}/pdf`} download className="btn btn-primary !py-2">
                      <IconDownload className="h-4 w-4" />
                      Download PDF
                    </a>
                    <Link href={`/dashboard/payslip/query/new?month=${p.month}`} className="btn btn-secondary !py-2">
                      Raise a query
                    </Link>
                  </div>
                </div>
              </details>
            ))}
          </div>
        )}
      </Panel>

      <Panel title="Your salary queries" note="Questions you've raised with HR">
        {queries.length === 0 ? (
          <p className="px-5 pb-6 pt-3 text-sm text-ink-2 sm:px-6">
            Nothing raised. If part of a payslip looks wrong, open it above and choose &ldquo;Raise a query&rdquo;.
          </p>
        ) : (
          <div className="mt-2 divide-y divide-line">
            {queries.map((q) => (
              <Link key={q.id} href={`/dashboard/queries/${q.id}`} className="flex items-start gap-3 px-5 py-4 transition hover:bg-surface-2 sm:px-6">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">
                    {q.lineLabel} · {q.monthLabel}
                    <span className="ml-2 font-mono text-xs font-normal text-ink-3">#{String(q.ticketNo).padStart(4, "0")}</span>
                  </p>
                  <p className="mt-0.5 truncate text-xs text-ink-3">{q.preview}</p>
                  {q.status === "open" && q.waitingOn === "employee" && <p className="mt-1 text-xs font-semibold text-brand-ink">HR replied — your turn</p>}
                </div>
                <StatusPill status={q.status === "open" ? "pending" : "approved"} />
              </Link>
            ))}
          </div>
        )}
      </Panel>
    </div>
    );
}