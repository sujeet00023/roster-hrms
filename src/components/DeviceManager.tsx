"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { IconAlert, IconLaptop, IconPlus } from "./Icons";

export interface DeviceItem {
    id: string;
    assetTag: string;
    type: string;
    deviceModel: string;
    serialNumber: string | null;
    assigneeId: string | null;
    assigneeName: string | null;

    since: string | null;
}

    const TYPES = ["laptop", "phone", "monitor", "tablet", "other"] as const;

export function DeviceManager({ devices, people }: {devices: DeviceItem[]; people: Array<{id: string; name: string; department: string }>}) {

    const router = useRouter();
    const [assetTag, setAssetTag] = useState("");
    const [type, setType] = useState<(typeof TYPES)[number]>("laptop");
    const [deviceModel, setDeviceModel] = useState("");
    const [serial, setSerial] = useState("");
    const [adding, setAdding] = useState(false);
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    async function add(e:FormEvent) {
        e.preventDefault();
        setAdding(true);
        setError(null);
        const res = await fetch("/api/it/devices", {
            method: "POST",
            headers: {"Content-Type": "application/json" },
            body: JSON.stringify({ assetTag, type, deviceModel, serialNumber: serial || null }),

        });
        const data = await res.json().catch(() => ({}));
        setAdding(false);
        if(!res.ok) {
            setError(data.error ?? "Could not add that device.");
            return;
        }
        setAssetTag("");
        setDeviceModel("");
        setSerial("");
        router.refresh();
    }
    async function assign(id: string, employeeId: string | null) {
        setBusy(id);
        setError(null);
        const res = await fetch(`/api/it/devices/${id}`, {
            method: "PATCH",
            headers: {"Content-Type": "application/json" },
            body: JSON.stringify({ employeeId }),
        });
        setBusy(null);
        if(!res.ok)
{
    const data = await res.json().catch(() => ({}));
    setError(data.error ?? "Could not update that device. ");
    return;
}        
router.refresh();

  }

  return(
    <div className="flex flex-col gap-5 sm:gap-6">
      <form onSubmit={add} className="card grid gap-3 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-[1fr_9rem_1.4fr_1fr_auto] lg:items-end">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-ink-2">Asset tag</span>
          <input required minLength={2} maxLength={40} value={assetTag} onChange={(e) => setAssetTag(e.target.value)} placeholder="e.g. LT-0042" className="input" />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-ink-2">Type</span>
          <select value={type} onChange={(e) => setType(e.target.value as (typeof TYPES)[number])} className="input capitalize">
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-ink-2">Model</span>
          <input required minLength={2} maxLength={80} value={deviceModel} onChange={(e) => setDeviceModel(e.target.value)} placeholder="e.g. MacBook Air 13″" className="input" />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-ink-2">Serial (optional)</span>
          <input maxLength={80} value={serial} onChange={(e) => setSerial(e.target.value)} className="input" />
        </label>
        <button type="submit" disabled={adding} className="btn btn-primary">
          <IconPlus className="h-4 w-4" />
          {adding ? "Adding…" : "Add"}
        </button>
      </form>

      {error && (
        <p role="alert" className="animate-pop flex items-start gap-2.5 rounded-xl bg-away-soft px-4 py-3 text-sm text-away">
          <IconAlert className="mt-0.5 h-4 w-4 flex-none" />
          {error}
        </p>
      )}

      {devices.length === 0 ? (
        <div className="card p-10 text-center text-sm text-ink-2">No devices yet. Add the first one above.</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {devices.map((d) => (
            <article key={d.id} className="card p-5">
              <div className="flex items-start gap-3.5">
                <span className="grid h-11 w-11 flex-none place-items-center rounded-xl bg-brand-soft text-brand-ink">
                  <IconLaptop className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold">{d.deviceModel}</p>
                  <p className="text-xs text-ink-3">
                    <span className="font-mono font-semibold text-ink-2">{d.assetTag}</span> · <span className="capitalize">{d.type}</span>
                    {d.serialNumber ? ` · ${d.serialNumber}` : ""}
                  </p>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${d.assigneeId ? "bg-leave-soft text-leave" : "bg-present-soft text-present"}`}>
                  {d.assigneeId ? "Assigned" : "In stock"}
                </span>
              </div>

              <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
                <select
                  aria-label={`Assign ${d.assetTag}`}
                  value={d.assigneeId ?? ""}
                  disabled={busy === d.id}
                  onChange={(e) => e.target.value && assign(d.id, e.target.value)}
                  className="input sm:flex-1"
                >
                  <option value="">{d.assigneeId ? "Reassign to…" : "Assign to…"}</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {p.department}
                    </option>
                  ))}
                </select>
                {d.assigneeId && (
                  <button onClick={() => assign(d.id, null)} disabled={busy === d.id} className="btn btn-secondary !py-2.5">
                    Return to stock
                  </button>
                )}
              </div>
              {d.assigneeName && (
                <p className="mt-2 text-xs text-ink-3">
                  With <span className="font-semibold text-ink-2">{d.assigneeName}</span>
                  {d.since ? ` since ${d.since}` : ""}
                </p>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  )
}