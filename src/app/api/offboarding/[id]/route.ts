import { NextResponse } from "next/server";
import {z} from "zod";
import { getSession } from "@/lib/auth";
import { OffboardError, performCaseAction } from "@/lib/offboarding";

const bodySchema = z.discriminatedUnion("type", [
    z.object({
        type: z.literal("update_dates"),
        lastWorkingDay: z.coerce.date(),
        noticeGivenOn: z.coerce.date(),
        noticeWaived: z.boolean().default(false),
    }),
    z.object({ type: z.literal("cancel") }),
    z.object({ type: z.literal("approve_settlement") }),
    z.object({ type: z.literal("reassign_reports"), newManagerId: z.string().trim().min(1) }),
    z.object({ type: z.literal("complete_task"), key: z.string().trim().min(1).max(60) }),
    z.object({ type: z.literal("complete") }),
]);

export async function POST(req: Request, ctx: {params: Promise<{id: string }> }) {
    const session = await getSession();
    if(!session) return NextResponse.json({ error: "Not authenticated" }, {status: 401 });

    const parsed = bodySchema.safeParse(await req.json().catch(() => null ));
    if(!parsed.success) return NextResponse.json({ error: "That request wasn't understood. "}, {status: 400 });

    const {id } = await ctx.params;
    try {
        const result = await performCaseAction(session.employeeId, id, parsed.data);
        return NextResponse.json(result);
    }catch (err) {
        if(err instanceof OffboardError) {
            return NextResponse.json({ error: err.message, details: err.details}, {status: err.status });
        }
        return NextResponse.json({error: "Could not complete that action." }, {status: 500 });
        
    }
    
}