import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { formatDay } from "@/lib/format";
import { listCases } from "@/lib/offboarding";
import { Avatar } from "@/components/Avatar";
import { IconPlus } from "@/components/Icons";
import { PageHeader } from "@/components/PageHeader";
import { Panel } from "@/components/Panel";
import { StatusPill } from "@/components/StatusPil";

export const metadata = {title: "Offboarding"};

export default async function OffboardingPage() {
    const session = await requireSession();
    const cases = await listCases(session.employeeId);
    if(!cases) notFound();

    return (
        <div className="flex flex-col gap-5 sm:gap-6">
      <PageHeader
        title="Offboarding"
        subtitle="One checklist shared by HR, the manager and IT. It can only be completed when every step is genuinely done."
        action={
          <Link href="/dashboard/offboarding/new" className="btn btn-primary">
            <IconPlus className="h-4 w-4" />
            Start offboarding
          </Link>
        }
      />

      <Panel title="In progress" note={`${cases.active.length} ${cases.active.length === 1 ? "person" : "people"} leaving`}>
        {cases.active.length === 0 ? (
          <p className="px-5 pb-6 pt-3 text-sm text-ink-2 sm:px-6">Nobody is being offboarded right now.</p>
        ) : (
          <div className="mt-2 divide-y divide-line">
            {cases.active.map((c) => (
              <Link key={c.id} href={`/dashboard/offboarding/${c.id}`} className="flex items-center gap-3.5 px-5 py-4 transition hover:bg-surface-2 sm:px-6">
                <Avatar name={c.employee.name} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{c.employee.name}</p>
                  <p className="truncate text-xs text-ink-3">
                    {c.employee.title} · last day {formatDay(c.lastWorkingDay, { weekday: "short", day: "numeric", month: "short" })}
                  </p>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
                    <div className="h-full rounded-full" style={{ width: `${c.total ? (c.done / c.total) * 100 : 0}%`, backgroundImage: "var(--grad)" }} />
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-display text-base font-extrabold">
                    {c.done}/{c.total}
                  </p>
                  <p className="text-xs text-ink-3">steps done</p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </Panel>

      <Panel title="Recently completed">
        {cases.recent.length === 0 ? (
          <p className="px-5 pb-6 pt-3 text-sm text-ink-2 sm:px-6">Nothing completed yet.</p>
        ) : (
          <div className="mt-2 divide-y divide-line">
            {cases.recent.map((c) => (
              <Link key={c.id} href={`/dashboard/offboarding/${c.id}`} className="flex items-center gap-3.5 px-5 py-3.5 transition hover:bg-surface-2 sm:px-6">
                <Avatar name={c.employee.name} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{c.employee.name}</p>
                  <p className="truncate text-xs text-ink-3">
                    {c.employee.department} · left {formatDay(c.lastWorkingDay, { day: "numeric", month: "short", year: "numeric" })}
                  </p>
                </div>
                <StatusPill status="completed" />
              </Link>
            ))}
          </div>
        )}
      </Panel>
    </div>
    )
    
}