import { describe, expect, test } from "bun:test";

import { isClearMatch, matchFace } from "../face/match";
import { pickChallenges, startLiveness, stepLiveness, type Frame } from "../face/liveness";
import { addDays, addMonths, dayKeyOf, daysOfMonth, parseClock, tsOf, weekdayOf } from "../time";
import { defaultSettings, emptyDB, type DB, type Employee } from "../types";
import { decidePunch, roundMinutes } from "./attendance";
import { monthSummary } from "./month";
import { computeSettlement, type SettlementInput } from "./settlement";

const H = 60;
const policy = { usedLeavePaid: true, justifiedMode: "unpaid", unusedLeaveMode: "addPayable", penaltyOnLateEarly: false, overtimeRequiresApproval: true, overtimeMultiplier: 1.4, financeEnabled: false } as const;
const base: SettlementInput = { obligationMin: 180 * H, actualMin: 180 * H, lateMin: 0, earlyMin: 0, justifiedMin: 0, unjustifiedMin: 0, leaveUsedDays: 0, leaveQuotaDays: 1, dailyMin: 8 * H, overtimeApprovedMin: null, hourlyRate: null, policy };

describe("monthly settlement (owner's scenarios)", () => {
  test("1: full presence has no shortfall", () => {
    const r = computeSettlement(base);
    expect(r.shortfallMin).toBe(0);
    expect(r.overtimeInitialMin).toBe(0);
  });
  test("2: 195h against 180h is 15h initial overtime, unpaid until approved", () => {
    const r = computeSettlement({ ...base, actualMin: 195 * H });
    expect(r.overtimeInitialMin).toBe(15 * H);
    expect(r.overtimeApprovedMin).toBe(0);
    expect(r.overtimePending).toBe(true);
    expect(computeSettlement({ ...base, actualMin: 195 * H, overtimeApprovedMin: 10 * H }).overtimeApprovedMin).toBe(10 * H);
  });
  test("3: 8h unjustified absence costs 16h against the obligation", () => {
    const r = computeSettlement({ ...base, actualMin: 172 * H, unjustifiedMin: 8 * H });
    expect(r.unjustifiedMin).toBe(8 * H);
    expect(r.penaltyMin).toBe(8 * H);
    expect(r.adjustedMin).toBe(164 * H);
    expect(r.totalNegativeMin).toBe(16 * H);
    expect(r.shortfallMin).toBe(16 * H);
  });
  test("4: unused leave is 8 payable hours on its own line, not presence", () => {
    const r = computeSettlement(base);
    expect(r.leaveUnusedDays).toBe(1);
    expect(r.unusedLeavePayableMin).toBe(8 * H);
    expect(r.actualMin).toBe(180 * H);
    expect(r.payableMin).toBe(188 * H);
  });
  test("5: approved leave uses the quota and carries no penalty", () => {
    const r = computeSettlement({ ...base, actualMin: 172 * H, leaveUsedDays: 1 });
    expect(r.leaveUnusedDays).toBe(0);
    expect(r.penaltyMin).toBe(0);
    expect(r.unusedLeavePayableMin).toBe(0);
    expect(r.adjustedMin).toBe(180 * H);
  });
  test("justified absence is never penalised", () => {
    const r = computeSettlement({ ...base, actualMin: 172 * H, justifiedMin: 8 * H });
    expect(r.penaltyMin).toBe(0);
    expect(r.adjustedMin).toBe(172 * H);
    expect(computeSettlement({ ...base, actualMin: 172 * H, justifiedMin: 8 * H, policy: { ...policy, justifiedMode: "reduceObligation" } }).shortfallMin).toBe(0);
  });
  test("partial unjustified absence is penalised by its exact hours", () => {
    const r = computeSettlement({ ...base, actualMin: 177 * H, unjustifiedMin: 3 * H });
    expect(r.penaltyMin).toBe(3 * H);
    expect(r.adjustedMin).toBe(174 * H);
  });
  test("amount is computed from payable hours and approved overtime", () => {
    const r = computeSettlement({ ...base, actualMin: 190 * H, overtimeApprovedMin: 10 * H, hourlyRate: 100, policy: { ...policy, financeEnabled: true } });
    expect(r.amount?.regular).toBe(180 * 100);
    expect(r.amount?.unusedLeave).toBe(8 * 100);
    expect(r.amount?.overtime).toBeCloseTo(10 * 100 * 1.4);
  });
});

describe("punch decisions", () => {
  const p = { workStart: 8 * H, workEnd: 20 * H, weekDays: [true, true, true, true, true, true, false] };
  const day = "1405-09-30";
  const at = (min: number) => tsOf(day, min);
  test("first punch of the day is a check-in, the next a check-out", () => {
    const a = decidePunch({ now: at(8 * H), openSessions: [], lastOwnEventAt: null, lastAnyEventAt: null, guardSec: 120, policy: p, isHoliday: false });
    expect(a.ok && a.type).toBe("in");
    const b = decidePunch({ now: at(17 * H), openSessions: [{ id: "s1", day, inAt: at(8 * H) }], lastOwnEventAt: at(8 * H), lastAnyEventAt: at(8 * H), guardSec: 120, policy: p, isHoliday: false });
    expect(b.ok && b.type).toBe("out");
  });
  test("standing in front of the camera again does not record twice", () => {
    const r = decidePunch({ now: at(8 * H) + 30_000, openSessions: [{ id: "s1", day, inAt: at(8 * H) }], lastOwnEventAt: at(8 * H), lastAnyEventAt: at(8 * H), guardSec: 120, policy: p, isHoliday: false });
    expect(r.ok).toBe(false);
  });
  test("a forgotten check-out is flagged, never closed with an invented time", () => {
    const r = decidePunch({ now: at(8 * H), openSessions: [{ id: "old", day: addDays(day, -1), inAt: 0 }], lastOwnEventAt: 0, lastAnyEventAt: 0, guardSec: 120, policy: p, isHoliday: false });
    expect(r.ok && r.type).toBe("in");
    expect(r.ok && r.staleSessionIds).toEqual(["old"]);
  });
  test("a clock set backwards is refused", () => {
    const r = decidePunch({ now: at(8 * H), openSessions: [], lastOwnEventAt: null, lastAnyEventAt: at(12 * H), guardSec: 120, policy: p, isHoliday: false });
    expect(r).toEqual({ ok: false, reason: "clock" });
  });
  test("rounding", () => {
    expect(roundMinutes(488, 15, "nearest")).toBe(495);
    expect(roundMinutes(488, 15, "down")).toBe(480);
    expect(roundMinutes(488.4, 1, "nearest")).toBe(488);
  });
});

describe("month summary from stored records", () => {
  test("unjustified absence is stored once and doubled only in the effect; obligations are per employee", () => {
    const now = tsOf("1405-09-30", 21 * H);
    const db: DB = emptyDB(0);
    const mk = (id: string): Employee => ({ id, code: id, fullName: id, startDay: "1405-09-01", trackFromDay: "1405-09-01", active: true, createdAt: 0 });
    db.employees = [mk("a"), mk("b")];
    db.obligations = [
      { id: "o1", employeeId: "a", month: "1405-09", minutes: 180 * H, dailyMinutes: 8 * H, hourlyRate: null, updatedAt: 0 },
      { id: "o2", employeeId: "b", month: "1405-09", minutes: 160 * H, dailyMinutes: 8 * H, hourlyRate: null, updatedAt: 0 },
    ];
    db.sessions = [{ id: "s", employeeId: "a", day: "1405-09-02", inAt: tsOf("1405-09-02", 8 * H), outAt: tsOf("1405-09-02", 16 * H), status: "closed", flags: [] }];
    db.absences = [{ id: "x", employeeId: "a", day: "1405-09-03", minutes: 8 * H, kind: "full", status: "unjustified", auto: true, createdAt: 0 }];
    const a = monthSummary(db, db.employees[0], "1405-09", now);
    expect(a.result.actualMin).toBe(8 * H);
    expect(a.result.unjustifiedMin).toBe(8 * H);
    expect(a.result.penaltyMin).toBe(8 * H);
    expect(a.result.obligationMin).toBe(180 * H);
    expect(monthSummary(db, db.employees[1], "1405-09", now).result.obligationMin).toBe(160 * H);
    // Next month's settings never touch this month once its rules are frozen.
    db.policies = [a.policy];
    db.settings = { ...defaultSettings(0), justifiedMode: "paid", leaveDaysPerMonth: 3 };
    expect(monthSummary(db, db.employees[0], "1405-09", now).result.leaveUnusedDays).toBe(1);
  });
});

describe("face matching and liveness", () => {
  const v = (x: number) => Array.from({ length: 128 }, (_, i) => (i === 0 ? x : 0));
  const staff = [{ employeeId: "a", samples: [v(0), v(0.05)] }, { employeeId: "b", samples: [v(1), v(1.05)] }];
  test("accepts the enrolled person and rejects a stranger", () => {
    expect(matchFace(v(0.1), staff, 0.5, 0.05).employeeId).toBe("a");
    expect(matchFace(v(3), staff, 0.5, 0.05).employeeId).toBe(null);
    expect(matchFace(v(0.5), [{ employeeId: "a", samples: [v(0.3)] }, { employeeId: "b", samples: [v(0.72)] }], 0.5, 0.05).reason).toBe("ambiguous");
  });
  const cfg = defaultSettings(0).face;
  const frame = (o: Partial<Frame>, ts: number): Frame => ({ n: 1, size: 0.4, cx: 0.5, cy: 0.5, ear: 0.3, yaw: 0, bright: 120, sharp: 40, ts, ...o });
  test("a still picture never passes: no blink, no turn", () => {
    let s = startLiveness(["blink", "left"]);
    for (let t = 0; t < 15000; t += 100) s = stepLiveness(s, frame({}, t), cfg);
    expect(s.phase).toBe("failed");
    expect(s.fail).toBe("timeout");
  });
  test("a live person passes blink then turn", () => {
    let s = startLiveness(["blink", "left"]);
    let t = 0;
    const feed = (o: Partial<Frame>, n = 1) => {
      for (let i = 0; i < n; i++) s = stepLiveness(s, frame(o, (t += 100)), cfg);
    };
    feed({}, 6);
    expect(s.phase).toBe("challenge");
    feed({ ear: 0.12 }, 2);
    feed({ ear: 0.3 }, 1);
    expect(s.passed).toEqual(["blink"]);
    feed({ yaw: 0.14 }, 1);
    // A clear turn counts at once, and the last movement goes straight to identification.
    expect(s.phase).toBe("done");
  });
  test("a slight turn must hold for two frames; jitter in one frame does not pass", () => {
    let s = startLiveness(["any"]);
    let t = 0;
    const feed = (o: Partial<Frame>, n = 1) => {
      for (let i = 0; i < n; i++) s = stepLiveness(s, frame(o, (t += 100)), cfg);
    };
    feed({}, 4);
    feed({ yaw: 0.07 }, 1);
    feed({ yaw: 0.01 }, 1);
    expect(s.phase).toBe("challenge");
    feed({ yaw: 0.07 }, 2);
    expect(s.phase).toBe("done");
  });
  test("only a clear match is accepted from a single frame", () => {
    const people = [{ employeeId: "a", samples: [v(0.3)] }, { employeeId: "b", samples: [v(2)] }];
    expect(isClearMatch(matchFace(v(0.32), people, 0.54, 0.04), 0.54, 0.04)).toBe(true);
    // Inside the threshold but close to it: accepted only after a second frame.
    const edge = matchFace(v(0.82), people, 0.54, 0.04);
    expect(edge.employeeId).toBe("a");
    expect(isClearMatch(edge, 0.54, 0.04)).toBe(false);
    // Near two people at once: the gap to the next person is too small for one frame.
    const close = matchFace(v(0.3), [people[0], { employeeId: "c", samples: [v(0.36)] }], 0.54, 0.04);
    expect(close.employeeId).toBe("a");
    expect(isClearMatch(close, 0.54, 0.04)).toBe(false);
  });
  test("when no blink is seen, a head turn is asked instead and passes", () => {
    let s = startLiveness(["blink"], () => 0.1);
    let t = 0;
    const feed = (o: Partial<Frame>, n = 1) => {
      for (let i = 0; i < n; i++) s = stepLiveness(s, frame(o, (t += 100)), cfg);
    };
    feed({}, 4);
    expect(s.challenges).toEqual(["blink"]);
    feed({}, 40);
    expect(s.challenges).toEqual(["left"]);
    expect(s.phase).toBe("challenge");
    feed({ yaw: 0.12 }, 2);
    feed({ yaw: 0 }, 1);
    expect(s.phase).toBe("done");
    expect(s.passed).toEqual(["left"]);
  });
  test("a face slightly off straight and a mild blink are still accepted", () => {
    let s = startLiveness(["blink"]);
    let t = 0;
    const feed = (o: Partial<Frame>, n = 1) => {
      for (let i = 0; i < n; i++) s = stepLiveness(s, frame(o, (t += 100)), cfg);
    };
    feed({ yaw: 0.1 }, 4);
    expect(s.phase).toBe("challenge");
    feed({ yaw: 0.1, ear: 0.22 }, 1);
    feed({ yaw: 0.1, ear: 0.3 }, 1);
    expect(s.phase).toBe("done");
  });
  test("a second face aborts the check", () => {
    let s = startLiveness(["blink"]);
    for (let t = 0; t < 700; t += 100) s = stepLiveness(s, frame({}, t), cfg);
    for (let t = 700; t < 1100; t += 100) s = stepLiveness(s, frame({ n: 2 }, t), cfg);
    expect(s.fail).toBe("multi");
  });
  test("challenge order is random but always includes a movement", () => {
    expect(pickChallenges(2, () => 0.1)).toEqual(["blink", "left"]);
    expect(pickChallenges(2, () => 0.9)).toEqual(["right", "blink"]);
  });
});

describe("jalali calendar", () => {
  test("21 Dec 2026 is Monday 30 Azar 1405", () => {
    const k = dayKeyOf(new Date(2026, 11, 21, 12));
    expect(k).toBe("1405-09-30");
    expect(weekdayOf(k)).toBe(2);
    expect(addDays(k, 1)).toBe("1405-10-01");
    expect(daysOfMonth("1405-09").length).toBe(30);
    expect(addMonths("1405-12", 1)).toBe("1406-01");
    expect(parseClock("۸:۳۰")).toBe(510);
  });
});
