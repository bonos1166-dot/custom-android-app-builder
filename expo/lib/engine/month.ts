// Turns the stored records of one employee and month into day rows and settlement inputs. Pure.
import type { AbsenceRecord, AttendanceSession, DB, Employee, LeaveRecord, MonthPolicy, MonthlyObligation, Shift } from "../types";
import { policyFromSettings } from "../types";
import { dayKeyOf, daysOfMonth, monthOf, type DayKey, type MonthKey } from "../time";
import { sessionMinutes } from "./attendance";
import { planFor, plannedMinutes, scheduleAt, shiftAttendance, type DayPlan } from "./schedule";
import { computeSettlement, type SettlementInput, type SettlementResult } from "./settlement";

export type DayStatus = "present" | "incomplete" | "leave" | "absent_j" | "absent_u" | "waiting" | "off" | "future" | "none";

export type DayInfo = {
  day: DayKey;
  planned: boolean;
  /** The employee's planned shifts for the day (empty: rest day, closed day or holiday). */
  shifts: Shift[];
  plannedMin: number;
  /** Where the plan comes from: the shop's hours, the employee's own schedule, or a change for this date. */
  planSource: DayPlan["source"];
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

/** The employee's planned shifts on a day. */
export function planOf(db: DB, e: Employee, day: DayKey, policy = policyFor(db, monthOf(day))): DayPlan {
  if (!inService(e, day)) return { shifts: [], source: "default" };
  return planFor({ day, policy, holiday: db.holidays.some((h) => h.day === day), schedule: scheduleAt(db.schedules, e.id, day), override: db.shiftOverrides.find((o) => o.employeeId === e.id && o.day === day) });
}
/** Hourly wage in force for a month: the month's own rate when one was set, else the employee's rate at that time. */
export function rateFor(e: Employee, month: MonthKey, obligation?: MonthlyObligation): number | null {
  if (obligation?.hourlyRate != null) return obligation.hourlyRate;
  let best: { from: MonthKey; rate: number | null } | undefined;
  for (const r of e.rates ?? []) if (r.from <= month && (!best || r.from >= best.from)) best = r;
  return best?.rate ?? null;
}

export function dayInfo(db: DB, e: Employee, day: DayKey, now: number, policy = policyFor(db, monthOf(day))): DayInfo {
  const today = dayKeyOf(now);
  const holiday = db.holidays.find((h) => h.day === day);
  const plan = planOf(db, e, day, policy);
  const planned = plan.shifts.length > 0;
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
    // Each employee is held to their own shifts; with the shop's hours the day is one stretch.
    const seen = shiftAttendance({ day, shifts: plan.shifts, sessions, now, graceMinutes: policy.graceMinutes, strict: plan.source !== "default" });
    lateMin = seen.lateMin;
    earlyMin = seen.earlyMin;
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
    shifts: plan.shifts,
    plannedMin: plannedMinutes(plan.shifts),
    planSource: plan.source,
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
    hourlyRate: rateFor(e, month, obligation),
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
