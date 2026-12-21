// Turns the stored records of one employee and month into day rows and settlement inputs. Pure.
import type { AbsenceRecord, AttendanceSession, DB, Employee, LeaveRecord, MonthPolicy, MonthlyObligation } from "../types";
import { policyFromSettings } from "../types";
import { dayKeyOf, daysOfMonth, minutesOfDay, monthOf, type DayKey, type MonthKey } from "../time";
import { isPlannedDay, sessionMinutes } from "./attendance";
import { computeSettlement, type SettlementInput, type SettlementResult } from "./settlement";

export type DayStatus = "present" | "incomplete" | "leave" | "absent_j" | "absent_u" | "waiting" | "off" | "future" | "none";

export type DayInfo = {
  day: DayKey;
  planned: boolean;
  holiday?: string;
  sessions: AttendanceSession[];
  workedMin: number;
  firstIn?: number;
  lastOut?: number;
  lateMin: number;
  earlyMin: number;
  status: DayStatus;
  absences: AbsenceRecord[];
  leave?: LeaveRecord;
  needsReview: boolean;
  manual: boolean;
};

export function policyFor(db: DB, month: MonthKey): MonthPolicy {
  return db.policies.find((p) => p.month === month) ?? policyFromSettings(db.settings, month);
}
export function obligationFor(db: DB, employeeId: string, month: MonthKey): MonthlyObligation | undefined {
  return db.obligations.find((o) => o.employeeId === employeeId && o.month === month);
}
export function holidaySet(db: DB): Set<DayKey> {
  return new Set(db.holidays.map((h) => h.day));
}
export function inService(e: Employee, day: DayKey): boolean {
  return day >= e.startDay && (!e.deactivatedDay || day <= e.deactivatedDay);
}

export function dayInfo(db: DB, e: Employee, day: DayKey, now: number, policy = policyFor(db, monthOf(day))): DayInfo {
  const today = dayKeyOf(now);
  const holiday = db.holidays.find((h) => h.day === day);
  const planned = inService(e, day) && isPlannedDay(day, policy.weekDays, holiday ? new Set([day]) : new Set());
  const sessions = db.sessions.filter((s) => s.employeeId === e.id && s.day === day && s.status !== "void").sort((a, b) => a.inAt - b.inAt);
  const closed = sessions.filter((s) => s.status === "closed");
  const workedMin = closed.reduce((sum, s) => sum + sessionMinutes(s, policy.roundStep, policy.roundMode), 0);
  const firstIn = sessions[0]?.inAt;
  const lastClosed = closed[closed.length - 1];
  const allClosed = sessions.length > 0 && closed.length === sessions.length;
  const lastOut = allClosed ? lastClosed?.outAt : undefined;
  const absences = db.absences.filter((a) => a.employeeId === e.id && a.day === day && !a.void);
  const leave = db.leaves.find((l) => l.employeeId === e.id && l.day === day && l.status !== "rejected");
  let lateMin = 0;
  let earlyMin = 0;
  if (planned && firstIn != null) {
    const late = minutesOfDay(firstIn) - policy.workStart;
    if (late > policy.graceMinutes) lateMin = late;
    if (lastOut != null && (day < today || allClosed)) earlyMin = Math.max(0, policy.workEnd - minutesOfDay(lastOut));
  }
  const full = absences.find((a) => a.kind === "full");
  let status: DayStatus;
  if (!inService(e, day)) status = "none";
  else if (day > today) status = leave?.status === "approved" ? "leave" : "future";
  else if (sessions.length > 0) status = sessions.some((s) => s.status === "review") || (day < today && !allClosed) ? "incomplete" : "present";
  else if (leave?.status === "approved") status = "leave";
  else if (full) status = full.status === "justified" ? "absent_j" : "absent_u";
  else if (!planned) status = "off";
  else if (day === today) status = "waiting";
  else status = "absent_u";
  return {
    day,
    planned,
    holiday: holiday?.title,
    sessions,
    workedMin,
    firstIn,
    lastOut,
    lateMin,
    earlyMin,
    status,
    absences,
    leave,
    needsReview: sessions.some((s) => s.status === "review" || (s.status === "open" && day < today)),
    manual: sessions.some((s) => s.manual),
  };
}

export type MonthSummary = {
  employee: Employee;
  month: MonthKey;
  policy: MonthPolicy;
  obligation?: MonthlyObligation;
  days: DayInfo[];
  counts: { planned: number; present: number; justifiedDays: number; unjustifiedDays: number; leaveDays: number; incomplete: number };
  input: SettlementInput;
  result: SettlementResult;
  overtimeNote?: string;
};

export function monthSummary(db: DB, e: Employee, month: MonthKey, now: number): MonthSummary {
  const policy = policyFor(db, month);
  const obligation = obligationFor(db, e.id, month);
  const today = dayKeyOf(now);
  const days = daysOfMonth(month).map((d) => dayInfo(db, e, d, now, policy));
  const past = days.filter((d) => d.day <= today);
  const dailyMin = obligation?.dailyMinutes ?? db.settings.dailyMinutes;
  const absences = db.absences.filter((a) => a.employeeId === e.id && monthOf(a.day) === month && !a.void);
  const sum = (list: AbsenceRecord[]) => list.reduce((s, a) => s + a.minutes, 0);
  const leaveUsedDays = db.leaves.filter((l) => l.employeeId === e.id && monthOf(l.day) === month && l.status === "approved").length;
  const overtime = db.overtimes.find((o) => o.employeeId === e.id && o.month === month);
  const input: SettlementInput = {
    obligationMin: obligation ? obligation.minutes : null,
    actualMin: days.reduce((s, d) => s + d.workedMin, 0),
    lateMin: past.reduce((s, d) => s + d.lateMin, 0),
    earlyMin: past.reduce((s, d) => s + d.earlyMin, 0),
    justifiedMin: sum(absences.filter((a) => a.status === "justified")),
    unjustifiedMin: sum(absences.filter((a) => a.status === "unjustified")),
    leaveUsedDays,
    leaveQuotaDays: policy.leaveDaysPerMonth,
    dailyMin,
    overtimeApprovedMin: !overtime || overtime.status === "pending" ? null : overtime.status === "approved" ? overtime.approvedMinutes : 0,
    hourlyRate: obligation?.hourlyRate ?? null,
    policy,
  };
  return {
    employee: e,
    month,
    policy,
    obligation,
    days,
    counts: {
      planned: days.filter((d) => d.planned).length,
      present: days.filter((d) => d.sessions.length > 0).length,
      justifiedDays: absences.filter((a) => a.kind === "full" && a.status === "justified").length,
      unjustifiedDays: absences.filter((a) => a.kind === "full" && a.status === "unjustified").length,
      leaveDays: leaveUsedDays,
      incomplete: days.filter((d) => d.needsReview).length,
    },
    input,
    result: computeSettlement(input),
    overtimeNote: overtime?.note,
  };
}
