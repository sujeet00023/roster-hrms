import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { formatDay } from "@/lib/format";
import { getCaseView } from "@/lib/offboarding";
import type { TaskOwner } from "@/lib/offboardingRules";
import { formatINR } from "@/lib/payroll";
import { NOTICE_PERIOD_DAYS, type SettlementBreakdown } from "@/lib/settlement";
import { localDayStart } from "@/lib/time";
import { ApproveSettlement, CompleteOrCancel, DatesForm, ReassignReports, TaskButton } from "@/components/CaseActions";
import { Avatar } from "@/components/Avatar";
import { IconCheck, IconClock, IconInfo, IconLaptop } from "@/components/Icons";
import { Panel } from "@/components/Panel";
import { StatusPill } from "@/components/StatusPil";
import { TONES, type Tone } from "@/components/tones";
import { title } from "process";

export const metadata = {title: "Offboarding" };
const DAY_MS = 86400000;
const OWNER: Record<TaskOwner, {label: string; tone: Tone }> = {
    hr: {label: "HR", tone: "brand"},
    manager: {label: "Manager", tone: "leave"},
    it: {label: "IT", tone: "watch" },

};
const REASON_LABEL = {resignation: "Resignation", termination: "Termination", end_of_contract: "End of contract", other: "Other"} as const;

function Line({ label, value, tone = "plain", strong = false }: {label: string; value: string; tone?: "plain" | "minus" | "plus" | "good" | "bad"; strong?: boolean }){
    const color = tone === "minus" ? "text-away" : tone === "plus" || tone === "good" ? "text-present" : tone === "bad" ? "text-away" : "text-ink";

    return (
        <div className={`flex items-center justify-between gap-4 px-5 py-3 sm:px-6 ${tone === "good" ? "bg-present-soft" : tone === "bad" ? "bg-away-soft" : ""}`}>
      <span className={`text-sm ${strong || tone === "good" || tone === "bad" ? "font-bold" : "text-ink-2"} ${tone === "good" ? "text-present" : tone === "bad" ? "text-away" : ""}`}>{label}</span>
      <span className={`text-sm ${strong || tone === "good" || tone === "bad" ? "font-extrabold" : "font-semibold"} ${color}`}>{value}</span>
    </div>
    );
}

function SettlementLines({ s }: {s: SettlementBreakdown }) {
    return(
         <div className="divide-y divide-line">
      <Line label="Gross salary (full month)" value={formatINR(s.gross)} />
      {s.exitDeduction > 0 && <Line label={`Days after the last working day (${s.postExitDays})`} value={`− ${formatINR(s.exitDeduction)}`} tone="minus" />}
      {s.lopDeduction > 0 && <Line label={`Unpaid days (${s.unpaidDays})`} value={`− ${formatINR(s.lopDeduction)}`} tone="minus" />}
      {s.joiningDeduction > 0 && <Line label={`Before they joined (${s.preJoinDays} days)`} value={`− ${formatINR(s.joiningDeduction)}`} tone="minus" />}
      <Line label="Final month's pay" value={formatINR(s.earnedGross)} strong />
      <Line label={`Unused earned leave (${s.leaveDays} day${s.leaveDays === 1 ? "" : "s"})`} value={`+ ${formatINR(s.leaveEncashment)}`} tone="plus" />
      {s.noticeRecovery > 0 && <Line label={`Notice shortfall (${s.noticeShortfallDays} of ${NOTICE_PERIOD_DAYS} days)`} value={`− ${formatINR(s.noticeRecovery)}`} tone="minus" />}
      <Line label="Amount due" value={formatINR(s.grossDue)} strong />
      {s.providentFund > 0 && <Line label="Provident fund" value={`− ${formatINR(s.providentFund)}`} tone="minus" />}
      {s.professionalTax > 0 && <Line label="Professional tax" value={`− ${formatINR(s.professionalTax)}`} tone="minus" />}
      {s.tds > 0 && <Line label="Income tax" value={`− ${formatINR(s.tds)}`} tone="minus" />}
      {s.recoverable > 0 ? <Line label="Owed back to the company" value={formatINR(s.recoverable)} tone="bad" /> : <Line label="Paid out" value={formatINR(s.net)} tone="good" />}
    </div>
    );
}

export default async function offboardingCasePage({params}: {params: Promise<{id: string }>}) {
    const session = await requireSession();
    const {id} = await params;

    const view = await getCaseView(session.employeeId, id);
    if(!view) notFound();

    const {roles, employee, hr } = view;
    const open = view.status === "in_progress";
    const todayMs = localDayStart().getTime();
    const lwdMs = new Date(view.lastWorkingDay).getTime();
    const diff = Math.round((lwdMs - todayMs ) / DAY_MS);
    const when = diff > 0 ? `in ${diff} day${diff === 1 ? "": "s"}`: diff === 0 ? "today" :`${-diff} day${diff === -1 ? "" : "s"} ago`;

    const canAct  = (owner: TaskOwner) => (owner === "hr" ? roles.hr : owner === "manager" ? roles.manager || roles.hr : roles.it);
    const done = view.tasks.filter((t) => t.done).length;

    return (
          <div className="flex flex-col gap-5 sm:gap-6">
      <section className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:p-7">
        <Avatar name={employee.name} size="xl" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">{employee.name}</h1>
            <StatusPill status={view.status} />
          </div>
          <p className="mt-1 text-sm text-ink-2">
            {employee.title} · {employee.department}
          </p>
          <p className="mt-2 text-sm">
            Last working day <span className="font-semibold">{formatDay(view.lastWorkingDay, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</span>
            {open && <span className="text-ink-3"> ({when})</span>}
          </p>
        </div>
        <div className="text-left sm:text-right">
          <p className="font-display text-3xl font-extrabold">
            {done}/{view.tasks.length}
          </p>
          <p className="text-xs text-ink-3">{roles.hr ? "steps done" : "of your steps done"}</p>
        </div>
      </section>

      {!roles.hr && (
        <p className="flex items-start gap-2.5 rounded-2xl bg-surface-2 px-4 py-3.5 text-sm leading-relaxed text-ink-2">
          <IconInfo className="mt-0.5 h-4 w-4 flex-none text-ink-3" />
          <span>You&apos;re seeing the parts of this that are yours. The reason for leaving and anything about pay stays with HR.</span>
        </p>
      )}

      <Panel title="Checklist" note={roles.hr ? "Steps marked automatic complete themselves when the real-world condition is met" : undefined}>
        <div className="mt-2 divide-y divide-line">
          {view.tasks.map((t) => (
            <div key={t.key} className="flex items-start gap-3.5 px-5 py-4 sm:px-6">
              <span className={`mt-0.5 grid h-9 w-9 flex-none place-items-center rounded-xl ${t.done ? TONES.present : TONES.neutral}`}>
                {t.done ? <IconCheck className="h-5 w-5" /> : <IconClock className="h-5 w-5" />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <p className={`text-sm font-semibold ${t.done ? "text-ink-2" : ""}`}>{t.title}</p>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${TONES[OWNER[t.owner].tone]}`}>{OWNER[t.owner].label}</span>
                  {t.kind === "verified" && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-ink-3">Automatic</span>}
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-ink-3">{t.help}</p>
                {t.done && t.doneAt && <p className="mt-1 text-xs text-present">Done {formatDay(t.doneAt)}</p>}
                {open && !t.done && t.kind === "manual" && canAct(t.owner) && <TaskButton caseId={view.id} taskKey={t.key} />}
              </div>
            </div>
          ))}
        </div>
      </Panel>

      {view.devices && (
        <Panel title="Devices" note={view.devices.length === 0 ? "All returned" : `${view.devices.length} still assigned`}>
          {view.devices.length === 0 ? (
            <p className="px-5 pb-6 pt-3 text-sm text-ink-2 sm:px-6">Nothing is assigned to them.</p>
          ) : (
            <div className="mt-2 divide-y divide-line">
              {view.devices.map((d) => (
                <div key={d.assetTag} className="flex items-center gap-3.5 px-5 py-3.5 sm:px-6">
                  <span className="grid h-10 w-10 flex-none place-items-center rounded-xl bg-watch-soft text-watch">
                    <IconLaptop className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{d.deviceModel}</p>
                    <p className="font-mono text-xs text-ink-3">{d.assetTag}</p>
                  </div>
                </div>
              ))}
              {roles.it && (
                <div className="px-5 py-3.5 sm:px-6">
                  <Link href="/dashboard/it/devices" className="text-sm font-semibold text-brand-ink hover:underline">
                    Open devices to take them back
                  </Link>
                </div>
              )}
            </div>
          )}
        </Panel>
      )}

      {hr && (
        <>
          {open && hr.directReports.length > 0 && (
            <Panel title="Their direct reports" note={`${hr.directReports.length} ${hr.directReports.length === 1 ? "person" : "people"}`}>
              <ReassignReports caseId={view.id} options={hr.reassignOptions} names={hr.directReports.map((r) => r.name)} />
            </Panel>
          )}

          {hr.settlement && (
            <Panel title="Final settlement" note={hr.settlement.isEstimate ? "Estimate until the last working day has passed" : hr.settlement.approved && !hr.settlement.stale ? "Approved" : "Ready to approve"}>
              {hr.settlement.isEstimate && (
                <p className="mx-5 mt-3 flex items-start gap-2.5 rounded-xl bg-watch-soft px-4 py-3 text-sm leading-relaxed text-watch sm:mx-6">
                  <IconInfo className="mt-0.5 h-4 w-4 flex-none" />
                  <span>This is an estimate: days that haven&apos;t happened yet can&apos;t be judged. It can be approved once the last working day has passed.</span>
                </p>
              )}
              <div className="mt-3">
                <SettlementLines s={hr.settlement.live} />
              </div>
              <p className="px-5 pt-3 text-xs leading-relaxed text-ink-3 sm:px-6">
                Deductions are illustrative placeholders, not statutory-compliant. Unused <em>earned</em> leave is paid at the day rate; casual and sick leave lapse. A {NOTICE_PERIOD_DAYS}-day notice period applies to resignations.
              </p>
              {open && (
                <div className="mt-3">
                  <ApproveSettlement caseId={view.id} canApprove={!hr.settlement.isEstimate} approved={hr.settlement.approved} stale={hr.settlement.stale} />
                </div>
              )}
            </Panel>
          )}

          <Panel title="Details">
            <dl className="mt-2 divide-y divide-line text-sm">
              <div className="flex justify-between gap-4 px-5 py-3 sm:px-6">
                <dt className="text-ink-2">Reason</dt>
                <dd className="font-semibold">{REASON_LABEL[hr.reason]}</dd>
              </div>
              {hr.reason === "resignation" && (
                <>
                  <div className="flex justify-between gap-4 px-5 py-3 sm:px-6">
                    <dt className="text-ink-2">Notice given</dt>
                    <dd className="font-semibold">{formatDay(hr.noticeGivenOn, { day: "numeric", month: "short", year: "numeric" })}</dd>
                  </div>
                  <div className="flex justify-between gap-4 px-5 py-3 sm:px-6">
                    <dt className="text-ink-2">Notice recovery</dt>
                    <dd className="font-semibold">{hr.noticeWaived ? "Waived" : "Applies if the notice is short"}</dd>
                  </div>
                </>
              )}
              <div className="flex justify-between gap-4 px-5 py-3 sm:px-6">
                <dt className="text-ink-2">Access</dt>
                <dd className="font-semibold">{view.status === "completed" ? "Disabled" : hr.accessCut ? "Cut immediately" : "Active until completion"}</dd>
              </div>
            </dl>
            {open && (
              <div className="border-t border-line pt-3">
                <DatesForm
                  caseId={view.id}
                  isResignation={hr.reason === "resignation"}
                  initial={{
                    lastWorkingDay: new Date(view.lastWorkingDay).toISOString().slice(0, 10),
                    noticeGivenOn: new Date(hr.noticeGivenOn).toISOString().slice(0, 10),
                    noticeWaived: hr.noticeWaived,
                  }}
                />
              </div>
            )}
          </Panel>

          {open && (
            <Panel title="Finish">
              <CompleteOrCancel caseId={view.id} name={employee.name} />
            </Panel>
          )}
        </>
      )}

      {view.status === "completed" && (
        <p className="flex items-center gap-2.5 rounded-2xl bg-present-soft px-4 py-3.5 text-sm font-semibold text-present">
          <IconCheck className="h-4 w-4" />
          Completed{view.completedAt ? ` on ${formatDay(view.completedAt, { day: "numeric", month: "long", year: "numeric" })}` : ""}. Their account is disabled.
        </p>
      )}
    </div>
    );
    
}