import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { formatDay } from "@/lib/format";
import { DeviceManager } from "@/components/DeviceManager";
import { PageHeader } from "@/components/PageHeader";
import { listDevices } from "@/lib/devices";

export const metadata = {title: "Devices" };

export default async function DevicePage() {
    const session = await requireSession();
    const inventory = await listDevices(session.employeeId);
    if(!inventory) notFound();

    const assigned = inventory.devices.filter((d) => d.assignee).length;

    return (
        <div className="flex flex-col gap-5 sm:gap-6">
      <PageHeader
        title="Devices"
        subtitle={`${inventory.devices.length} in inventory · ${assigned} assigned · ${inventory.devices.length - assigned} in stock`}
        action={
          <Link href="/dashboard/it" className="btn btn-secondary">
            Accounts
          </Link>
        }
      />
      <DeviceManager
        devices={inventory.devices.map((d) => ({
          id: d.id,
          assetTag: d.assetTag,
          type: d.type,
          deviceModel: d.deviceModel,
          serialNumber: d.serialNumber,
          assigneeId: d.assignee?.id ?? null,
          assigneeName: d.assignee?.name ?? null,
          since: d.assignedAt ? formatDay(d.assignedAt, { day: "numeric", month: "short", year: "numeric" }) : null,
        }))}
        people={inventory.people}
      />
    </div>
    )
    
}