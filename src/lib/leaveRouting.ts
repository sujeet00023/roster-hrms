/**
 * Who should decide a leave request RIGHT NOW.
 *
 * A request goes to the first available person up the requester's reporting line (team lead,
 * then their manager, then theirs...), and finally to the HR pool. Someone is unavailable if
 * they're on approved leave today, have left, are disabled, are past their last working day,
 * or simply hold no leave-approval authority. This is worked out live every time it's needed,
 * from today's facts - nothing is stored - so when a team lead goes on leave their requests
 * move up on their own, and come back down when they return.
 *
 * Pure (no database): everything arrives as arguments, so every edge case can be tested.
 */

import { Route } from "next/dist/build/swc/types";
import { roundedRect } from "pdfkit";

export interface RoutePerson {
    id: string;
    name: string;
    managerId: string | null;
    status: string;
    accountDisabled: boolean;
  /** 00:00 UTC of their last working day if they're leaving, else null. */
    lastWorkingDayMs: number | null;
    actingManagerId: string | null;
    actingUntilMs: number | null; 
  /** Holds leave.approve at team scope or wider. */
    canApprove: boolean;
  /** Holds leave.approve at org scope: a member of the HR pool. */
    holdsOrgApprove: boolean;

}

export type Assignee = | {kind: "person"; id: string; name: string } | {kind: "hr_pool"; memberIds: string[] }| {kind: "none" };

export interface Routing {
 assignee: Assignee;
  /** Everyone passed over on the way, and why. */
 skipped: Array<{id: string; name: string; reason: string }>;
}

const MAX_DEPTH = 25;

export function unavailableReason(p: RoutePerson, todayMs: number, onLeaveToday: ReadonlySet<string>): string | null {
    if(p.status === "terminated") return "has left the company";
    if(p.accountDisabled) return "has a disabled account";
    if(p.lastWorkingDayMs !== null && p.lastWorkingDayMs < todayMs) return "is past their last working day";
    if(onLeaveToday.has(p.id)) return "is on leave today";
    if(!p.canApprove) return "can't approve leave";
    return null;
}

export function resolveApprover(args: {
    requesterId: string;
    people: ReadonlyMap<string, RoutePerson>;
    todayMs: number;
    onLeaveToday: ReadonlySet<string>;
}): Routing {
    const {requesterId, people, todayMs, onLeaveToday} = args;
    const skipped: Routing["skipped"] = [];
    const requester = people.get(requesterId);
    if(!requester) return {assignee: {kind: "none" }, skipped };

    const visited = new Set<string>([requesterId]);
    let cur = requester.managerId;

    for (let depth = 0; cur && depth < MAX_DEPTH; depth++) {
      if(visited.has(cur)) break;
      visited.add(cur);
      const m = people.get(cur);
      if(!m) break;

      const reason = unavailableReason(m, todayMs, onLeaveToday);
      if(!reason) return {assignee: {kind: "person", id: m.id, name: m.name }, skipped };
      skipped.push({id: m.id, name: m.name, reason });

      if(m.actingManagerId && m.actingUntilMs !== null && m.actingUntilMs >= todayMs) {
        const a = people.get(m.actingManagerId);
        if(a && a.id !== requesterId && !unavailableReason(a, todayMs, onLeaveToday)) {
          return {assignee: {kind: "person", id: a.id, name: a.name}, skipped };

        }
      }
      cur = m.managerId;
    }

    const pool = [...people.values()].filter(
      (p) => p.holdsOrgApprove && p.id !== requesterId && p.status !== "terminated" && !p.accountDisabled
    
    );
    if(pool.length === 0) return {assignee: {kind: "none" }, skipped };

    const available = pool.filter((p) => !unavailableReason(p, todayMs, onLeaveToday ));

    return {assignee: {kind: "hr_pool", memberIds: (available.length ? available : pool).map((p) => p.id) }, skipped };

}

export function isAssignedTo(routing: Routing, actorId:string): boolean {
  const a = routing.assignee;

  if(a.kind === "person") return a.id === actorId;
  if(a.kind === "hr_pool") return a.memberIds.includes(actorId);
  return false;
}

export function describeForRequester(routing: Routing): string {
  const a = routing.assignee;
  const why = routing.skipped.map((s) => `${s.name} ${s.reason}`).join(" ; ");
  const head = a.kind === "person" ? `Waiting for ${a.name}` : a.kind === "hr_pool" ? "Waiting for HR" : "No approver is available right now ";
  return why ? `${head} - ${why}.` : `${head}.`;
}

export function describeForApprover(routing: Routing): string | null {
  if(routing.skipped.length === 0) return null;
  return `passed up to you because ${routing.skipped.map((s) => `${s.name} ${s.reason}`).join(", then ")}.`;

  }

  export function assigneeLabel(routing: Routing): string {
    const a = routing.assignee;
    return a.kind === "person" ? a.name : a.kind === "hr_pool" ? "HR" : "Nobody";
  }