"use client";

import { useSyncExternalStore } from "react";

export function formatLocalTime(iso: string, timeZone?: string): string {
    const d = new Date(iso);
    if(Number.isNaN(d.getTime())) return "-";
    return d.toLocaleDateString(timeZone ? "en-In" : undefined, {hour: "2-digit", minute: "2-digit", timeZone });

}

const noSubscription = () => () => {};

export function LocalTime({iso, timeZone }: {iso: string; timeZone: string }) {
    const text = useSyncExternalStore(
        noSubscription,
        () => formatLocalTime(iso),
        () => formatLocalTime(iso, timeZone)
    );
    return (
        <time dateTime={iso} suppressHydrationWarning>
      {text}
    </time>
    )
}