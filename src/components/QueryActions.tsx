"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { IconAlert } from "./Icons";

export function QueryActions({
    id,
    mode,
    canResolve,

}:{
    id: string;
    mode: "open" | "resolved";
    canResolve: boolean;
}) {
    const router = useRouter();
    const [message, setMessage] = useState("");
    const [pending, setPending] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    async function send(type: "reply" | "resolve" | "reopen" ) {
        setPending(type);
        setError(null);
        const res = await fetch(`/api/payslip-queries/${id}`, {
            method: "POST",
            headers: {"Content-Type": "application/json" },
            body: JSON.stringify({ type, message }),
        });
        const data = await res.json().catch(() => ({}));
        setPending(null);
        if(!res.ok) {
            setError(data.error ?? "Could not save that.");
            return;
        }
        setMessage("");
        router.refresh();
    }
    const busy = pending !== null;

    return(
         <div className="flex flex-col gap-3 p-5 pt-3 sm:px-6">
      <textarea
        rows={4}
        maxLength={1000}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        aria-label="Your message"
        placeholder={mode === "resolved" ? "Tell HR why this still isn't right…" : canResolve ? "Write a reply, or a closing note to resolve it…" : "Add more detail or reply to HR…"}
        className="input resize-y"
      />
      <div className="flex flex-wrap gap-2">
        {mode === "open" && (
          <button onClick={() => send("reply")} disabled={busy || message.trim().length < 2} className="btn btn-secondary">
            {pending === "reply" ? "Sending…" : "Send reply"}
          </button>
        )}
        {mode === "open" && canResolve && (
          <button onClick={() => send("resolve")} disabled={busy || message.trim().length < 2} className="btn btn-primary">
            {pending === "resolve" ? "Resolving…" : "Send & resolve"}
          </button>
        )}
        {mode === "resolved" && (
          <button onClick={() => send("reopen")} disabled={busy || message.trim().length < 2} className="btn btn-primary">
            {pending === "reopen" ? "Reopening…" : "Reopen this query"}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="animate-pop flex items-start gap-2.5 rounded-xl bg-away-soft px-4 py-3 text-sm text-away">
          <IconAlert className="mt-0.5 h-4 w-4 flex-none" />
          {error}
        </p>
      )}
    </div>
    )
}