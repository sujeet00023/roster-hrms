import { timeStamp } from "console";
import { Schema, model, models, Types, type Document } from "mongoose";

export const QUERY_LINES = ["gross", "unpaid_days", "joining", "provident_fund", "professional_tax", "income_tax", "net","other"] as const;
export type QueryLine = (typeof QUERY_LINES)[number];

export interface QueryMessage {
    by: Types.ObjectId;
    role: "employee" | "hr";
    body: string;
    at: Date;

}

export interface PayslipQueryDoc extends Document {
    ticketNo: number;
    employeeId: Types.ObjectId;
    month: string;
    payslipId: Types.ObjectId | null;
    isEstimate: boolean;
    line: QueryLine;
    
    snapshot: {
        gross: number;
        unpaidDays: number;
        earnedGross: number;
        providentFund: number;
        professionalTax: number;
        tds: number;
        net: number;
    };
    status: "open" | "resolved";
    messages: QueryMessage[];
    resolvedBy: Types.ObjectId | null;
    resolvedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
}

const messageSchema = new Schema<QueryMessage>(
    {
        by: {type: Schema.Types.ObjectId, ref: "Employee", required: true },
        role: {type: String, enum: ["employee", "hr"], required: true },
        body: {type: String, required: true, trim: true, maxlength: 1000 },
        at: {type: Date, default: () => new Date() },
    },
    {_id: false }
);

const num = {type: Number, required: true };

const payslipQuerySchema = new Schema<PayslipQueryDoc>(
    {
        ticketNo: {type: Number, required: true, unique: true },
        employeeId: {type: Schema.Types.ObjectId, ref: "Employee", required: true },
        month: {type: String, required: true, match: /^\d{4}-(0[1-9]|1[0-2])$/ },
        payslipId: {type: Schema.Types.ObjectId, ref: "PayslipRecord", default: null },
        isEstimate: {type: Boolean, default: false },
        line: {type: String, enum: QUERY_LINES, required: true },
        snapshot: {
            gross: num,
            unpaidDays: num,
            earnedGross: num,
            providentFund: num,
            professionalTax: num,
            tds: num,
            net: num,
        },
        status: {type: String, enum: ["open", "resolved"], default: "open" },
        messages: {type: [messageSchema], default: [] },
        resolvedBy: {type: Schema.Types.ObjectId, ref: "Employee", default: null },
        resolvedAt: {type: Date, default: null },
    },
        {timestamps: true }
);

payslipQuerySchema.index({employeeId: 1, createdAt: -1 });
payslipQuerySchema.index({status: 1, createdAt: 1 });

export const PayslipQuery = models.PayslipQuery || model<PayslipQueryDoc>("PayslipQuery", payslipQuerySchema);
