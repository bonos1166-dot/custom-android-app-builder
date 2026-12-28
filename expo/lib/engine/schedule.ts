// Who is planned to work when: each employee's own shifts, by weekday or as a rotation, with one-off changes. Pure.
import type { AttendanceSession, EmployeeSchedule, MonthPolicy, Shift, ShiftOverride } from "../types";
import { clockOfMinutes, dayKeyOf, dayNumber, minutesOfDay, tsOf, weekdayOf, type DayKey } from "../time";

export const MAX_SHIFTS = 4;
export const MAX_CYCLE = 14;

export type DayPlan = {
  shifts: Shift[];
  /** default: the shop's hours; personal: the employee's own schedule; override: a change made for this one date. */
  source: "default" | "personal" | "override";
};

/** The schedule version in force on `day`: the newest one that had started by then. */
export function scheduleAt(list: EmployeeSchedule[], employeeId: string, day: DayKey): EmployeeSchedule | undefined {
  let best: EmployeeSchedule | undefined;
  for (const s of list) if (s.employeeId === employeeId && s.fromDay <= day && (!best || s.fromDay >= best.fromDay)) best = s;
  return best;
}

/** Which day of the rotation `day` is (0-based), or -1 on a weekday the rotation does not count. */
export function cycleIndex(start: DayKey, day: DayKey, length: number, skip?: boolean[]): number {
  if (length < 1) return -1;
  const counted = (wd: number) => !skip?.[wd];
  if (!counted(weekdayOf(day))) return -1;
  const perWeek = [0, 1, 2, 3, 4, 5, 6].filter(counted).length;
  const diff = dayNumber(day) - dayNumber(start);
  const weeks = Math.floor(diff / 7);
  const rest = diff - weeks * 7;
  const first = weekdayOf(start);
  let n = weeks * perWeek;
  for (let i = 0; i < rest; i++) if (counted((first + i) % 7)) n++;
  return ((n % length) + length) % length;
}

export function planFor(a: { day: DayKey; policy: Pick<MonthPolicy, "workStart" | "workEnd" | "weekDays">; holiday: boolean; schedule?: EmployeeSchedule; override?: ShiftOverride }): DayPlan {
  // A change the manager made for this very date wins over everything, a holiday included.
  if (a.override) return { shifts: sortShifts(a.override.shifts), source: "override" };
  const s = a.schedule;
  if (!s || s.mode === "default") {
    const open = !a.holiday && a.policy.weekDays[weekdayOf(a.day)];
    return { shifts: open ? [{ start: a.policy.workStart, end: a.policy.workEnd }] : [], source: "default" };
  }
  if (a.holiday) return { shifts: [], source: "personal" };
  if (s.mode === "weekly") return { shifts: sortShifts(s.days[weekdayOf(a.day)] ?? []), source: "personal" };
  const i = cycleIndex(s.cycleStart ?? s.fromDay, a.day, s.days.length, s.cycleSkip);
  return { shifts: i < 0 ? [] : sortShifts(s.days[i] ?? []), source: "personal" };
}

export function sortShifts(shifts: Shift[]): Shift[] {
  return [...shifts].sort((x, y) => x.start - y.start);
}
export function plannedMinutes(shifts: Shift[]): number {
  return shifts.reduce((sum, s) => sum + (s.end - s.start), 0);
}
/** Why a day's shifts cannot be saved, in the manager's words; null when they are fine. */
export function checkShifts(shifts: Shift[]): string | null {
  if (shifts.length > MAX_SHIFTS) return "در یک روز بیشتر از ۴ شیفت نمی‌توان تعریف کرد.";
  const sorted = sortShifts(shifts);
  for (let i = 0; i < sorted.length; i++) {
    const s = sorted[i];
    if (!(s.start >= 0) || !(s.end <= 24 * 60) || s.end <= s.start) return "پایان هر شیفت باید بعد از شروع همان شیفت و در همان روز باشد.";
    if (i > 0 && s.start < sorted[i - 1].end) return "شیفت‌های یک روز نباید با هم هم‌پوشانی داشته باشند.";
  }
  return null;
}
export function shiftsText(shifts: Shift[], rest = "استراحت"): string {
  return shifts.length ? sortShifts(shifts).map((s) => `${clockOfMinutes(s.start)} تا ${clockOfMinutes(s.end)}`).join(" و ") : rest;
}

type Seen = Pick<AttendanceSession, "inAt" | "outAt" | "status">;

/**
 * Holds one day's sessions against its shifts. With `strict` (a personal plan) each shift is judged on its own and a
 * shift nobody showed up for is reported as missed; without it the whole day is one stretch, as before.
 */
export function shiftAttendance(a: { day: DayKey; shifts: Shift[]; sessions: Seen[]; now: number; graceMinutes: number; strict: boolean }): { lateMin: number; earlyMin: number; missed: Shift[] } {
  const today = dayKeyOf(a.now);
  let lateMin = 0;
  let earlyMin = 0;
  const missed: Shift[] = [];
  for (const shift of a.shifts) {
    const from = tsOf(a.day, shift.start);
    const to = tsOf(a.day, shift.end);
    // A check-in with no check-out yet (still at work, or forgotten) is given the benefit of the doubt.
    const endOf = (s: Seen) => s.outAt ?? Infinity;
    const seen = a.strict ? a.sessions.filter((s) => s.inAt < to && endOf(s) > from) : a.sessions;
    if (seen.length === 0) {
      if (a.strict && (a.day < today || (a.day === today && a.now >= to))) missed.push(shift);
      continue;
    }
    const late = minutesOfDay(Math.min(...seen.map((s) => s.inAt))) - shift.start;
    if (late > a.graceMinutes) lateMin += late;
    if (seen.every((s) => s.status === "closed" && s.outAt != null)) {
      const out = Math.max(...seen.map((s) => s.outAt as number));
      if (out < to) earlyMin += Math.max(0, shift.end - minutesOfDay(out));
    }
  }
  return { lateMin, earlyMin, missed };
}
