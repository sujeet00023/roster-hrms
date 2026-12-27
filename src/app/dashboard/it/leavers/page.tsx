import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { listLeavers } from "@/lib/offboarding";
import { Avatar } from "@/components/Avatar";
import { PageHeader } from "@/components/PageHeader";
import { formatDay } from "@/lib/format";

export const metadata = {title: "Leavers" };

export default async function LeaversPage() {
    const session = await requireSession();
    const leavers = await listLeavers(session.employeeId);
    if(!leavers) notFound();

    return (
        <div className="flex flex-col gap-5 sm:gap-6">
      <PageHeader
        title="Leavers"
        subtitle="Who is leaving, when, and what IT needs to do. You see dates, devices and your own steps. Reasons and pay stay with HR."
        action={
          <Link href="/dashboard/it/devices" className="btn btn-secondary">
            Devices
          </Link>
        }
      />

      {leavers.length === 0 ? (
        <div className="card p-10 text-center text-sm text-ink-2">Nobody is leaving right now.</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {leavers.map((l) => (
            <Link key={l.caseId} href={`/dashboard/offboarding/${l.caseId}`} className="card flex flex-col gap-3 p-5 transition hover:border-brand">
              <div className="flex items-center gap-3.5">
                <Avatar name={l.name} size="lg" />
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-semibold">{l.name}</p>
                  <p className="truncate text-xs text-ink-3">
                    {l.title} · {l.department}
                  </p>
                </div>
              </div>
              <p className="text-sm text-ink-2">
                Last day <span className="font-semibold text-ink">{formatDay(l.lastWorkingDay, { weekday: "short", day: "numeric", month: "short" })}</span>
              </p>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className={`rounded-full px-2.5 py-1 font-semibold ${l.devicesToCollect > 0 ? "bg-watch-soft text-watch" : "bg-present-soft text-present"}`}>
                  {l.devicesToCollect > 0 ? `${l.devicesToCollect} device${l.devicesToCollect === 1 ? "" : "s"} to collect` : "All devices returned"}
                </span>
                <span className="text-ink-3">
                  {l.itDone}/{l.itTotal} IT steps done
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
    );
}