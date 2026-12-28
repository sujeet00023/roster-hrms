import { connectDB } from "./db";
import { leaveCoversDay, localDayStart } from "./time";
import { Employee, type EmployeeDoc } from "@/models/Employee";
import { LeaveRequest, type LeaveRequestDoc } from "@/models/LeaveRequest";
import {descri}