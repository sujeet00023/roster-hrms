import { Schema, model, models, type Document } from "mongoose";

export interface CounterDoc extends Document<string>{
    seq: number;
}

const counterSchema = new Schema<CounterDoc>({
    _id: {type: String, required: true },
    seq: {type: Number, default: 0 },
});

export const Counter = models.Counter || model<CounterDoc>("Counter", counterSchema);

export async function nextSequence(name: string): Promise<number> {
    const doc  = await Counter.findOneAndUpdate({_id: name }, {$inc: {seq: 1} }, {upsert: true, new: true });
    return doc.seq as number;
}
