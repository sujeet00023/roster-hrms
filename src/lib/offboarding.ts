import { Types } from "mongoose";
import { connectDB } from "./db";
import { can, resolveScope } from "./authorize";
import { descendantIds, reportingPairs } from "./employees";
import { TASKS,completionBlockers,shapeForViewer, validateDates, taskKeysFor, type CaseView, type FullCase, type TaskView, type ViewerRoles } from "./offboardingRules";
import { computeSettlement, sameSettlement, SettlementBreakdown } from "./settlement";
import { localDayStart } from "./time";
import { Attendance, type AttendanceDoc } from "@/models/Attendance";
import { AuditLog } from "@/models/AuditLog";
import { Device, type DeviceDoc } from "@/models/Device";
import { Employee, type EmployeeDoc } from "@/models/Employee";
import { Holiday, type HolidayDoc } from "@/models/Holiday";
import { LeaveRequest, type LeaveRequestDoc } from "@/models/LeaveRequest";
import { LEAVE_REASONS, OffboardingCase, type LeaveReason, type OffboardingCaseDoc } from "@/models/OffboardingCase";

const DAY_MS = 86400000;

export class OffboardError extends Error {
  constructor(
    message: string,
    public status: number,
    public details: string[] = []
  ) {
    super(message);
  }
}

export { LEAVE_REASONS };

// ------------------------------------------------------------------------------ roles
export async function canOffboard(actorId: string): Promise<boolean> {
  return (await resolveScope(actorId, "employee.offboard")).scope === "org";
}

/**
 * What this person is, in relation to this particular case. Nobody has any role on their own
 * offboarding - not even an HR administrator - so you can't run your own exit.
 */
async function rolesFor(actorId: string, employeeId: string): Promise<ViewerRoles> {
  if (actorId === employeeId) return { hr: false, manager: false, it: false };
  const [hr, it, manager] = await Promise.all([
    canOffboard(actorId),
    resolveScope(actorId, "account.deactivate").then((s) => s.scope === "system"),
    can(actorId, "team.view", employeeId, { silent: true }),
  ]);
  return { hr, it, manager };
}

/** Capabilities this person is the only active holder of: letting them go would leave nobody able to use it. */
async function soleHolderOf(employeeId: string): Promise<string[]> {
  const me = await Employee.findById(employeeId).select("capabilities").lean<Pick<EmployeeDoc, "capabilities">>();
  const checks: Array<[string, string]> = [
    ["employee.offboard", "org"],
    ["payroll.run", "org"],
    ["account.provision", "system"],
  ];
  const out: string[] = [];
  for (const [key, scope] of checks) {
    if (!me?.capabilities.some((g) => g.key === key && g.scope === scope)) continue;
    const others = await Employee.countDocuments({
      _id: { $ne: new Types.ObjectId(employeeId) },
      status: { $in: ["active", "on_leave"] },
      accountDisabled: { $ne: true },
      capabilities: { $elemMatch: { key, scope } },
    });
    if (others === 0) out.push(key);
  }
  return out;
}

// ------------------------------------------------------------------------- settlement
async function liveSettlement(c: OffboardingCaseDoc): Promise<{ live: SettlementBreakdown; isEstimate: boolean } | null> {
  const emp = await Employee.findById(c.employeeId).select("ctcAnnual joinedAt leaveBalance").lean<EmployeeDoc>();
  if (!emp) return null;

  const lwdMs = new Date(c.lastWorkingDay).getTime();
  const lwd = new Date(lwdMs);
  const startMs = Date.UTC(lwd.getUTCFullYear(), lwd.getUTCMonth(), 1);
  const endMs = Date.UTC(lwd.getUTCFullYear(), lwd.getUTCMonth() + 1, 1);
  const todayMs = localDayStart().getTime();

  const [rows, leaves, holidays] = await Promise.all([
    Attendance.find({ employeeId: c.employeeId, date: { $gte: new Date(startMs), $lt: new Date(endMs) } })
      .select("date status")
      .lean<AttendanceDoc[]>(),
    LeaveRequest.find({
      employeeId: c.employeeId,
      status: "approved",
      from: { $gte: new Date(startMs - 45 * DAY_MS), $lt: new Date(endMs) },
    }).lean<LeaveRequestDoc[]>(),
    Holiday.find({ date: { $gte: new Date(startMs), $lt: new Date(endMs) } }).lean<HolidayDoc[]>(),
  ]);

  // Until the last working day has fully passed this is only an estimate: days still to come can't be judged.
  const isEstimate = todayMs <= lwdMs;
  const live = computeSettlement({
    ctcAnnual: emp.ctcAnnual,
    joinedMs: new Date(emp.joinedAt).getTime(),
    lwdMs,
    noticeGivenMs: new Date(c.noticeGivenOn).getTime(),
    reason: c.reason,
    noticeWaived: c.noticeWaived,
    earnedLeaveDays: emp.leaveBalance?.earned ?? 0,
    asOfMs: isEstimate ? todayMs : lwdMs + DAY_MS,
    statusByDay: new Map(rows.map((r) => [new Date(r.date).getTime(), r.status])),
    approvedLeaves: leaves.map((l) => ({ fromMs: new Date(l.from).getTime(), days: l.days })),
    holidays: new Set(holidays.map((h) => new Date(h.date).getTime())),
  });
  return { live, isEstimate };
}

function settlementState(c: OffboardingCaseDoc, live: SettlementBreakdown) {
  const approved = !!c.settlement;
  const stale = approved && !sameSettlement(c.settlement!.figures, live);
  return { approved, stale, approvedAt: c.settlement?.approvedAt ?? null };
}

// ----------------------------------------------------------------------------- the case
async function buildFull(c: OffboardingCaseDoc, roles: ViewerRoles): Promise<FullCase> {
  const employeeId = c.employeeId.toString();
  const emp = await Employee.findById(c.employeeId).select("name title department managerId").lean<EmployeeDoc>();
  if (!emp) throw new OffboardError("Employee not found.", 404);

  const devices = await Device.find({ assignedTo: c.employeeId }).sort({ assetTag: 1 }).lean<DeviceDoc[]>();

  // HR-only facts are loaded only for HR, so nothing sensitive is even fetched for anyone else.
  let directReports: FullCase["directReports"] = [];
  let reassignOptions: FullCase["reassignOptions"] = [];
  let settlement: FullCase["settlement"] = null;

  if (roles.hr) {
    const reports = await Employee.find({ managerId: c.employeeId, status: { $ne: "terminated" } })
      .select("name")
      .sort({ name: 1 })
      .lean<Pick<EmployeeDoc, "_id" | "name">[]>();
    directReports = reports.map((r) => ({ id: r._id.toString(), name: r.name }));

    if (reports.length > 0) {
      const blocked = descendantIds(employeeId, await reportingPairs());
      blocked.add(employeeId);
      const candidates = await Employee.find({ status: { $in: ["active", "on_leave"] } })
        .select("name title")
        .sort({ name: 1 })
        .lean<Pick<EmployeeDoc, "_id" | "name" | "title">[]>();
      const suggested = emp.managerId?.toString();
      reassignOptions = candidates
        .filter((p) => !blocked.has(p._id.toString()))
        .map((p) => ({ id: p._id.toString(), name: p.name, title: p.title, suggested: p._id.toString() === suggested }));
    }

    const live = await liveSettlement(c);
    if (live) settlement = { live: live.live, isEstimate: live.isEstimate, ...settlementState(c, live.live) };
  }

  const manualDone = new Map(c.manualDone.map((m) => [m.key, m.at]));
  const tasks: TaskView[] = c.taskKeys.flatMap((key) => {
    const def = TASKS[key];
    if (!def) return [];
    let done: boolean;
    let doneAt: Date | null = null;
    if (key === "it.devices") done = devices.length === 0;
    else if (key === "hr.reports") done = roles.hr ? directReports.length === 0 : false;
    else if (key === "hr.settlement") done = roles.hr ? !!settlement?.approved && !settlement.stale : false;
    else {
      done = manualDone.has(key);
      doneAt = manualDone.get(key) ?? null;
    }
    return [{ key, title: def.title, help: def.help, owner: def.owner, kind: def.kind, done, doneAt }];
  });

  return {
    id: c._id.toString(),
    status: c.status,
    employee: { id: employeeId, name: emp.name, title: emp.title, department: emp.department },
    lastWorkingDay: c.lastWorkingDay,
    reason: c.reason,
    noticeGivenOn: c.noticeGivenOn,
    noticeWaived: c.noticeWaived,
    tasks,
    directReports,
    reassignOptions,
    devices: devices.map((d) => ({ assetTag: d.assetTag, deviceModel: d.deviceModel })),
    settlement,
    accessCut: !!c.accessCutAt,
    completedAt: c.completedAt,
  };
}

/** A case as this viewer is allowed to see it, or null if they have no part in it. */
export async function getCaseView(actorId: string, caseId: string): Promise<CaseView | null> {
  await connectDB();
  if (!Types.ObjectId.isValid(caseId)) return null;
  const c = await OffboardingCase.findById(caseId).lean<OffboardingCaseDoc>();
  if (!c) return null;

  const roles = await rolesFor(actorId, c.employeeId.toString());
  if (!roles.hr && !roles.manager && !roles.it) return null;

  return shapeForViewer(await buildFull(c, roles), roles);
}

// ---------------------------------------------------------------------------- starting
export interface StartInput {
  employeeId: string;
  reason: LeaveReason;
  noticeGivenOn: Date;
  lastWorkingDay: Date;
  noticeWaived: boolean;
  cutAccessNow: boolean;
}

export async function startOffboarding(actorId: string, input: StartInput): Promise<{ id: string }> {
  await connectDB();
  if (!(await canOffboard(actorId))) throw new OffboardError("You don't have permission to offboard people.", 403);
  if (!Types.ObjectId.isValid(input.employeeId)) throw new OffboardError("Choose someone from the list.", 400);
  if (input.employeeId === actorId) {
    throw new OffboardError("You can't offboard yourself. Another HR administrator needs to do it.", 400);
  }

  const emp = await Employee.findById(input.employeeId).select("status joinedAt");
  if (!emp) throw new OffboardError("Employee not found.", 404);
  if (emp.status !== "active" && emp.status !== "on_leave") {
    throw new OffboardError(emp.status === "offboarding" ? "They're already being offboarded." : "They have already left.", 409);
  }

  const dateError = validateDates({
    joinedMs: new Date(emp.joinedAt).getTime(),
    noticeGivenMs: input.noticeGivenOn.getTime(),
    lwdMs: input.lastWorkingDay.getTime(),
    todayMs: localDayStart().getTime(),
  });
  if (dateError) throw new OffboardError(dateError, 400);

  const sole = await soleHolderOf(input.employeeId);
  if (sole.length > 0) {
    throw new OffboardError(
      "They are the only person who holds an administrator capability, so they can't leave until someone else does.",
      409,
      sole.map((k) => `Only holder of "${k}"`)
    );
  }

  const hasReports = (await Employee.countDocuments({ managerId: emp._id, status: { $ne: "terminated" } })) > 0;
  const now = new Date();

  let created;
  try {
    created = await OffboardingCase.create({
      employeeId: emp._id,
      initiatedBy: new Types.ObjectId(actorId),
      reason: input.reason,
      noticeGivenOn: input.noticeGivenOn,
      lastWorkingDay: input.lastWorkingDay,
      noticeWaived: input.reason === "resignation" ? input.noticeWaived : false,
      taskKeys: taskKeysFor(hasReports),
      accessCutAt: input.cutAccessNow ? now : null,
    });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw new OffboardError("They're already being offboarded.", 409);
    throw err;
  }

  try {
    await Employee.updateOne(
      { _id: emp._id },
      {
        $set: {
          status: "offboarding",
          lastWorkingDay: input.lastWorkingDay,
          ...(input.cutAccessNow ? { accountDisabled: true } : {}),
        },
        ...(input.cutAccessNow ? { $inc: { sessionVersion: 1 } } : {}),
      }
    );
  } catch (err) {
    await OffboardingCase.deleteOne({ _id: created._id });
    throw err;
  }

  await AuditLog.create({
    actorId,
    action: "offboarding.start",
    targetEmployeeId: emp._id,
    scope: "org",
    metadata: { reason: input.reason, accessCut: input.cutAccessNow },
  });
  return { id: created.id };
}

// ---------------------------------------------------------------------------- actions
export type CaseAction =
  | { type: "update_dates"; lastWorkingDay: Date; noticeGivenOn: Date; noticeWaived: boolean }
  | { type: "cancel" }
  | { type: "approve_settlement" }
  | { type: "reassign_reports"; newManagerId: string }
  | { type: "complete_task"; key: string }
  | { type: "complete" };

export async function performCaseAction(actorId: string, caseId: string, action: CaseAction): Promise<{ moved?: number }> {
  await connectDB();
  if (!Types.ObjectId.isValid(caseId)) throw new OffboardError("Case not found.", 404);
  const c = await OffboardingCase.findById(caseId).lean<OffboardingCaseDoc>();
  if (!c) throw new OffboardError("Case not found.", 404);

  const employeeId = c.employeeId.toString();
  const roles = await rolesFor(actorId, employeeId);
  if (!roles.hr && !roles.manager && !roles.it) throw new OffboardError("Case not found.", 404);

  if (c.status !== "in_progress") {
    throw new OffboardError(`This case is already ${c.status === "completed" ? "completed" : "cancelled"}.`, 409);
  }

  const needHr = () => {
    if (!roles.hr) throw new OffboardError("Only HR can do that.", 403);
  };
  const audit = (act: string, metadata: Record<string, unknown> = {}) =>
    AuditLog.create({ actorId, action: act, targetEmployeeId: c.employeeId, scope: "org", metadata });
  const todayMs = localDayStart().getTime();
  const lwdMs = new Date(c.lastWorkingDay).getTime();

  switch (action.type) {
    case "update_dates": {
      needHr();
      const emp = await Employee.findById(c.employeeId).select("joinedAt");
      if (!emp) throw new OffboardError("Employee not found.", 404);
      const err = validateDates({
        joinedMs: new Date(emp.joinedAt).getTime(),
        noticeGivenMs: action.noticeGivenOn.getTime(),
        lwdMs: action.lastWorkingDay.getTime(),
        todayMs,
      });
      if (err) throw new OffboardError(err, 400);

      await OffboardingCase.updateOne(
        { _id: c._id, status: "in_progress" },
        {
          $set: {
            lastWorkingDay: action.lastWorkingDay,
            noticeGivenOn: action.noticeGivenOn,
            noticeWaived: c.reason === "resignation" ? action.noticeWaived : false,
            // Different dates mean different money, so any earlier approval no longer applies.
            settlement: null,
          },
        }
      );
      await Employee.updateOne({ _id: c.employeeId }, { $set: { lastWorkingDay: action.lastWorkingDay } });
      await audit("offboarding.update");
      return {};
    }

    case "cancel": {
      needHr();
      const claimed = await OffboardingCase.findOneAndUpdate(
        { _id: c._id, status: "in_progress" },
        { $set: { status: "cancelled", cancelledAt: new Date() } }
      );
      if (!claimed) throw new OffboardError("This case was just changed by someone else.", 409);
      await Employee.updateOne(
        { _id: c.employeeId },
        {
          $set: { status: "active", lastWorkingDay: null, ...(c.accessCutAt ? { accountDisabled: false, failedLoginCount: 0, lockedUntil: null } : {}) },
        }
      );
      await audit("offboarding.cancel");
      return {};
    }

    case "approve_settlement": {
      needHr();
      if (todayMs <= lwdMs) {
        throw new OffboardError("The settlement can be approved once the last working day has passed.", 400);
      }
      const live = await liveSettlement(c);
      if (!live) throw new OffboardError("Employee not found.", 404);
      await OffboardingCase.updateOne(
        { _id: c._id, status: "in_progress" },
        { $set: { settlement: { approvedAt: new Date(), approvedBy: new Types.ObjectId(actorId), figures: live.live } } }
      );
      await audit("offboarding.settlement_approved");
      return {};
    }

    case "reassign_reports": {
      needHr();
      if (!Types.ObjectId.isValid(action.newManagerId)) throw new OffboardError("Choose a manager from the list.", 400);
      if (action.newManagerId === employeeId) throw new OffboardError("They can't be their own replacement.", 400);

      const blocked = descendantIds(employeeId, await reportingPairs());
      if (blocked.has(action.newManagerId)) {
        throw new OffboardError("Choose someone outside their own team. Otherwise a person would end up reporting to themselves.", 400);
      }
      const manager = await Employee.findOne({ _id: action.newManagerId, status: { $in: ["active", "on_leave"] } }).select("_id");
      if (!manager) throw new OffboardError("Choose a manager who is currently active.", 400);

      const result = await Employee.updateMany(
        { managerId: c.employeeId, status: { $ne: "terminated" } },
        { $set: { managerId: manager._id } }
      );
      if (result.modifiedCount === 0) throw new OffboardError("Nobody reports to them.", 400);
      await audit("offboarding.reports_reassigned", { moved: result.modifiedCount });
      return { moved: result.modifiedCount };
    }

    case "complete_task": {
      const def = TASKS[action.key];
      if (!def || !c.taskKeys.includes(action.key)) throw new OffboardError("That step isn't part of this case.", 400);
      if (def.kind !== "manual") {
        throw new OffboardError("That step is completed automatically when the real-world condition is met.", 400);
      }
      const allowed = def.owner === "hr" ? roles.hr : def.owner === "manager" ? roles.manager || roles.hr : roles.it;
      if (!allowed) throw new OffboardError("That step belongs to someone else.", 403);

      const done = await OffboardingCase.updateOne(
        { _id: c._id, status: "in_progress", "manualDone.key": { $ne: action.key } },
        { $push: { manualDone: { key: action.key, by: new Types.ObjectId(actorId), at: new Date() } } }
      );
      if (done.modifiedCount > 0) await audit("offboarding.task_done", { step: action.key });
      return {};
    }

    case "complete": {
      needHr();
      const full = await buildFull(c, roles);
      const blockers = completionBlockers({
        lwdMs,
        todayMs,
        tasks: full.tasks.map((t) => ({ key: t.key, done: t.done })),
        soleHolderOf: await soleHolderOf(employeeId),
      });
      if (blockers.length > 0) throw new OffboardError("This can't be completed yet.", 409, blockers);

      // Claim the case first: if two people click at once, exactly one gets past this line.
      const now = new Date();
      const claimed = await OffboardingCase.findOneAndUpdate(
        { _id: c._id, status: "in_progress" },
        { $set: { status: "completed", completedAt: now, completedBy: new Types.ObjectId(actorId) } }
      );
      if (!claimed) throw new OffboardError("This case was just completed by someone else.", 409);

      try {
        await Employee.updateOne(
          { _id: c.employeeId },
          { $set: { status: "terminated", accountDisabled: true, lastWorkingDay: c.lastWorkingDay }, $inc: { sessionVersion: 1 } }
        );
      } catch (err) {
        await OffboardingCase.updateOne({ _id: c._id }, { $set: { status: "in_progress", completedAt: null, completedBy: null } });
        throw err;
      }

      await LeaveRequest.updateMany(
        { employeeId: c.employeeId, status: "pending" },
        { $set: { status: "cancelled", decidedAt: now, decisionNote: "Cancelled because they left the company." } }
      );
      await Employee.updateMany({ actingManagerId: c.employeeId }, { $set: { actingManagerId: null, actingManagerUntil: null } });
      await audit("offboarding.complete");
      return {};
    }
  }
}

// ----------------------------------------------------------------------------- lists
export interface CaseSummary {
  id: string;
  employee: { id: string; name: string; title: string; department: string };
  lastWorkingDay: Date;
  status: OffboardingCaseDoc["status"];
  done: number;
  total: number;
  completedAt: Date | null;
}

async function namesFor(ids: Types.ObjectId[]) {
  const people = await Employee.find({ _id: { $in: ids } })
    .select("name title department")
    .lean<Pick<EmployeeDoc, "_id" | "name" | "title" | "department">[]>();
  return new Map(people.map((p) => [p._id.toString(), p]));
}

/** HR's overview. Null when the viewer isn't HR. */
export async function listCases(actorId: string): Promise<{ active: CaseSummary[]; recent: CaseSummary[] } | null> {
  await connectDB();
  if (!(await canOffboard(actorId))) return null;

  const [active, recent] = await Promise.all([
    OffboardingCase.find({ status: "in_progress" }).sort({ lastWorkingDay: 1 }).lean<OffboardingCaseDoc[]>(),
    OffboardingCase.find({ status: "completed" }).sort({ completedAt: -1 }).limit(10).lean<OffboardingCaseDoc[]>(),
  ]);
  const names = await namesFor([...active, ...recent].map((c) => c.employeeId));
  const hr: ViewerRoles = { hr: true, manager: false, it: false };

  const toSummary = (c: OffboardingCaseDoc, done: number, total: number): CaseSummary | null => {
    const p = names.get(c.employeeId.toString());
    if (!p) return null;
    return {
      id: c._id.toString(),
      employee: { id: p._id.toString(), name: p.name, title: p.title, department: p.department },
      lastWorkingDay: c.lastWorkingDay,
      status: c.status,
      done,
      total,
      completedAt: c.completedAt,
    };
  };

  const activeSummaries = (
    await Promise.all(
      active.map(async (c) => {
        const full = await buildFull(c, hr);
        return toSummary(c, full.tasks.filter((t) => t.done).length, full.tasks.length);
      })
    )
  ).filter((x): x is CaseSummary => x !== null);

  const recentSummaries = recent
    .map((c) => toSummary(c, c.taskKeys.length, c.taskKeys.length))
    .filter((x): x is CaseSummary => x !== null);

  return { active: activeSummaries, recent: recentSummaries };
}

export interface LeaverRow {
  caseId: string;
  name: string;
  title: string;
  department: string;
  lastWorkingDay: Date;
  devicesToCollect: number;
  itDone: number;
  itTotal: number;
}

/** IT's view of who is leaving: dates, devices and IT's own steps. Never the reason or any money. */
export async function listLeavers(actorId: string): Promise<LeaverRow[] | null> {
  await connectDB();
  if ((await resolveScope(actorId, "account.deactivate")).scope !== "system") return null;

  const cases = await OffboardingCase.find({ status: "in_progress" }).sort({ lastWorkingDay: 1 }).lean<OffboardingCaseDoc[]>();
  const names = await namesFor(cases.map((c) => c.employeeId));

  return Promise.all(
    cases.flatMap((c) => {
      const p = names.get(c.employeeId.toString());
      if (!p) return [];
      return [
        (async () => {
          const devices = await Device.countDocuments({ assignedTo: c.employeeId });
          const itKeys = c.taskKeys.filter((k) => TASKS[k]?.owner === "it");
          const itDone = itKeys.filter((k) => (k === "it.devices" ? devices === 0 : c.manualDone.some((m) => m.key === k))).length;
          return {
            caseId: c._id.toString(),
            name: p.name,
            title: p.title,
            department: p.department,
            lastWorkingDay: c.lastWorkingDay,
            devicesToCollect: devices,
            itDone,
            itTotal: itKeys.length,
          };
        })(),
      ];
    })
  );
}

/** For the team view: which of these people are leaving, and the case to open. */
export async function getLeavingMap(ids: Types.ObjectId[]): Promise<Map<string, { caseId: string; lastWorkingDay: Date }>> {
  await connectDB();
  const cases = await OffboardingCase.find({ employeeId: { $in: ids }, status: "in_progress" })
    .select("employeeId lastWorkingDay")
    .lean<OffboardingCaseDoc[]>();
  return new Map(cases.map((c) => [c.employeeId.toString(), { caseId: c._id.toString(), lastWorkingDay: c.lastWorkingDay }]));
}
