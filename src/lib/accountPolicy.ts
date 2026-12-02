import { SCOPES, type Capability, type CapabilityGrant, type Scope } from "@/types/capabilities";
/**
 * Account-security rules as pure functions (no database, no clock unless passed in), so the
 * security-critical logic can be tested exhaustively and read in one place.
 */

// ---------------------------------------------------------------- sign-in throttling
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;

export function isLocked(lockedUntil: Date | null | undefined, now: Date = new Date()): boolean {
    return !!lockedUntil && lockedUntil.getTime() > now.getTime();
}


export function lockedUntilAfterFailure(failedCount: number, now: Date = new Date()): Date | null {
    if(failedCount < MAX_FAILED_ATTEMPTS)return null;
    return new Date(now.getTime() + LOCK_MINUTES * 60_000); 
}

 // ------------------------------------------------------------------------- sessions
/**
 * A signed session token is only honoured while the account behind it is still in good
 * standing. Signature checks alone can't revoke anything, because a JWT stays "valid" until
 * it expires; comparing against the account's current sessionVersion is what makes
 * "sign out everywhere" and "disable account" take effect on the very next request.
 *
 * Tokens issued before versions existed carry none and are treated as version 0.
 */
export function sessionIsVaild(
    tokenVersion: number | undefined,
    account: {sessionVersion?: number; accountDisabled?: boolean; status: string } | null
): boolean {
    if(!account) return false;
    if(account.accountDisabled) return false;
    if(account.status === "terminated") return false;
    return (tokenVersion ?? 0) === (account.sessionVersion ?? 0);
}

const RANK: Record<Scope, number> = Object.fromEntries(SCOPES.map((s, i) => [s, i])) as Record<Scope, number>
const ORG_RANK = RANK.org;

/**
 * Would resetting this person's password hand the actor powers they don't already have?
 *
 * A password reset gives whoever performs it the ability to sign in as that person. So an
 * administrator must never reset an account holding broad (org- or system-scope) authority
 * that they don't hold themselves, or "IT admin" quietly becomes "HR admin" (and the reverse).
 * Returns the first capability that blocks the reset, or null if it is safe.
 *
 * Only org/system grants are compared: team- and self-scope authority is ordinary and doesn't
 * make an account a takeover target. `directory.view` is held org-wide by everyone, so it's ignored.
 */
export function resetBlockedBy(
    actor: ReadonlyArray<Pick<CapabilityGrant, "key" | "scope" >>,
    target: ReadonlyArray<Pick<CapabilityGrant, "key" | "scope">>
): Capability | null {
    for(const t of target){
    if(RANK[t.scope]< ORG_RANK) continue;
    if(t.key === "directory.view") continue;
    const covered = actor.some((a) => a.key === t.key && RANK[a.scope] >= RANK[t.scope]);
    if(!covered) return t.key;
    }
    return null;
}