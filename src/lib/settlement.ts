import { BASIC_SHARE, PF_RATE, PROFESSIONAL_TAX, TDS_RATE, computePay, monthBounds } from "./payroll";
import type { LeaveReason } from "@/models/OffboardingCase";

const DAY_MS = 86400000;
const round2 = (n: number) => Math.round(n * 100) / 100;

export const NOTICE_PERIOD_DAYS = 30;

export function noticeShortfallDays(args: {
    reason: LeaveReason;
    noticeGivenMs: number;
    lwdMs: number;
    waived: boolean;
}): number {
    if(args.reason !== "resignation" || args.waived) return 0;
    const served = Math.max(0, Math.floor((args.lwdMs - args.noticeGivenMs) / DAY_MS));
    return Math.max(0, NOTICE_PERIOD_DAYS - served);
}

export interface SettlementInputs {
    ctcAnnual: number;
    joinedMs: number;
  /** The last working day (00:00 UTC of that date). Pay includes this day. */
    lwdMs: number;
    noticeGivenMs: number;
    reason: LeaveReason;
    noticeWaived: boolean;
  /** Unused earned leave, in days, at the time of leaving. */
    earnedLeaveDays: number;
  /** Exclusive limit for judging attendance: start of today, or the day after the last working day if that's past. */
    asOfMs: number;
    statusByDay: Map<number, string>;
    approvedLeaves: Array<{fromMs: number; days: number }>;
    holidays: ReadonlySet<number>;
}

export interface SettlementBreakdown {
  /** The month of the last working day, "YYYY-MM". */
    month: string;
    weekdaysInMonth: number;
    preJoinDays: number;
    postExitDays: number;
    unpaidDays: number;
    gross: number;
    lopDeduction: number;
    joiningDeduction: number;
    exitDeduction: number;
  /** Pay for the final month, up to and including the last working day. */
    earnedGross: number;
    leaveDays: number;
    leaveEncashment: number;
    noticeShortfallDays: number;
    noticeRecovery: number;
  /** earnedGross + leaveEncashment - noticeRecovery */
    grossDue: number;
    providentFund: number;
    professionalTax: number;
    tds: number;
  /** What is paid out. Never negative. */
    net: number;
    recoverable: number;
}

/**
 * Final settlement: the last month's pay, plus unused earned leave, minus any notice shortfall,
 * minus deductions. Every figure is rounded to paise first and the totals are derived from the
 * rounded parts, so the printed lines always add up exactly.
 *
 * Invariant: grossDue - providentFund - professionalTax - tds === net - recoverable.
 */
export function computeSettlement(i: SettlementInputs): SettlementBreakdown {
    const lwd = new Date(i.lwdMs);
    const {startMs, endMs} = monthBounds(lwd.getUTCFullYear(), lwd.getUTCMonth() + 1);

    const base = computePay({
        ctcAnnual: i.ctcAnnual,
        joinedMs: i.joinedMs,
        monthStartMs: startMs,
        monthEndMs: endMs,
        asOfMs:i.asOfMs,
        statusByDay: i.statusByDay,
        approvedLeaves: i.approvedLeaves,
        holidays: i.holidays,
        exitEndMs: i.lwdMs  + DAY_MS,
    });

    const dayRate = base.weekdaysInMonth > 0 ? base.gross / base.weekdaysInMonth: 0;
    const leaveDays = Math.max(0, i.earnedLeaveDays);
    const leaveEncashment = round2(dayRate * leaveDays);

    const shortfall = noticeShortfallDays({
        reason: i.reason,
        noticeGivenMs: i.noticeGivenMs,
        lwdMs: i.lwdMs,
        waived: i.noticeWaived,
    });
    const noticeRecovery = round2((base.gross / 30) * shortfall);

    const grossDue = round2(base.earnedGross + leaveEncashment - noticeRecovery);

    let providentFund = 0;
    let professionalTax = 0;
    let tds = 0;
    let net = 0;
    let recoverable = 0;

    if(grossDue <=0){
        recoverable = round2(-grossDue);
    }else {
        const basic = round2(base.earnedGross * BASIC_SHARE);
        providentFund = round2(basic * PF_RATE);
        professionalTax = base.earnedGross > 0 ? PROFESSIONAL_TAX: 0;
        tds = round2(Math.max(0, (grossDue - providentFund) * TDS_RATE));
        const raw = round2(grossDue - providentFund - professionalTax - tds);
        net = Math.max(0,raw);
        recoverable = raw < 0 ? round2(-raw) : 0;
    }

    return {
        month: `${lwd.getUTCFullYear()} - ${String(lwd.getUTCMonth() + 1).padStart(2, "0")}`,
        weekdaysInMonth: base.weekdaysInMonth,
        preJoinDays: base.preJoinDays,
        postExitDays: base.postExitDays,
        unpaidDays: base.unpaidDays,
        gross: base.gross,
        lopDeduction: base.lopDeduction,
        joiningDeduction: base.joiningDeduction,
        exitDeduction: base.exitDeduction,
        earnedGross: base.earnedGross,
        leaveDays,
        leaveEncashment,
        noticeShortfallDays: shortfall,
        noticeRecovery,
        grossDue,
        providentFund,
        professionalTax,
        tds,
        net,
        recoverable,
    };
}

/** Are two settlements the same figures? Used to detect that something changed after HR approved one. */
export function sameSettlement(a: Record<string, unknown>, b: SettlementBreakdown): boolean {
    const keys = Object.keys(b) as Array<keyof SettlementBreakdown>;
    return keys.every((k) => a[k] === b[k]);

}