import { NextResponse } from "next/server";
import {z} from "zod";
import { getSession } from "@/lib/auth";
import { addDevice, DeviceError } from "@/lib/devices";
import { DEVICE_TYPES } from "@/models/Device";

const bodySchema = z.object({
    assetTag: z.string().trim().min(2).max(40),
    type: z.enum(DEVICE_TYPES),
    deviceModel: z.string().trim().min(2).max(80),
    serialNumber: z
    .string()
    .trim()
    .max(80)
    .nullable()
    .transform((v) => (v ? v: null )),
});

export async function POST(req: Request) {
    const session = await getSession();
    if(!session) return NextResponse.json({ error: "Not authenticated" }, {status: 401 });
     const parsed = bodySchema.safeParse(await req.json().catch(() => null));
     if(!parsed.success) return NextResponse.json({ error: "Check the device details and try again."}, {status: 400 });

     try {
        const created = await addDevice(session.employeeId, parsed.data);
        return NextResponse.json(created, {status: 201 });
     }catch(err) {
        if( err instanceof DeviceError) return NextResponse.json({ error: err.message }, {status: err.status});
        return NextResponse.json({ error: "Could not add that device" }, {status: 500 });
     }
    
}