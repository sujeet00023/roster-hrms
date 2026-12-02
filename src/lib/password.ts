import { randomInt } from "node:crypto";
import bcrypt from "bcryptjs";

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";

/** A cryptographically random temporary password, shown once to the person creating the account. */
export function generateTempPassword(length = 12): string {
    let out = "";
    for (let i = 0; i < length; i++ ) out += ALPHABET[randomInt(ALPHABET.length)];
    return out;
}

export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 128;

const BCRYPT_ROUNDS = 12;

export async function hashPassword(plain: string): Promise<string> {
    return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plain, hash);
}

let dummy: Promise<string> | null = null;

/**
 * A real bcrypt hash of a throwaway password. Sign-in verifies against it when the email
 * doesn't exist, so "no such account" costs the same time as "wrong password" and response
 * timing can't be used to discover which emails are registered.
 */
export function dummyHash(): Promise<string> {
    dummy ??= hashPassword("no-account-timing-equaliser");
    return dummy;
}