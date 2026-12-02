import { Types } from "mongoose";
import { connectDB } from "./db";
import { assertCan, resolveScope } from "./authorize";
import { isLocked, resetBlockedBy } from "./accountPolicy";
import { escapeRegExp } from "./directory";
import { generateTempPassword, hashPassword } from "./password";
import { AuditLog } from "@/models/AuditLog";
import { Employee, type EmployeeDoc, type EmploymentStatus } from "@/models/Employee";
import type { Capability, CapabilityGrant } from "@/types/capabilities";

export class AccountError extends Error {
    constructor(
        message: string,
        public status: number
    ) {
        super(message);
    }
}

/**
 * What IT may see about a person: identity and account state ONLY. The query below names its
 * fields explicitly - nothing about pay, time off, joining or performance is ever selected -
 * so the wall between IT and people data is enforced here, not by hiding things in the UI.
 */
export interface AccountRow {
    id: string;
    name: string;
    email: string;
    title: string;
    department: string;
    employment: EmploymentStatus;
    disabled: boolean;
    
  /** Locked out by repeated wrong passwords right now (decided on the server, where the clock belongs). */
    locked: boolean;
    lockedUntil: Date | null;
    mustChangePassword: boolean;
    lastLoginAt: Date | null;
    isSelf: boolean;
  /** True when IT may not reset this password: the account holds broader authority than the viewer. */
    resetBlocked: boolean;
}

const SAFE_FIELDS = "name email title department status accountDisabled lockedUntil mustChangePassword lastLoginAt capabilities";

export async function listAccounts(actorId: string, q?: string): Promise<AccountRow [] | null > {
    await connectDB();

    const scope = await resolveScope(actorId, "account.provision");
    if(scope.scope !== "system") return null;

    const actor = await Employee.findById(actorId).select("capabilities").lean<Pick<EmployeeDoc, "capabilities">>();
    const actorGrants: CapabilityGrant[] = actor?.capabilities ?? [];

    const filter: Record<string, unknown> = {};
    const term = q?.trim().slice(0, 80);
    if(term) {
        const rx = new RegExp(escapeRegExp(term), "i");
        filter.$or = [{name: rx }, {email: rx }, {department: rx }];

    }
    const people = await Employee.find(filter).select(SAFE_FIELDS).sort({name: 1}).limit(200).lean<EmployeeDoc[]>();

    return people.map((p) => ({
        id: p._id.toString(),
        name: p.name,
        email: p.email,
        title: p.title,
        department: p.department,
        employment: p.status,
        disabled: !!p.accountDisabled,
        locked: isLocked(p.lockedUntil),
        lockedUntil: p.lockedUntil ?? null,
        mustChangePassword: !!p.mustChangePassword,
        lastLoginAt: p.lastLoginAt ?? null,
        isSelf: p._id.toString() === actorId,
        resetBlocked: resetBlockedBy(actorGrants, p.capabilities ?? []) !== null,
    }));
}

export type AccountAction = "reset_password" | "unlock" | "disable" | "enable" | "revoke_sessions";

const REQUIRES: Record<AccountAction, Capability> = {
    reset_password: "account.provision",
    unlock: "account.provision",
    disable: "account.deactivate",
    enable: "account.deactivate",
    revoke_sessions: "access.revoke",

};

const AUDIT_ACTION: Record<AccountAction, string> = {
    reset_password: "account.password_reset",
    unlock: "account.unlock",
    disable: "account.disable",
    enable: "account.enable",
    revoke_sessions: "access.revoke_sessions",
};

export async function performAccountAction(
    actorId: string,
    targetId: string,
    action: AccountAction
): Promise<{ tempPassword?: string }> {
    await connectDB();

    if(!Types.ObjectId.isValid(targetId)) throw new AccountError("Account not found", 404);

    try {
        await assertCan(actorId, REQUIRES[action], targetId);
    }catch {
        throw new AccountError("You don;t have permission to do that", 403);
    }

    const target = await Employee.findById(targetId).select("name status capabilities");
    if(!target) throw new AccountError("Account not found", 404);

    if(targetId === actorId && (action === "reset_password" || action === "disable" || action === "enable")) {
        throw new AccountError("You can't do that to your own account", 400);
    }

    let tempPassword: string | undefined;

    switch(action) {
        case "reset_password": {
            if(target.status === "terminated") {
                throw new AccountError(" This person has left, so their account can't be reset.", 409);

            } 
            // A reset hands the actor a working login for that person, so it must never cross into
      // authority the actor doesn't hold. Disabling and signing out stay allowed on any account:
      // those are the defensive moves you need if a privileged account is compromised.
      const actor = await Employee.findById(actorId).select("capabilities").lean<Pick<EmployeeDoc, "capabilities">>();
      const blocked = resetBlockedBy(actor?.capabilities ?? [], target.capabilities ?? []);
      if(blocked){
        throw new AccountError(
            "This account holds broader access than you do, so IT can;t reset its password. It must be recovered with the server's break-glass command.",
            403
        );
      }
      tempPassword = generateTempPassword();
      await Employee.updateOne(
        {_id: targetId },
        {
            $set: {
                passwordHash: await hashPassword(tempPassword),
                mustChangePassword: true,
                failedLoginCount: 0,
                lockedUntil: null,
            },
            $inc: {sessionVersion: 1},
        }
      );
      break;
        }
    
        case "unlock":
            await Employee.updateOne({ _id: targetId}, {$set: {failedLoginCount: 0, lockedUntil: null } } );
            break;
        case "disable":
            await Employee.updateOne({ _id: targetId}, {$set: {accountDisabled: true}, $inc: {sessionVersion: 1}});
            break;
        case "enable":
            await Employee.updateOne({ _id: targetId }, {$set: {accountDisabled: false, failedLoginCount: 0, lockUntil: null }});
            break;

        case "revoke_sessions":
            await Employee.updateOne({ _id: targetId}, {$inc: {sessionVersion: 1 } });
            break;
    }

    await AuditLog.create({
        actorId,
        action: AUDIT_ACTION[action],
        targetEmployeeId: target._id,
        scope: "system",
        metadata: {},
    });

    return {tempPassword };
}