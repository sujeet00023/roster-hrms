import { NextResponse } from "next/server";
import {z} from "zod";
import { getSession } from "@/lib/auth";
import { AccountError, performAccountAction  } from "@/lib/itAdmin";

const bodySchema = z.object({
    action: z.enum(["reset_password", "unlock", "disable", "enable", "revoke_sessions" ]),
});

export async function POST(req:Request, ctx: {params: Promise<{id: string }> }) {
    const session = await getSession();
    if(!session) return NextResponse.json({ error: "Not authenticated"}, {status: 401 });

    const parsed = bodySchema.safeParse(await req.json().catch(() => null ));
    if(!parsed.success) return NextResponse.json({error: "Unknown action."}, {status: 400 });

    const {id} = await ctx.params;
    try {
        const result = await performAccountAction(session.employeeId, id, parsed.data.action);
        return NextResponse.json(result);
    }catch(err) {
        if(err instanceof AccountError) return NextResponse.json({ error: err.message }, {status:err.status });
        return NextResponse.json({ error: "Could not complete that action." }, {status: 500 });
    }
}