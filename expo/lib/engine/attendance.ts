// Decides what a recognised face means right now: check-in, check-out, or a refusal. Pure.
import type { AttendanceSession, MonthPolicy, RoundMode, Shift } from "../types";
import { dayKeyOf, minutesOfDay, weekdayOf, type DayKey } from "../time";

export type PunchDecision =
  | { ok: true; type: "in"; flags: string[]; staleSessionIds: string[] }
  | { ok: true; type: "out"; flags: string[]; sessionId: string; staleSessionIds: string[] }
  | { ok: false; reason: "duplicate" | "clock"; waitSec?: number };

export function decidePunch(args: {
  now: number;
  /** This employee's sessions that are still open. */
  openSessions: Pick<AttendanceSession, "id" | "day" | "inAt">[];
  /** Time of this employee's latest event. */
  lastOwnEventAt: number | null;
  /** Time of the latest event of anybody: the clock must never run backwards past it. */
  lastAnyEventAt: number | null;
  guardSec: number;
  policy: Pick<MonthPolicy, "workStart" | "workEnd" | "weekDays">;
  isHoliday: boolean;
  /** This employee's own shifts today (empty on a rest day). Left out: the shop's hours apply. */
  shifts?: Shift[];
}): PunchDecision {
  const { now } = args;
  // A phone clock set back would let someone rewrite hours: refuse and leave it to the manager.
  if (args.lastAnyEventAt != null && now < args.lastAnyEventAt - 60_000) return { ok: false, reason: "clock" };
  if (args.lastOwnEventAt != null && now - args.lastOwnEventAt < args.guardSec * 1000) {
    return { ok: false, reason: "duplicate", waitSec: Math.ceil((args.guardSec * 1000 - (now - args.lastOwnEventAt)) / 1000) };
  }
  const today = dayKeyOf(now);
  const minute = minutesOfDay(now);
  const shifts = args.shifts ?? (args.isHoliday || !args.policy.weekDays[weekdayOf(today)] ? [] : [{ start: args.policy.workStart, end: args.policy.workEnd }]);
  const todays = args.openSessions.filter((s) => s.day === today);
  // A check-in from an earlier day with no check-out is never closed with an invented time.
  const staleSessionIds = args.openSessions.filter((s) => s.day !== today).map((s) => s.id);
  if (todays.length > 0) {
    const session = todays.reduce((a, b) => (a.inAt > b.inAt ? a : b));
    const flags: string[] = [];
    // Leaving before the end of the shift this presence belongs to: the last one it reached, else the next one.
    const inMin = minutesOfDay(session.inAt);
    const reached = shifts.filter((s) => inMin < s.end && minute > s.start);
    const shift = reached.length ? reached[reached.length - 1] : shifts.find((s) => inMin < s.end);
    if (shift && minute < shift.end) flags.push("early_leave");
    return { ok: true, type: "out", flags, sessionId: session.id, staleSessionIds };
  }
  const flags: string[] = [];
  if (shifts.length === 0) flags.push("off_day");
  else if (!shifts.some((s) => minute >= s.start - 60 && minute <= s.end)) flags.push("outside_hours");
  return { ok: true, type: "in", flags, staleSessionIds };
}

export function roundMinutes(min: number, step: number, mode: RoundMode): number {
  if (step <= 1) return Math.round(min);
  const q = min / step;
  const r = mode === "down" ? Math.floor(q) : mode === "up" ? Math.ceil(q) : Math.round(q);
  return r * step;
}

/** Whole minutes of a closed session after the month's rounding rule. */
export function sessionMinutes(s: Pick<AttendanceSession, "inAt" | "outAt" | "status">, step: number, mode: RoundMode): number {
  if (s.status !== "closed" || s.outAt == null) return 0;
  return Math.max(0, roundMinutes((s.outAt - s.inAt) / 60_000, step, mode));
}

export function isPlannedDay(day: DayKey, weekDays: boolean[], holidays: Set<DayKey>): boolean {
  return weekDays[weekdayOf(day)] && !holidays.has(day);
}
