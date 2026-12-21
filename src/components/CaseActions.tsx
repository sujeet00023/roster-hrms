"use client";
import { useRouter } from "next/navigation";
import { IconAlert, IconCheck } from "./Icons";
import { FormEvent, useState } from "react";

interface ActionResult {
    ok: boolean;
    data: {error?: string; details?: string[]; moved?: number };

}

async function send(caseId: string, body: Record<string, unknown>): Promise<ActionResult> {
    const res = await fetch(`/api/offboarding/${caseId}` , {
        method: "POST",
        headers: {"Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    return {ok: res.ok, data: await res.json().catch(() => ({}))};
}

function ErrorBox({message, details }: {message: string; details?: string[] }) {
    return (
         <div role="alert" className="animate-pop flex items-start gap-2.5 rounded-xl bg-away-soft px-4 py-3 text-sm text-away">
      <IconAlert className="mt-0.5 h-4 w-4 flex-none" />
      <div>
        <p>{message}</p>
        {details && details.length > 0 && (
          <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-xs">
            {details.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
    );
}

export function TaskButton({ caseId, taskKey }: {caseId: string; taskKey: string }) {
    const router = useRouter();
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function run(){
        setPending(true);
        setError(null);
        const r = await send(caseId, {type: "complete_task", key: taskKey });
        setPending(false);
        if(!r.ok) {
            setError(r.data.error ?? "Could not record that. ");
            return;
        }
        router.refresh();
    }

    return (
         <div className="mt-2.5">
      <button onClick={run} disabled={pending} className="btn btn-secondary !px-3.5 !py-1.5 text-xs">
        {pending ? "Saving…" : "Mark as done"}
      </button>
      {error && <p className="mt-2 text-xs text-away">{error}</p>}
    </div>
    );
}

export function ReassignReports({
    caseId,
    options,
    names,
}:{
    caseId: string;
    options: Array<{id: string; name: string; title: string; suggested: boolean }>;
    names: string[];
}) {
    const router = useRouter();
    const [newManagerId, setNewManagerId ] = useState(options.find((o) => o.suggested)?.id ?? "");
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [moved, setMoved] = useState<number | null>(null);

    async function run(e:FormEvent) {
        e.preventDefault();
        setPending(true);
        setError(null);
        const r = await send(caseId, {type: "reassign_reports", newManagerId });
        setPending(false);
        if(!r.ok) {
            setError(r.data.error ?? "Could not move them. ");
            return;
        }
        setMoved(r.data.moved ?? 0);
        router.refresh();
    }

    return(
        <form onSubmit={run} className="flex flex-col gap-3 p-5 pt-3 sm:px-6">
      <p className="text-sm leading-relaxed text-ink-2">
        {names.join(", ")} {names.length === 1 ? "reports" : "report"} to them. Everyone moves to the manager you pick; approvals and the team view follow immediately.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <select required value={newManagerId} onChange={(e) => setNewManagerId(e.target.value)} aria-label="New manager" className="input sm:flex-1">
          <option value="">Choose the new manager…</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name} — {o.title}
              {o.suggested ? " (their manager)" : ""}
            </option>
          ))}
        </select>
        <button type="submit" disabled={pending || !newManagerId} className="btn btn-primary">
          {pending ? "Moving…" : "Move everyone"}
        </button>
      </div>
      {moved !== null && (
        <p role="status" className="flex items-center gap-2 text-sm text-present">
          <IconCheck className="h-4 w-4" /> Moved {moved} {moved === 1 ? "person" : "people"}.
        </p>
      )}
      {error && <ErrorBox message={error} />}
    </form>
    );
}

    export function ApproveSettlement({
        caseId,
        canApprove,
        approved,
        stale,
    }: {
        caseId: string;
        canApprove: boolean;
        approved: boolean;
        stale: boolean;
    }){
        const router = useRouter();
        const [pending, setPending] = useState(false);
        const [error, setError] = useState<string | null>(null);

        async function run() {
            setPending(true);
            setError(null);
            const r = await send(caseId, {type: "approve_settlement" });
            setPending(false);
            if(!r.ok) {
                setError(r.data.error ?? "Could not approve.");
                return;
            }
            router.refresh();
        }

        if(approved && !stale) {
            return(
                <p className="flex items-center gap-2 px-5 pb-5 text-sm font-semibold text-present sm:px-6">
        <IconCheck className="h-4 w-4" /> Approved. These are the figures that will be paid.
      </p>
            );
        }

    return(
        <div className="flex flex-col gap-3 px-5 pb-5 sm:px-6">
      {stale && (
        <p className="rounded-xl bg-watch-soft px-4 py-3 text-sm leading-relaxed text-watch">
          The figures have changed since you approved them (for example, attendance or leave was updated). Check the numbers above and approve again.
        </p>
      )}
      <div>
        <button onClick={run} disabled={pending || !canApprove} className="btn btn-primary">
          {pending ? "Approving…" : stale ? "Approve again" : "Approve settlement"}
        </button>
        {!canApprove && <p className="mt-2 text-xs text-ink-3">Available once the last working day has passed.</p>}
      </div>
      {error && <ErrorBox message={error} />}
    </div>
    );
}

export function DatesForm({
    caseId,
    isResignation,
    initial,
}:{
    caseId: string;
    isResignation: boolean;
    initial: {lastWorkingDay: string; noticeGivenOn: string; noticeWaived: boolean };
}) {
    const router = useRouter();
    const [lastWorkingDay, setLastWorkingDay] = useState(initial.lastWorkingDay);
    const [noticeGivenOn, setNoticeGivenOn] = useState(initial.noticeGivenOn);
    const [noticeWaived, setNoticeWaived] = useState(initial.noticeWaived);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [saved, setSaved] = useState(false);

    async function run(e: FormEvent) {
      e.preventDefault();
      setPending(true);
      setError(null);
      setSaved(false);
      const r = await send(caseId, {
        type: "update_dates",
        lastWorkingDay,
        noticeGivenOn: isResignation ? noticeGivenOn : lastWorkingDay,
        noticeWaived: isResignation ? noticeWaived : false, 
      });
      setPending(false);
      if(!r.ok) {
        setError(r.data.error ?? "Could not save. ");
        return;
      }
      setSaved(true);
      router.refresh();
    }
  return (
    <form onSubmit={run} className="flex flex-col gap-3 p-5 pt-3 sm:px-6">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-ink-2">Last working day</span>
          <input type="date" required value={lastWorkingDay} onChange={(e) => setLastWorkingDay(e.target.value)} className="input" />
        </label>
        {isResignation && (
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-ink-2">Notice given on</span>
            <input type="date" required value={noticeGivenOn} onChange={(e) => setNoticeGivenOn(e.target.value)} className="input" />
          </label>
        )}
      </div>
      {isResignation && (
        <label className="flex cursor-pointer items-center gap-2.5 text-sm">
          <input type="checkbox" checked={noticeWaived} onChange={(e) => setNoticeWaived(e.target.checked)} className="h-4 w-4 accent-[var(--brand)]" />
          Waive the notice-period recovery
        </label>
      )}
      <p className="text-xs leading-relaxed text-ink-3">Changing dates changes the money, so an approved settlement has to be approved again.</p>
      <div>
        <button type="submit" disabled={pending} className="btn btn-secondary">
          {pending ? "Saving…" : "Save dates"}
        </button>
      </div>
      {saved && <p role="status" className="text-sm text-present">Saved.</p>}
      {error && <ErrorBox message={error} />}
    </form>
  );

}

export function CompleteOrCancel({ caseId, name }: {caseId: string; name: string }) {

  const router = useRouter();
  const [confirming, setConfirming] = useState<"complete" | "cancel" | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{message: string; details: string[]} | null>(null);

  async function run(type: "complete" | "cancel") {
    setPending(true);
    setError(null);
    const r = await send(caseId, {type});
    setPending(false);
    if(!r.ok) {
      setConfirming(null);
      setError({message: r.data.error ?? "Could not do that.", details: r.data.details ?? [] });
      return;

    }
    router.refresh();
  }
  return(
    <div className="flex flex-col gap-3 p-5 pt-3 sm:px-6">
      {!confirming && (
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setConfirming("complete")} className="btn btn-primary">
            Complete offboarding
          </button>
          <button onClick={() => setConfirming("cancel")} className="btn btn-secondary">
            Withdraw (they&apos;re staying)
          </button>
        </div>
      )}

      {confirming && (
        <div className="animate-pop card flex flex-col gap-3 p-4">
          <p className="flex items-start gap-2.5 text-sm leading-relaxed">
            <IconAlert className="mt-0.5 h-4 w-4 flex-none text-watch" />
            <span>
              {confirming === "complete" ? (
                <>
                  Complete the offboarding of <strong>{name}</strong>? Their account is disabled, they are signed out everywhere, and their pending leave requests are cancelled. This can&apos;t be undone.
                </>
              ) : (
                <>
                  Withdraw the offboarding of <strong>{name}</strong>? They go back to being a regular employee, and access that was cut early is restored.
                </>
              )}
            </span>
          </p>
          <div className="flex gap-2">
            <button onClick={() => run(confirming)} disabled={pending} className="btn btn-primary !py-2">
              {pending ? "Working…" : "Yes, continue"}
            </button>
            <button onClick={() => setConfirming(null)} disabled={pending} className="btn btn-secondary !py-2">
              Not yet
            </button>
          </div>
        </div>
      )}

      {error && <ErrorBox message={error.message} details={error.details} />}
    </div>
  )
}