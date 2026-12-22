import { Schema, model, models, Types, type Document } from "mongoose";

export const LEAVE_REASONS = ["resignation", "termination", "end_of_contract", "other"] as const;
export type LeaveReason = (typeof LEAVE_REASONS)[number];

export type CaseStatus = "in_progress" | "completed" | "cancelled";

export interface OffboardingCaseDoc extends Document {
    employeeId: Types.ObjectId;
    interfaceBy: Types.ObjectId;
    reason: LeaveReason;
  /** When notice was given (for non-resignations this is just the last working day). */
    noticeGivenOn: Date;
  /** HR may waive the notice-period recovery on a resignation. */
    lastWorkingDay: Date;
    noticeWaived: boolean;
    status: CaseStatus;
  /** Which checklist steps apply to this person, fixed when the case starts. */
    taskKeys: string[];
  /** Steps a person has ticked off. Verified steps (devices, reports, settlement) are never stored here. */
    manualDone: Array<{ key: string; by: Types.ObjectId; at: Date }>;
  /** Set if access was cut immediately when the case started (e.g. a termination). */
    accessCutAt: Date | null;
  /** The approved final settlement: the figures HR signed off on, to be matched again at completion. */
    settlement: {approvedAt: Date; approvedBy: Types.ObjectId; figures: Record<string, unknown >} | null;
    completedAt: Date | null;
    completedBy: Types.ObjectId | null;
    cancelledAt: Date | null;
}

const OffboardingCaseSchema = new Schema<OffboardingCaseDoc>(
    {
        employeeId: {type: Schema.Types.ObjectId, ref: "Employee", required: true },
        initiatedBy: { type: Schema.Types.ObjectId, ref: "Employee", required: true },
        reason: {type: String, enum: LEAVE_REASONS, required: true },
        noticeGivenOn: {type: Date, required: true },
        lastWorkingDay: {type: Date, required: true },
        noticeWaived: {type: Boolean, default: false },
        status: {type: String, enum: ["in_progress", "completed", "cancelled"], default: "in_progress" },
        taskKeys: {type: [String], default: []},
        manualDone:  {
            type: [
                new Schema(
                    {
                        key: {type: String, required: true },
                        by: {type: Schema.Types.ObjectId, ref:"Employee", required: true },
                        at: {type: Date, default: () => new Date() },
                    },
                    {_id: false }
                    
                ),
            ],
            default: [],
        },
        accessCutAt: {type: Date, default: null },
        settlement: {
            type: new Schema(
                {
                    approvedAt: {type: Date, required: true },
                    approvedBy: {type: Schema.Types.ObjectId, ref: "Employee", required: true },
                    figures: {type: Schema.Types.Mixed, required: true },
                },
                {_id: false }
            ),
            default: null,

        },
        completedAt: {type: Date, default: null },
        completedBy: {type: Schema.Types.ObjectId, ref:"Employee", default: null },
        cancelledAt: {type: Date, default: null }, 
    },
    {timestamps: true }
);
// A person can only have one case open at a time (finished or withdrawn ones don't count).
OffboardingCaseSchema.index(
    {employeeId: 1 },
    {unique: true, partialFilterExpression: {status: "in_progress" } }
);
OffboardingCaseSchema.index({status: 1, lastWorkingDay: 1});

export const OffboardingCase = models.OffboardingCase || model<OffboardingCaseDoc>("OffboardingCase", OffboardingCaseSchema);

