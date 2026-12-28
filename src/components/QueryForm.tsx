"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { IconAlert } from "./Icons";

export function QueryForm({
    month,
    lines,
    maxLength,
}: {
    month: string;
    lines: Array<{value: string; label: string }>;
    maxLength: number;
}){
    const router = useRouter();
    const [line, setLine] = useState(lines[0]?.value ?? "");
    const [message, setMessage] = useState("");
    const [pending, setPending]  = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function handleSubmit(e: FormEvent) {
        e.preventDefault();
        setPending(true);
        setError(null);
        const res = await fetch("/api/payslip-queries", {
            method: "POST",
            headers: {"Content-Type": "application/json" },
            body: JSON.stringify({month, line, message }),

        });
        const data = await res.json().catch(() => ({}));
        if(!res.ok) {
            setError(data.error ?? "Could not raise that query.");
            setPending(false);
            return;
        }
        router.push(`/dashboard/queries/${data.id}`);
        router.refresh();
    }

    return (
        <form onSubmit={handleSubmit} className="card flex flex-col gap-5 p-5 sm:p-7">
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-ink-2">What is this about?</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {lines.map((l) => (
            <label key={l.value} className="cursor-pointer">
              <input type="radio" name="line" value={l.value} checked={line === l.value} onChange={() => setLine(l.value)} className="peer sr-only" />
              <span className="block h-full rounded-xl border border-line-2 px-3 py-2.5 text-center text-sm font-semibold text-ink-2 transition peer-checked:border-brand peer-checked:bg-brand-soft peer-checked:text-brand-ink peer-focus-visible:ring-2 peer-focus-visible:ring-brand">
                {l.label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink-2">What looks wrong?</span>
        <textarea
          required
          rows={5}
          minLength={2}
          maxLength={maxLength}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="e.g. I was on approved leave on 9 and 10 September but two days are marked unpaid."
          className="input resize-y"
        />
        <span className="text-right text-xs text-ink-3">
          {message.length}/{maxLength}
        </span>
      </label>

      {error && (
        <p role="alert" className="animate-pop flex items-start gap-2.5 rounded-xl bg-away-soft px-4 py-3 text-sm text-away">
          <IconAlert className="mt-0.5 h-4 w-4 flex-none" />
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className="btn btn-primary">
          {pending ? "Sending…" : "Send to HR"}
        </button>
        <Link href="/dashboard/payslip" className="btn btn-ghost">
          Cancel
        </Link>
      </div>
    </form>
    )
}