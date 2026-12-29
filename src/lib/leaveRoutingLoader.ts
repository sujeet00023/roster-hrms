import { connectDB } from "./db";
import { leaveCoversDay, localDayStart } from "./time";
import { Employee, type EmployeeDoc } from "@/models/Employee";
import { LeaveRequest, type LeaveRequestDoc } from "@/models/LeaveRequest";
import { describeForRequester, resolveApprover, type RoutePerson, type Routing } from "./leaveRouting";

const DAY_MS = 86400000;

export interface RoutingContext {
    people: Map<string, RoutePerson>;
    todayMs: number;
    onLeaveToday: Set<string>;
}

export async function loadRoutingContext(): Promise<RoutingContext>  {
    await connectDB();

    const todayMs = localDayStart().getTime();

    const[rows, leaves] = await Promise.all([
        Employee.find({})
        .select("name managerId status accountDisabled lastWorkingDay actingManagerId actingManagerUntil capabilities")
        .lean<EmployeeDoc[]>(),

        LeaveRequest.find({status: "approved", from: {$gte: new Date(todayMs - 60 * DAY_MS), $lte: new Date(todayMs) }})
        .select("employeeId from days")
        .lean<LeaveRequestDoc[]>(),
    ]);

    const onLeaveToday = new Set<string>();
    for(const l of leaves) {
        if(leaveCoversDay(new Date(l.from).getTime(), l.days, todayMs)) onLeaveToday.add(l.employeeId.toString());
    }

    const people = new Map<string, RoutePerson>();
    for(const p of rows) {
        const caps = p.capabilities ?? [];
        people.set(p._id.toString(), {
            id:p._id.toString(),
            name: p.name,
            managerId: p.managerId ? p.managerId.toString() : null,
            status: p.status,
            accountDisabled: !!p.accountDisabled,
            lastWorkingDayMs: p.lastWorkingDay ? new Date(p.lastWorkingDay).getTime() : null,
            actingManagerId: p.actingManagerId ? p.actingManagerId.toString() : null,
            actingUntilMs: p.actingManagerUntil ? new Date(p.actingManagerUntil).getTime() : null,
            canApprove: caps.some((g) => g.key == "leave.approve" && (g.scope === "team" || g.scope === "org" || g.scope === "system")),
            holdsOrgApprove: caps.some((g) => g.key === "leave.approve" && g.scope === "org"),

        });
    }
        return {people, todayMs, onLeaveToday };
    }
    
export function routeFor(requesterId: string, ctx: RoutingContext) :Routing {
    return resolveApprover ({requesterId, people: ctx.people, todayMs: ctx.todayMs, onLeaveToday: ctx.onLeaveToday });
}

    export async function describeMyRouting(employeeId: string): Promise<string> {
        const ctx = await loadRoutingContext();
        return describeForRequester(routeFor(employeeId, ctx));
    } 