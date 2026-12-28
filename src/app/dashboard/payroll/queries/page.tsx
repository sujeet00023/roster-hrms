import Link from "next/link";
import { notFound } from "next/navigation";
import { listAllQueries } from "@/lib/payslipQueries";
import { formatDay } from "@/lib/format";
import { Avatar } from "@/components/Avatar";
import { PageHeader } from "@/components/PageHeader";
import { requireSession } from "@/lib/auth";

export const metadata = {title: "Salary Queries" };

export default async function QueriesInboxPage({searchParams }: {searchParams: Promise <{status?: string}> }) {
    const session = await requireSession();
    const {status} = await searchParams;
    const view = status === "resolved" ? "resolved" : "open";

    const [rows, openRows] = await Promise.all([listAllQueries(session.employeeId, view), listAllQueries(session.employeeId,  "open")]);
    if(!rows || !openRows) notFound();

    const tab = (value: "open" | "resolved", label: string, count?: number) => (
        <Link
      href={`/dashboard/payroll/queries?status=${value}`}
      className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${view === value ? "bg-brand-soft text-brand-ink" : "text-ink-2 hover:bg-surface-2"}`}
    >
      {label}
      {count !== undefined && count > 0 && <span className="ml-2 rounded-full bg-brand px-1.5 py-0.5 text-[11px] font-bold text-white">{count}</span>}
    </Link>
    );

    return (
        <div className="flex flex-col gap-5 sm:gap-6">
      <PageHeader
        title="Salary queries"
        subtitle="Questions employees have raised about their payslips. Your own queries aren't shown here; another HR person needs to answer those."
      />
      <div className="flex gap-1">
        {tab("open", "Open", openRows.length)}
        {tab("resolved", "Resolved")}
      </div>

      {rows.length === 0 ? (
        <div className="card p-10 text-center text-sm text-ink-2">{view === "open" ? "Nothing waiting. You're all caught up." : "No resolved queries yet."}</div>
      ) : (
        <div className="card divide-y divide-line overflow-hidden">
          {rows.map((q) => (
            <Link key={q.id} href={`/dashboard/queries/${q.id}`} className="flex items-start gap-3.5 px-5 py-4 transition hover:bg-surface-2 sm:px-6">
              <Avatar name={q.employee?.name ?? "?"} size="md" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  <p className="text-sm font-semibold">{q.employee?.name ?? "Former employee"}</p>
                  <p className="font-mono text-xs text-ink-3">#{String(q.ticketNo).padStart(4, "0")}</p>
                </div>
                <p className="text-xs text-ink-3">
                  {q.lineLabel} · {q.monthLabel}
                  {q.isEstimate ? " (estimate)" : ""}
                </p>
                <p className="mt-1 truncate text-sm text-ink-2">{q.preview}</p>
              </div>
              <div className="text-right text-xs text-ink-3">
                <p>{formatDay(q.updatedAt, { day: "numeric", month: "short" })}</p>
                {view === "open" && (
                  <p className={`mt-1 font-semibold ${q.waitingOn === "hr" ? "text-watch" : "text-ink-3"}`}>
                    {q.waitingOn === "hr" ? "Needs a reply" : "Awaiting employee"}
                  </p>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
    )
    
}