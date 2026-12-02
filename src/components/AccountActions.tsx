"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { IconAlert } from "./Icons";

type Action = "reset_password" | "unlock" | "disable" | "enable" | "revoke_sessions";

const CONFIRM: Partial<Record<Action, string>> = {
    reset_password: "Rest this password? They'll be signed out out everywhere and must choose a new one",
    disable: "Disable this account ? They'll be signed out immediately and can't sign in until it's re-enabled",
    revoke_sessions: "Sign this person out of every device?",
};

export function AccountActions({
    id,
    name,
    disabled,
    locked,
    isSelf,
    resetBlocked,
    left,
}: {
    id: string;
    name: string;
    disabled: boolean;
    locked: boolean;
    isSelf: boolean;
    resetBlocked: boolean;
    left: boolean;
}) {
    const router = useRouter();
    const [confirming, setConfirming] = useState<Action | null>(null);
    const [pending, setPending] = useState<Action | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [temp, setTemp] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);

    async function run(action: Action) {
        setPending(action);
        setError(null);
        const res = await fetch(`/api/it/accounts/${id}`, {
            method: "POST",
            headers: {"Content-Type": "application/json" },
            body: JSON.stringify({action }),
        });
        const data = await res.json().catch(() => ({}));
        setPending(null);
        setConfirming(null);

        if(!res.ok) {
            setError(data.error ?? "Could not complete that action. ");
            return;
        }
        if(data.tempPassword) setTemp(data.tempPassword);
        router.refresh();
    }

    function ask(action: Action) {
        if(CONFIRM[action]) setConfirming(action);
        else run(action);
    }

    async function copy(text:string) {
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        }catch {
      // The password stays on screen to copy by hand.

        }
    }

    const btn = "btn btn-secondary !px-3 !py-1.5 text-xs";

    return (
        <div className="mt-3 flex flex-col gap-2.5">
      <div className="flex flex-wrap gap-2">
        {!isSelf && !left && (
          <button onClick={() => ask("reset_password")} disabled={pending !== null || resetBlocked} title={resetBlocked ? "This account holds broader access than you do" : undefined} className={btn}>
            Reset password
          </button>
        )}
        {locked && (
          <button onClick={() => ask("unlock")} disabled={pending !== null} className={btn}>
            Unlock
          </button>
        )}
        <button onClick={() => ask("revoke_sessions")} disabled={pending !== null} className={btn}>
          Sign out everywhere
        </button>
        {!isSelf &&
          (disabled ? (
            <button onClick={() => ask("enable")} disabled={pending !== null} className={btn}>
              Re-enable
            </button>
          ) : (
            <button onClick={() => ask("disable")} disabled={pending !== null} className={`${btn} !text-away`}>
              Disable
            </button>
          ))}
      </div>

      {resetBlocked && !isSelf && !left && (
        <p className="text-xs leading-relaxed text-ink-3">
          {name.split(" ")[0]} holds broader access than IT does, so their password can&apos;t be reset from here. You can still disable the account or sign them out if it&apos;s compromised.
        </p>
      )}

      {confirming && (
        <div className="animate-pop card flex flex-col gap-3 p-4">
          <p className="flex items-start gap-2.5 text-sm leading-relaxed">
            <IconAlert className="mt-0.5 h-4 w-4 flex-none text-watch" />
            <span>{CONFIRM[confirming]}</span>
          </p>
          <div className="flex gap-2">
            <button onClick={() => run(confirming)} disabled={pending !== null} className="btn btn-primary !py-2">
              {pending ? "Working…" : "Yes, continue"}
            </button>
            <button onClick={() => setConfirming(null)} disabled={pending !== null} className="btn btn-secondary !py-2">
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="animate-pop rounded-xl bg-away-soft px-3.5 py-2.5 text-sm text-away">
          {error}
        </p>
      )}

      {temp && (
        <div className="animate-pop rounded-xl bg-present-soft p-4">
          <p className="text-xs font-semibold text-present">New temporary password for {name}</p>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-3">
            <code className="select-all font-mono text-base font-bold tracking-wide text-present">{temp}</code>
            <button onClick={() => copy(temp)} className="btn btn-secondary !px-3 !py-1.5 text-xs">
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-ink-2">Shown only once. Hand it to them directly; they&apos;ll be made to choose their own on first sign-in.</p>
        </div>
      )}
    </div>
    )
}