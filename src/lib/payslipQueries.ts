import { Types } from "mongoose";
import { connectDB } from "./db";
import { resolveScope } from "./authorize";
import { getCurrentPayslip, monthLabel, PROFESSIONAL_TAX } from "./payroll";
import { localParts } from "./time";
import { AuditLog } from "@/models/AuditLog";
import { nextSequence } from "@/models/Counter";
import { Employee, type EmployeeDoc } from "@/models/Employee";
import { PayslipQuery, PayslipQueryDoc, QUERY_LINES, QueryLine, QueryMessage } from "@/models/PayslipQuery";
import { PayslipRecord, type PayslipRecordDoc } from "@/models/PayslipRecord";

export {QUERY_LINES };
export const MAX_OPEN_QUERIES = 3;
export const MESSAGE_MIN = 2;
export const MESSAGE_MAX = 1000;

export const LINE_LABEL: Record<QueryLine, string> = {
    gross: "Gross salary",
    unpaid_days: "Unpaid days",
    provident_fund: "Provident fund",
    professional_tax: "Professional tax",
    income_tax: "Income tax",
    net: "Take-home amount",
    other: "Something else",
    joining: "Pay before joining",
};

export class QueryError extends Error {
    constructor(
        message: string,
        public status: number,
    ){
        super(message);
    }
}

export function waitingOn(status: "open" | "resolved", lastRole: "employee" | "hr" | null): "hr" | "employee" | null {
    if(status !== "open") return null;
    return lastRole === "hr" ? "employee" : "hr";
}

export function cleanMessage(raw: string): string {
    const body = raw.trim();
    if(body.length < MESSAGE_MIN) throw new QueryError("Write a little more so HR can help.", 400);
    if(body.length > MESSAGE_MAX) throw new QueryError(`Keep it under ${MESSAGE_MAX} characters.`, 400);
    return body;
}

async function isPayrollHr(actorId: string): Promise<boolean> {
    return(await resolveScope(actorId, "payroll.view_all")).scope === "org";
}

interface Roles {
    owner: boolean;
  /** HR may answer a query, but never their own: someone else has to look at it. */
    hr: boolean;
}

async function rolesFor(actorId: string, ownerId: string): Promise<Roles> {
    const owner = actorId === ownerId;
    return {owner, hr: !owner &&(await isPayrollHr(actorId)) };
}

export async function createQuery(
    employeeId: string,
    input: {month: string; line: QueryLine; message: string }
): Promise<{id: string; ticketNo: number }> {
    await connectDB();
    if(!/^\d{4}-{0[1-9]|1[0-2]$/.test(input.month)) throw new QueryError("Choose a valid month", 400);
    if(!QUERY_LINES.includes(input.line)) throw new QueryError("Choose which part of the payslip this is about.", 400);
    const body = cleanMessage(input.message);

    const open = await PayslipQuery.countDocuments({ employeeId, status: "open" });
    if(open >= MAX_OPEN_QUERIES) {
        throw new QueryError(`You already have ${MAX_OPEN_QUERIES} open queries. Please wait for HR to respond to those first.`, 409);
    }
    const slip = await PayslipRecord.findOne({ employeeId, month: input.month }).lean<PayslipRecordDoc>();
    let snapshot: PayslipQueryDoc["snapshot"];
    let payslipId: Types.ObjectId | null = null;
    let isEstimate = false;

    if(slip) {
        snapshot = {
            gross: slip.gross,
            unpaidDays: slip.unpaidDays,
            earnedGross: slip.earnedGross,
            providentFund: slip.providentFund,
            professionalTax: slip.professionalTax,
            tds: slip.tds,
            net: slip.net,
        };
        payslipId: slip._id;
    }else{
        const now = localParts();
        const current = `${now.year}-${String(now.month).padStart(2,"0")}`;
        if(input.month !==current) throw new QueryError("There's no payslip for that month.", 400);
        const live = await getCurrentPayslip(employeeId);
        snapshot = {
            gross: live.gross,
            unpaidDays: live.unpaidDays,
            earnedGross: live.earnedGross,
            providentFund: live.providentFund,
            professionalTax: live.professionalTax,
            tds: live.tds,
            net: live.net,
        };
        isEstimate = true;
    }

    const ticketNo = await nextSequence("payslip_query");
    const created = await PayslipQuery.create({
        ticketNo,
        employeeId,
        month: input.month,
        payslipId,
        isEstimate,
        line: input.line,
        snapshot,
        messages: [{by: new Types.ObjectId(employeeId), role: "employee", body, at: new Date()}],

    });
    return {id: created.id, ticketNo };
}

export interface QuerySummary {
    id: string;
    ticketNo: number;
    month: string;
    monthLabel: string;
    line: QueryLine;
    lineLabel: string;
    status: "open" | "resolved";
    waitingOn: "hr" | "employee" | null;
    isEstimate: boolean;
    updatedAt: Date;
    employee?: {id: string; name: string; department: string };
    preview: string;
}

function summarise(q: PayslipQueryDoc, employee?: QuerySummary["employee"]): QuerySummary{
    const last = q.messages[q.messages.length - 1];
    return {
        id: q._id.toString(),
        ticketNo: q.ticketNo,
        month: q.month,
        monthLabel: monthLabel(q.month),
        line: q.line,
        lineLabel: LINE_LABEL[q.line],
        status: q.status,
        waitingOn: waitingOn(q.status, last?.role ?? null),
        isEstimate: q.isEstimate,
        updatedAt: q.updatedAt,
        employee,
        preview: (q.messages[0]?.body ?? "").slice(0, 140),
    };
}

export async function listMyQueries(employeeId: string): Promise<QuerySummary[]> {
    await connectDB();
    const rows = await PayslipQuery.find({ employeeId}).sort({createdAt: -1 }).limit(30).lean<PayslipQueryDoc[]>();
    return rows.map((q) => summarise(q));
}

export async function listAllQueries(actorId: string, status: "open" | "resolved"): Promise<QuerySummary[] | null > {
    await connectDB();
    if(!(await isPayrollHr(actorId))) return null;

    const rows = await PayslipQuery.find({ status, employeeId: {$ne: new Types.ObjectId(actorId) }})
    .sort(status === "open" ? {createdAt: 1} : {updatedAt: -1})
    .limit(100)
    .lean<PayslipQueryDoc[]>();
    const people = await Employee.find({_id: {$in: rows.map((r) => r.employeeId)}})
    .select("name department")
    .lean<Pick<EmployeeDoc, "_id" | "name" | "department">[]>();
    const byId = new Map(people.map((p) => [p._id.toString(), p]));
    
    return rows.map((q) => {
        const p = byId.get(q.employeeId.toString());
        return summarise(q, p ? {id: p._id.toString(), name: p.name, department: p.department}: undefined );
    });
}

export async function countOpenForHr(actorId: string): Promise<number> {
    await connectDB();
    if(!(await isPayrollHr(actorId))) return 0;
    return PayslipQuery.countDocuments({ status: "open", employeeId: {$ne: new Types.ObjectId(actorId)}});

}

export interface QueryView {
    id: string;
    ticketNo: number;
    employee: {id: string; name: string; title: string; department: string };
    month: string;
    monthLabel: string;
    line:QueryLine;
    lineLabel: string;
    isEstimate: boolean;
    snapshot: PayslipQueryDoc["snapshot"];
    status: "open" | "resolved";
    waitingOn: "hr" | "employee" | null;
    messages: Array<{role: "employee" | "hr"; author: string; body: string; at: Date }>;
    resolvedAt: Date | null;
    roles: Roles;
}

export async function getQuery(actorId: string, id: string): Promise<QueryView | null> {
    await connectDB();
    if(!Types.ObjectId.isValid(id)) return null;
    const q = await PayslipQuery.findById(id).lean<PayslipQueryDoc>();
    if(!q) return null;

    const roles = await rolesFor(actorId, q.employeeId.toString());
    if(!roles.owner && !roles.hr) return null;

    const ids = [...new Set([q.employeeId.toString(), ...q.messages.map((m) => m.by.toString())])];
    const people = await Employee.find({_id: {$in: ids }})
    .select("name title department")
    .lean<Pick<EmployeeDoc, "_id" | "name" | "title" | "department">[]>();
    const byId = new Map(people.map((p) => [p._id.toString(), p]));
    const owner = byId.get(q.employeeId.toString());
    if(!owner) return null;

    const last = q.messages[q.messages.length - 1];
    return {
        id: q._id.toString(),
        ticketNo: q.ticketNo,
        employee: {id: owner._id.toString(), name: owner.name, title: owner.title, department: owner.department },
        month: q.month,
        monthLabel: monthLabel(q.month),
        line: q.line,
        lineLabel: LINE_LABEL[q.line],
        isEstimate: q.isEstimate,
        snapshot: q.snapshot,
        status: q.status,
        waitingOn: waitingOn(q.status, last?.role ?? null),
        messages: q.messages.map((m) => ({
            role: m.role,
            author: byId.get(m.by.toString())?.name ?? "Former employee",
            body: m.body,
            at: m.at,
        })),
        resolvedAt: q.resolvedAt,
        roles,
    };
}

export type QueryAction = {type: "reply"; message: string} | {type: "resolve"; message: string} | {type: "reopen"; message: string };

export async function performQueryAction(actorId: string, id: string, action: QueryAction ): Promise<void>{
    await connectDB();
    if(!Types.ObjectId.isValid(id)) throw new QueryError("Query not found.", 404);
    const q = await PayslipQuery.findById(id).select("employeeId status").lean<Pick<PayslipQueryDoc, "_id" | "employeeId" | "status">>();
    if(!q) throw new QueryError("Query not found.", 404);

    const roles = await rolesFor(actorId, q.employeeId.toString());
    if(!roles.owner && !roles.hr) throw new QueryError("Query not found.", 404);

    const body = cleanMessage(action.message);
    const role: QueryMessage["role"] = roles.owner ? "employee" : "hr";
    const entry = {by: new Types.ObjectId(actorId), role, body, at: new Date()};
    const audit = (act: string) => 
        AuditLog.create({ actorId, action: act, targetEmployeeId: q.employeeId, scope: "org", metadata: {}});

        if(action.type === "reply"){
            const r = await PayslipQuery.updateOne({ _id: q._id, status: "open" }, {$push: {messages: entry}});
            if(r.modifiedCount === 0) throw new QueryError("This query is resolved. Reopen it to add more.", 409);
            if(roles.hr) await audit("payslip_query.reply");
            return;
        }

        if(action.type === "resolve") {
            if(!roles.hr) throw new QueryError("Only HR can resolve a query.", 403);
            const r = await PayslipQuery.updateOne(
                {_id: q._id, status: "open" },
                {$push: {messages: entry }, $set: {status: "resolved", resolvedBy: entry.by, resolvedAt: entry.at } }
            );
            if(r.modifiedCount === 0)throw new QueryError("This query was already resolved.", 409);
            await audit("payslip_query.resolve");
            return;
        }

        if(!roles.owner) throw new QueryError("Only the person who raised it can reopen it.", 403 );
        const r = await PayslipQuery.updateOne(
            {_id: q._id, status: "resolved" },
            {$push: {messages: entry }, $set: {status: "open", resolvedBy: null, resolvedAt: null }}

        );
        if(r.modifiedCount === 0) throw new QueryError("That query is still open.", 409);
        await audit("payslip_query.reopen");
    }
