"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { IconAlert } from "./Icons";

const REASONS = [
    {value: "resignation", label: "Resignation", text: "They are leaving by choice and serve a notice period."},
    {value: "termination", label: "Termination", text: "The company ended their employment.No notice recovery applies. "},
    {value: "end_of_contract", label: "End of contract", text: "A fixed term is finishing. No notice recovery applies."},
    {value: "other", label: "other", text: "Anything else, such as retirement. No notice recovery applies."},

] as const;

type Reason = (typeof REASONS)[number]["value"];

export function OffboardStartForm({
    people,
    today,
    defaultLastDay,
    initialEmployeeId = "",

}:{
    people: Array<{id: string; name: string; title: string; department: string }>;
    today: string;
    defaultLastDay: string;
    initialEmployeeId?: string;
}) {
    const router = useRouter();
    const [employeeId, setEmployeeId] = useState(initialEmployeeId);
    const [reason, setReason] = useState<Reason>("resignation");
    const [noticeGivenOn, setNoticeGivenOn] = useState(today);
    const [lastWorkingDay, setLastWorkingDay] = useState(defaultLastDay);
    const [noticeWaived, setNoticeWaived ] = useState(false);
    const [cutAccessNow, setCutAccessNow] = useState(false);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<{message: string; details: string[]} | null>(null);

      async function handleSubmit(e: FormEvent) {
            e.preventDefault();
            setPending(true);
            setError(null);
          
            const res = await fetch("/api/offboarding", {
                method: "POST",
                headers: {"Content-Type": "application/json" },
                body: JSON.stringify({
                    employeeId,
                    reason,
        // Only resignations have a notice date; for everything else notice is "given" on the last day.
                    noticeGivenOn: reason === "resignation" ? noticeGivenOn: lastWorkingDay,
                    lastWorkingDay,
                    noticeWaived: reason === "resignation" ? noticeWaived : false,
                    cutAccessNow,
                }),

            });
            const data = await res.json().catch(() => ({}));

            if(!res.ok) {
                setError({message: data.error ?? "Could not start offboarding.", details: data.details ?? [] });
                setPending(false);
                return;
            }
            router.push(`/dashboard/offboarding/${data.id}`);
            router.refresh();   
        }

        return (
            <form onSubmit={handleSubmit} className="card flex flex-col gap-5 p-5 sm:p-7">
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink-2">Who is leaving?</span>
        <select required value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} className="input">
          <option value="">Choose a person…</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} — {p.title}, {p.department}
            </option>
          ))}
        </select>
      </label>

      <fieldset>
        <legend className="mb-2 text-sm font-medium text-ink-2">Reason</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {REASONS.map((r) => (
            <label key={r.value} className="cursor-pointer">
              <input type="radio" name="reason" value={r.value} checked={reason === r.value} onChange={() => setReason(r.value)} className="peer sr-only" />
              <span className="block h-full rounded-xl border border-line-2 p-4 transition peer-checked:border-brand peer-checked:bg-brand-soft peer-focus-visible:ring-2 peer-focus-visible:ring-brand">
                <span className="block text-sm font-semibold">{r.label}</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-ink-2">{r.text}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        {reason === "resignation" && (
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-ink-2">Notice given on</span>
            <input type="date" required value={noticeGivenOn} onChange={(e) => setNoticeGivenOn(e.target.value)} className="input" />
          </label>
        )}
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-ink-2">Last working day</span>
          <input type="date" required value={lastWorkingDay} onChange={(e) => setLastWorkingDay(e.target.value)} className="input" />
        </label>
      </div>

      {reason === "resignation" && (
        <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-surface-2 p-4">
          <input type="checkbox" checked={noticeWaived} onChange={(e) => setNoticeWaived(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--brand)]" />
          <span>
            <span className="block text-sm font-semibold">Waive the notice-period recovery</span>
            <span className="mt-0.5 block text-xs leading-relaxed text-ink-2">If they leave before serving the full notice, nothing is deducted from their settlement.</span>
          </span>
        </label>
      )}

      <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-surface-2 p-4">
        <input type="checkbox" checked={cutAccessNow} onChange={(e) => setCutAccessNow(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--brand)]" />
        <span>
          <span className="block text-sm font-semibold">Cut their access immediately</span>
          <span className="mt-0.5 block text-xs leading-relaxed text-ink-2">
            Signs them out everywhere right now and blocks sign-in. Otherwise they keep access until you complete the offboarding, which is the usual choice for resignations.
          </span>
        </span>
      </label>

      {error && (
        <div role="alert" className="animate-pop flex items-start gap-2.5 rounded-xl bg-away-soft px-4 py-3 text-sm text-away">
          <IconAlert className="mt-0.5 h-4 w-4 flex-none" />
          <div>
            <p>{error.message}</p>
            {error.details.length > 0 && (
              <ul className="mt-1 list-disc pl-4 text-xs">
                {error.details.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className="btn btn-primary">
          {pending ? "Starting…" : "Start offboarding"}
        </button>
        <Link href="/dashboard/offboarding" className="btn btn-ghost">
          Cancel
        </Link>
      </div>
    </form>
        )
        
    }
