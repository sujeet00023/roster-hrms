import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { listAccounts } from "@/lib/itAdmin";
import { APP_TIMEZONE } from "@/lib/time";
import { AccountAction } from "@/lib/itAdmin";
import { Avatar } from "@/components/Avatar";
import { PageHeader } from "@/components/PageHeader";
import { TONES, type Tone } from "@/components/tones";
import { AccountActions } from "@/components/AccountActions";

export const metadata = {title: "Accounts" };

function Badge({ tone, children }: {tone: Tone; children: React.ReactNode }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${TONES[tone]}`}>{children}</span>;
}

export default async function AccountPage({searchParams }: {searchParams: Promise<{q?: string }>}) {
    const session = await requireSession();
    const {q = ""} = await searchParams;

    const accounts = await listAccounts(session.employeeId, q);
    if(!accounts) notFound();

    const when = (d: Date) => 
        new Date(d).toLocaleDateString("en-IN", {day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone:APP_TIMEZONE });

    return (
        <div className="flex flex-col gap-5 sm:gap-6">
      <PageHeader
        title="Accounts"
        subtitle="Sign-in access for everyone. You can reset passwords, unlock, sign people out and disable accounts. Pay, time off and performance aren't visible to IT."
        action={
          <Link href="/dashboard/it/devices" className="btn btn-secondary">
            Devices
          </Link>
        }
      />

      <form method="get" className="card flex gap-2 p-3 sm:p-4">
        <input type="search" name="q" defaultValue={q} placeholder="Search by name, email or department" aria-label="Search accounts" className="input flex-1" />
        <button type="submit" className="btn btn-primary">
          Search
        </button>
        {q && (
          <Link href="/dashboard/it" className="btn btn-secondary">
            Clear
          </Link>
        )}
      </form>

      {accounts.length === 0 ? (
        <div className="card p-10 text-center text-sm text-ink-2">No accounts match that.</div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {accounts.map((a) => {
            const left = a.employment === "terminated";
            return (
              <article key={a.id} className="card p-5">
                <div className="flex items-start gap-3.5">
                  <Avatar name={a.name} size="lg" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold">
                      {a.name}
                      {a.isSelf && <span className="ml-2 text-xs font-medium text-ink-3">(you)</span>}
                    </p>
                    <p className="truncate text-xs text-ink-3">{a.email}</p>
                    <p className="truncate text-xs text-ink-3">
                      {a.title} · {a.department}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {left ? <Badge tone="neutral">Left the company</Badge> : a.disabled ? <Badge tone="away">Disabled</Badge> : a.locked ? <Badge tone="watch">Locked until {when(a.lockedUntil!)}</Badge> : <Badge tone="present">Active</Badge>}
                  {a.mustChangePassword && <Badge tone="brand">Temporary password</Badge>}
                  <span className="text-xs text-ink-3">{a.lastLoginAt ? `Last signed in ${when(a.lastLoginAt)}` : "Never signed in"}</span>
                </div>

                <AccountActions id={a.id} name={a.name} disabled={a.disabled} locked={a.locked} isSelf={a.isSelf} resetBlocked={a.resetBlocked} left={left} />
              </article>
            );
          })}
        </div>
      )}
    </div>
    );
}