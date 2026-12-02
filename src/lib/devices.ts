import { Types } from "mongoose";
import { connectDB } from "./db";
import { assertCan, resolveScope } from "./authorize";
import { AuditLog } from "@/models/AuditLog";
import { DEVICE_TYPES, Device, type DeviceDoc, type DeviceType } from "@/models/Device";
import { Employee, type EmployeeDoc } from "@/models/Employee";

export class DeviceError extends Error {
    constructor(
        message: string,
        public status: number
    ) {
        super(message);
    }
}

export interface DeviceRow {
    id: string;
    assetTag: string;
    type: DeviceType,
    deviceModel: string;
    serialNumber: string | null;
    assignee: {id: string; name: string } | null;
    assignedAt: Date | null;
}

export interface DeviceInventory {
    devices: DeviceRow[];

    people: Array<{id: string; name: string; department: string }>;
}

export async function listDevices(actorId: string): Promise<DeviceInventory | null > {
    await connectDB();
    const scope = await resolveScope(actorId, "device.assign");
    if(scope.scope !== "system") return null;

    const [devices, people] = await Promise.all([
        Device.find({}).sort({ assetTag: 1 }).limit(500).lean<DeviceDoc[]>(),
        Employee.find({ status: {$ne: "terminated" }})
        .select("name department")
        .sort({ name: 1 })
        .lean<Pick<EmployeeDoc, "_id" | "name" | "department">[]>(),
    ]);

    const names = new Map(people.map((p) => [p._id.toString(), p.name]));
    return {
        devices: devices.map((d) => ({
            id: d._id.toString(),
            assetTag: d.assetTag,
            type: d.type,
            deviceModel: d.deviceModel,
            serialNumber: d.serialNumber,
            assignee: d.assignedTo
            ? { id: d.assignedTo.toString(), name: names.get(d.assignedTo.toString()) ?? "Former employee" }
             : null,
             assignedAt: d.assignedAt,
        })),
        people: people.map((p) => ({ id: p._id.toString(), name: p.name, department: p.department })),

    };
    
}

async function requireDeviceAccess(actorId: string) {
    try {
        await assertCan(actorId, "device.assign");
    }catch{
        throw new DeviceError("You don't have permission to manage devices.", 403);

    }
}

export async function addDevice(
    actorId: string,
    input: {assetTag: string; type: DeviceType; deviceModel: string; serialNumber: string | null }

): Promise<{id: string }>{
    await connectDB();
    await requireDeviceAccess(actorId);
    if(!DEVICE_TYPES.includes(input.type)) throw new DeviceError("Choose a device type.", 400);

    try{
        const created = await Device.create({...input });
        await AuditLog.create({ actorId, action: "device.add", scope: "system", metadata: {assetTag: created.assetTag }});
        return {id: created.id};
    }catch(err) {
        if((err as {code?: number}).code === 11000) throw new DeviceError("A device with that asset tag already exists.", 409);
        throw err;
    }
}

export async function setDeviceAssignee(actorId: string, deviceId: string, employeeId: string | null): Promise<void> {
    await connectDB();
    await requireDeviceAccess(actorId);
    if(!Types.ObjectId.isValid(deviceId)) throw new DeviceError("Device not found", 404);

    const device = await Device.findById(deviceId);
    if(!device) throw new DeviceError("DEvice not found.", 404);

    if(employeeId === null){
        if(!device.assignedTo) throw new DeviceError("That device is already in stock", 409);
        const previous = device.assignedTo;
        device.assignedAt = null;
        await device.save();
        await AuditLog.create({
            actorId,
            action: "device.return",
            targetEmployeeId: previous,
            scope: "system",
            metadata: {assetTag: device.assetTag },
        });
        return;
    }

    if(!Types.ObjectId.isValid(employeeId)) throw new DeviceError("Choose someone from the list", 400);
    const person = await Employee.findOne({_id: employeeId, status: {$ne: "terminated" }}).select("_id");
    if(!person) throw new DeviceError("Choose someone who is currently employed", 400);

    device.assignedTo = person._id;
    device.assignedAt = new Date();
    await device.save();
    await AuditLog.create({
        actorId,
        action: "device.assign",
        targetEmployeeId: person._id,
        scope: "system",
        metadata: {assertTag: device.assertTag },
    });    
}

export interface MyDevice {
    assetTag: string;
    type: DeviceType;
    assignedAt: Date | null;
}

export async function getMyDevices(employeeId: string): Promise<MyDevice[]> {
    await connectDB();
    const rows = await Device.find({assignedTo: employeeId }).sort({ assetTag: 1}).lean<DeviceDoc[]>();
    return rows.map((d) => ({ assetTag: d.assetTag, type: d.type, deviceModel: d.deviceModel, assignedAt: d.assignedAt }));
    
}