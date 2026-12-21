import { NextResponse } from "next/server";
import {z} from "zod";
import { getSession } from "@/lib/auth";
import { OffboardError,startOffboarding, LEAVE_REASONS } from "@/lib/offboarding";

const bodySchema = z.object({
    employeeId: z.string().trim().min(1),
    reason: z.enum(LEAVE_REASONS),
    noticeGivenOn: z.coerce.date(),
    lastWorkingDay: z.coerce.date(),
    noticeWaived: z.boolean().default(false),
    cutAccessNow: z.boolean().default(false),
});

export async function POST(req: Request) {
    const session = await getSession();
    if(!session) return NextResponse.json({error: "Not authenticated" }, {status: 401 });

    const parsed = bodySchema.safeParse(await req.json().catch(() => null ));
    if(!parsed.success) {
        return NextResponse.json({ error: "Choose the person, the reason, and both dates."}, {status: 400 });
    }
    try{
        const created = await startOffboarding(session.employeeId, parsed.data);
        return NextResponse.json(created, {status: 201 });
    }catch(err) {
        if(err instanceof OffboardError) {
            return NextResponse.json({ error: err.message, details: err.details }, {status: err.status });
        }
        return NextResponse.json({ error: "Could not start offboarding."}, {status: 500 });
    }
}