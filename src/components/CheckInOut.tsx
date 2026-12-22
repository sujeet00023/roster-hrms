"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LocalTime } from "./localTime";

/** Designed to sit on the gradient hero card on the Today page. */
export function CheckInOut({
    checkInAt,
    checkOutAt,
    timeZone,
}:{
    checkInAt: string | null;
    checkOutAt: string | null;
    timeZone: string;
}){
    const router = useRouter();
    const [pending, setPending] = useState(false);
    const[error, setError] = useState<string | null>();

    async function punch(kind:"check-in" | "check-out") {
        setPending(true);
        setError(null);
        const res = await fetch(`/api/me/attendance/${kind}`, {method: "POST" });
        if(!res.ok) {
            const data = await res.json().catch(() =>({}));
            setError(data.error ?? "Something went wrong.");
            setPending(false);
            return;
        }
        router.refresh();
        setPending(false);
        
    }

    if(!checkInAt){
        return (
         <div>
        <button
          onClick={() => punch("check-in")}
          disabled={pending}
          className="pulse-soft w-full rounded-xl bg-white px-5 py-3 text-sm font-bold text-brand-ink transition active:scale-[0.98] disabled:opacity-70"
        >
          {pending ? "Checking in…" : "Check in"}
        </button>
        {error && <p className="mt-2 text-xs text-white/90">{error}</p>}
      </div>
        );
    }

    if(!checkOutAt){
        return(
         <div>
        <p className="mb-2.5 text-sm text-white/85">
          Checked in at{" "}
          <span className="font-bold text-white">
            <LocalTime iso={checkInAt} timeZone={timeZone} />
          </span>
        </p>
        <button
          onClick={() => punch("check-out")}
          disabled={pending}
          className="w-full rounded-xl border border-white/40 bg-white/15 px-5 py-3 text-sm font-bold text-white transition hover:bg-white/25 active:scale-[0.98] disabled:opacity-70"
        >
          {pending ? "Checking out…" : "Check out"}
        </button>
        {error && <p className="mt-2 text-xs text-white/90">{error}</p>}
      </div>
        )
    }

    return(
     <p className="text-sm text-white/90">
      Day complete —{" "}
      <span className="font-bold text-white">
        <LocalTime iso={checkInAt} timeZone={timeZone} />
      </span>{" "}
      to{" "}
      <span className="font-bold text-white">
        <LocalTime iso={checkOutAt} timeZone={timeZone} />
      </span>
      .
    </p>
    );
} 