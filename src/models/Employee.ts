import { Schema, model, models, Types, type Document  } from "mongoose";
import type { Capability, Scope } from "../types/capabilities";

export type EmploymentStatus = "active" | "on_leave" | "offboarding" | "terminated"; 

export interface CapabilityGrantDoc {
    key: Capability;
    scope: Scope;
    grantedAt: Date;
    grantedBy: Types.ObjectId | null;
}

export interface EmployeeDoc extends Document {
    name: string;
    email: string;
    passwordHash: string;
  /** True for accounts created with a temporary password; the user must choose their own before using the app. */
    mustChangePassword: boolean;

    /** IT can switch an account off without touching the employment record (e.g. a suspected compromise). */
    accountDisabled: boolean;
    /** Bumped to sign the person out everywhere at once: every session token carries the version it was issued under. */
    sessionVersion: number;
    failedLoginCount: number;
    lockedUntil: Date | null;
    lastLoginAt: Date | null;
    title: string;
    department: string;

    // Reporting graph. managerId is the primary line used for the default
  // "team" scope walk. dottedLineManagerIds lets someone additionally
  // report to, say, a project lead without changing their primary chain.
  // actingManagerId temporarily redirects team-scope approvals (e.g.
  // while the primary manager is on leave) without editing managerId.
  managerId: Types.ObjectId | null;
  dottedLineManagerIds: Types.ObjectId[];
  actingManagerId: Types.ObjectId | null;
  actingManagerUntil: Date | null;

  capabilities: CapabilityGrantDoc[];

  leaveBalance: {
    earned: number;
    casual: number;
    sick: number;
  }

  shiftStart: string; // "HH:MM", used by the attendance rule engine
  joinedAt: Date;
  status: EmploymentStatus;
  lastWorkingDay: Date | null; // set once offboarding starts

  ctcAnnual: number //stored only where payroll capability reaches - see README

  createdAt: Date;
  updatedAt: Date;
}

const capabilityGrantSchema = new Schema<CapabilityGrantDoc>(
    {
       key: { type:String , required: true},
       scope: {type: String, required: true, enum: [ "self", "team", "org", "system",] },
       grantedAt: {type: Date, default: () => new Date() },
       grantedBy: {type: Schema.Types.ObjectId, ref: "Employee", default: null },
     
    },
    {_id: false }
);

const employeeSchema = new Schema<EmployeeDoc>(
{
    name: {type: String, required: true, trim: true },
    email: {type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: {type: String, required: true },
    mustChangePassword: {type: Boolean, default: false},
    accountDisabled: {type: Boolean, default: false },
    sessionVersion: {type: Number, default: 0 },
    failedLoginCount: {type: Number, default: 0},
    lockedUntil: {type:Date, default: null},
    department: {type: String, required: true },
    managerId: {type: Schema.Types.ObjectId, ref: "Employee", default: null },
    dottedLineManagerIds: [{ type: Schema.Types.ObjectId, ref: "Employee" }],
    actingManagerId: {type: Schema.Types.ObjectId, ref: "Employee", default: null},
    actingManagerUntil: {type: Date, default: null },

    capabilities: {type: [capabilityGrantSchema ], default: [] },

    leaveBalance: {
        earned: {type: Number, default: 6 },
        casual: {type: Number, default: 6 },
        sick: {type: Number, default: 6 },
    },

    shiftStart: {type: String, default:"09:30"},
    joinedAt: {type: Date, required: true },
    status: {
        type:String,
        enum: ["active", "on_leave", "offboarding", "terminated"],
        default: "active",
    },

    lastWorkingDay: {type: Date, default: null },

    ctcAnnual: {type: Number, required: true },
    },
  {timestamps: true }
);

employeeSchema.index({managerId: 1 });
employeeSchema.index({department: 1 });

// Never let a password hash leak into an API response by accident.
employeeSchema.set("toJSON", {
    transform(_doc, ret) {
        const {passwordHash: _passwordHash, ...rest } = ret as unknown as Record<string, unknown >;
        return rest;
    },
})


export const Employee = models.Employee || model<EmployeeDoc>("Employee", employeeSchema);


