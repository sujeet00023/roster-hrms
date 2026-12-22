import { it } from "node:test";
import type { SettlementBreakdown } from "./settlement";
import type { CaseStatus, LeaveReason } from "@/models/OffboardingCase";

const DAY_MS = 86400000;

export type TaskOwner = "hr" | "manager" | "it";

export interface TaskDef {
    key: string;
    owner: TaskOwner;

    kind: "verified" | "manual";
    title: string;
    help: string;
}

export const TASKS: Record<string, TaskDef>= {
    "hr.settlement" : {
        key: "hr.settlement",
        owner: "hr",
        kind: "verified",
        title: "Approve the final settlement",
        help: "Possible once the last working day has passed. if anything changes afterwards, it needs approving again.",

    },
    "hr.reports" :{
        key: "hr.reports",
        owner: "hr",
        kind: "verified",
        title: "Move their reports to a new manager",
        help: "Done automatically the moment nobody reports to them",
    },
    "hr.exit_interview": {

        key: "hr.exit_interview",
        owner: "hr",
        kind: "manual",
        title: "Hold the exit conversation",
        help: "Tick this once it has happened.",

    },
    "mgr.handover": {
        key: "mgr.handover",
        owner: "manager",
        kind: "manual",
        title: "Hand over their work and responsibilities",
        help: "Confirm that their projects, access and knowledge have been passed on.", 
    },
    "it.devices": {
        key: "it.devices",
        owner: "it",
        kind: "verified",
        title: "Collect every device",
        help: "Done automatically when no device in the inventory is assigned to them"
    },
    "it.external_access": {
        key: "it.external_access",
        owner: "it",
        kind: "manual",
        title: "Revoke access to tools outside their system",
        help: "Email, chat, code hosting, cloud console and anything else this app can't see.",

    },
};
/** Which steps apply to someone: everyone gets the core set; the reports step only if they manage people. */
export function taskKeysFor(hasDirectReports: boolean): string[] {
    const keys = ["hr.settlement", "hr.exit_interview", "mgr.handover", "it.devices", "it.external_access"];
    if(hasDirectReports) keys.splice(1,0, "hr.reports");
    return keys;
}

export function validateDates(a: {joinedMs: number; noticeGivenMs: number; lwdMs: number; todayMs: number }): string | null {
    if(a.lwdMs < a.joinedMs) return "The last working day can't be before they joined.";
    if(a.noticeGivenMs < a.joinedMs) return "Notice can't have been given before they joined";
    if(a.noticeGivenMs > a.lwdMs) return " Notice can't be given after the last working day.";
    if(a.lwdMs > a.todayMs + 366 * DAY_MS) return "That lst working day is more than a year away.";
    return null;
}

export interface TaskState {
    key: string;
    done: boolean;
}

export function completionBlockers(a: {
    lwdMs: number;
    todayMs: number;
    tasks: TaskState[];

    soleHolderOf: string[];
}): string[] {
    const out: string[] = [];
    if(a.todayMs < a.lwdMs) out.push("The last working day hasn't arrived yet. ");
    for(const t of a.tasks) {
        if(!t.done) out.push(`Not done: ${TASKS[t.key]?.title ?? t.key}.`);
    }
    for (const cap of a.soleHolderOf) {
        out.push(`They are the only person who holds "${cap}".Give someone else that access first.`);
    }
    return out;
}

export interface TaskView {
    key: string;
    title: string;
    help: string;
    owner: TaskOwner;
    kind: "verified" | "manual";
    done: boolean;
    doneAt: Date | null;
}

export interface FullCase {

    id: string;
    status: CaseStatus;
    employee: {id: string; name: string; title: string; department: string };
    lastWorkingDay: Date;
    reason: LeaveReason;
    noticeGivenOn: Date;
    noticeWaived: boolean;
    tasks: TaskView[];
    directReports: Array<{id: string; name: string }>;
    reassignOptions: Array<{id: string; name: string; title: string; suggested: boolean }>;
    devices: Array<{assetTag: string; deviceModel: string}>;
    settlement: {live: SettlementBreakdown; approved: boolean; stale: boolean; approvedAt: Date | null; isEstimate: boolean } | null;
    accessCut: boolean;
    completedAt: Date | null;
}

export interface ViewerRoles {
    hr: boolean;
    manager: boolean;
    it: boolean;

}

export interface CaseView {
    id: string;
    status: CaseStatus;
    employee: FullCase["employee"];
    lastWorkingDay: Date;
    completedAt: Date | null;
    roles: ViewerRoles;
    tasks: TaskView[];
  /** HR only from here down. */
    hr: {
        reason: LeaveReason;
        noticeGivenOn: Date;
        noticeWaived: boolean;
        directReports: FullCase["directReports"];
        reassignOptions: FullCase["reassignOptions"];
        settlement: FullCase["settlement"];
        accessCut: boolean;
    } | null;
  /** HR and IT only. */
    devices: FullCase["devices"] | null;
}

/**
 * The single place that decides what a viewer may see of a case. Everything sensitive (why
 * someone is leaving, what they're owed, who reports to them) is returned ONLY for HR; a manager
 * sees the leaving date and their own handover step; IT sees the date, devices and IT steps.
 * Filtering here - not in the page - means a UI mistake can't leak it.
 */
export function shapeForViewer(full: FullCase, roles: ViewerRoles): CaseView {
    const visibleOwner = (o: TaskOwner) => roles.hr || (o === "manager" && roles.manager) || (o === "it" && roles.it);

    return {
        id: full.id,
        status: full.status,
        employee: full.employee,
        lastWorkingDay: full.lastWorkingDay,
        completedAt: full.completedAt,
        roles,
        tasks: full.tasks.filter((t) => visibleOwner(t.owner )),
        hr: roles.hr
        ? {
            reason: full.reason,
            noticeGivenOn: full.noticeGivenOn,
            noticeWaived: full.noticeWaived,
            directReports: full.directReports,
            reassignOptions: full.reassignOptions,
            settlement: full.settlement,
            accessCut: full.accessCut,
         }
         : null,
        devices: roles.hr || roles.it ? full.devices: null,
};
}

