import { NextResponse } from "next/server";
import {z} from "zod";
import { getSession } from "@/lib/auth";
import { QueryError, performQueryAction } from "@/lib/payslipQueries";

const bodySchema = z.object({
    type: z.enum(["reply", "resolve", "reopen" ]),
    message: z.string().max(5000),
});

export async function POST(req:Request, ctx: {params: Promise<{id: string}>}) {
    const session = await getSession();
    if(!session) return NextResponse.json({error: "Not authenticated" }, {status: 401 });

    const parsed = bodySchema.safeParse(await req.json().catch(() => null ));
    if(!parsed.success) return NextResponse.json({error: "Write a message first"}, {status: 400});

    const {id} = await ctx.params;
    try{
        await performQueryAction(session.employeeId, id, parsed.data);
        return NextResponse.json({ok: true });
    }catch(err) {
        if(err instanceof QueryError) return NextResponse.json({ error: err.message}, {status: err.status});
        return NextResponse.json({error: "Could not save that."}, {status: 500 });
    }
    
}