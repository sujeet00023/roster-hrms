import {NextResponse } from "next/server";
import {z} from "zod";
import { getSession } from "@/lib/auth";
import { DeviceError, setDeviceAssignee } from "@/lib/devices";

const bodySchema = z.object({ employeeId: z.string().trim().nullable() });

export async function PATCH(req: Request, ctx: {params: Promise<{id: string }> }){
    const session = await getSession();
    if(!session) return NextResponse.json({error: "Not authenticated" }, {status: 401 });

    const parsed = bodySchema.safeParse(await req.json().catch(() => null ));
    if(!parsed.success) return NextResponse.json({ error:"Choose who the device goes to. "}, {status: 400 });

    const {id} = await ctx.params;
    try{
        await setDeviceAssignee(session.employeeId, id, parsed.data.employeeId || null);
        return NextResponse.json({ ok: true });

    }catch(err) {
        if(err instanceof DeviceError) return NextResponse.json({ error: err.message }, {status:err.status });
        return NextResponse.json({ error:"Could not update that device. "}, {status: 500 });
        
    }
}