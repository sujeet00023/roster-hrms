import { Schema, model, models, Types, type Document } from "mongoose";

export const DEVICE_TYPES = ["laptop", "phone", "monitor", "tablet", "other"] as const;
export type DeviceType = (typeof DEVICE_TYPES)[number];

export interface DeviceDoc extends Document {
    assetTag: string;
    type: DeviceType;
    deviceModel: string;
    serialNumber: string | null;

    assignedTo: Types.ObjectId | null;
    assignedAt: Date | null;
}

const deviceSchema = new Schema<DeviceDoc>(
    {
        assetTag: {type: String, required: true, unique: true, trim: true, uppercase: true },
        type: {type: String, enum: DEVICE_TYPES, required: true },
        deviceModel: {type: String, default: null, trim: true},
        serialNumber: {type: String, default: null, trim: true },
        assignedTo: {type: Schema.Types.ObjectId, ref: "Employee", default: null },
    },
    {timestamps: true }
);

deviceSchema.index({ assignedTo: 1 });

export const Device = models.Device || model<DeviceDoc>("Device", deviceSchema);