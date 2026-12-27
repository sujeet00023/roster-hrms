import { NextResponse } from "next/server";
import {z} from "zod";
import { getSession } from "@/lib/auth";
import { QUERY_LINES } from "@/models/PayslipQuery";
import { createQuery, QueryError } from "@/lib/payslipQueries";

const bodySchema = z.object({
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    line: z.enum(QUERY_LINES),
    message: z.string().max(5000),
});

export async function POST(req: Request) {
    const session = await getSession();
    if(!session) return NextResponse.json({ error: "Not authenticated"}, {status: 401 });
    
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if(!parsed.success) return NextResponse.json({ error: "Choose what the query is about and describe it"}, {status: 400 });

    try {
        const created = await createQuery(session.employeeId, parsed.data);
        return NextResponse.json(created, {status: 201 });

    }catch(err) {
        if(err instanceof QueryError) return NextResponse.json({error: err.message }, {status: err.status });
        return NextResponse.json({error: "Could not raise that query."}, {status: 500 })
    }
}