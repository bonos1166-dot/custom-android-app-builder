import type { DayKey, MonthKey } from "./time";

export type Employee = {
  id: string;
  /** Internal staff code, unique. */
  code: string;
  fullName: string;
  /** Small JPEG data URL captured at enrolment; shown as the profile picture. */
  photo?: string;
  startDay: DayKey;
  active: boolean;
  createdAt: number;
  /** Absences are only derived from this day on (never before the record existed). */
  trackFromDay: DayKey;
  deactivatedDay?: DayKey;
  /** Optional hourly wage, newest last. Each entry applies from its month on, so earlier months keep the rate they had. */
  rates?: { from: MonthKey; rate: number | null }[];
};

/** One stretch of planned work in a day, in minutes past midnight. */
export type Shift = { start: number; end: number };

/** An employee's own working plan. A new version applies from `fromDay` on; earlier days keep the version they had. */
export type EmployeeSchedule = {
  id: string;
  employeeId: string;
  fromDay: DayKey;
  /** default: the shop's hours. weekly: one plan per weekday. cycle: a plan that repeats every `days.length` days. */
  mode: "default" | "weekly" | "cycle";
  /** weekly: 7 entries, index 0 = Saturday. cycle: one entry per day of the rotation. An empty entry is a rest day. */
  days: Shift[][];
  /** First day of the rotation. */
  cycleStart?: DayKey;
  /** Weekdays the rotation does not count (the shop's weekly closing days), index 0 = Saturday. */
  cycleSkip?: boolean[];
  updatedAt: number;
};

/** The plan of one employee on one date, replacing whatever the schedule says. An empty list is a rest day. */
export type ShiftOverride = { id: string; employeeId: string; day: DayKey; shifts: Shift[]; note?: string };

export type FaceProfile = {
  id: string;
  employeeId: string;
  /** AES-GCM encrypted JSON of the face embeddings (number[][]). Raw images are never stored. */
  cipher: string;
  samples: number;
  model: string;
  createdAt: number;
};

export type PunchType = "in" | "out";

export type AttendanceEvent = {
  id: string;
  employeeId: string;
  type: PunchType;
  /** Epoch milliseconds (UTC instant); the Jalali day is the local day at that instant. */
  at: number;
  day: DayKey;
  source: "face" | "manager";
  /** 0–100, from the face distance. */
  confidence?: number;
  distance?: number;
  liveness?: string[];
  valid: boolean;
  flags: string[];
  sessionId: string;
  note?: string;
  prevHash: string;
  hash: string;
};

export type AttendanceSession = {
  id: string;
  employeeId: string;
  day: DayKey;
  inAt: number;
  outAt?: number;
  /** open: checked in; closed: complete; review: no checkout was recorded, waits for the manager; void: ignored. */
  status: "open" | "closed" | "review" | "void";
  manual?: boolean;
  note?: string;
  flags: string[];
};

export type MonthlyObligation = {
  id: string;
  employeeId: string;
  month: MonthKey;
  minutes: number;
  /** Standard day used to value leave and full-day absences. */
  dailyMinutes: number;
  hourlyRate: number | null;
  updatedAt: number;
};

export type LeaveRecord = {
  id: string;
  employeeId: string;
  day: DayKey;
  status: "pending" | "approved" | "rejected";
  note?: string;
  createdAt: number;
  decidedAt?: number;
};

export type AbsenceRecord = {
  id: string;
  employeeId: string;
  day: DayKey;
  minutes: number;
  kind: "full" | "partial";
  status: "unjustified" | "justified";
  reason?: string;
  /** Created by the system because nobody clocked in on a working day, or for a planned shift. */
  auto: boolean;
  /** Set on a system-created absence for one missed shift: that shift's start. */
  shiftStart?: number;
  void?: boolean;
  createdAt: number;
};

export type OvertimeRecord = {
  id: string;
  employeeId: string;
  month: MonthKey;
  status: "pending" | "approved" | "rejected";
  approvedMinutes: number;
  note?: string;
  decidedAt?: number;
};

export type JustifiedMode = "unpaid" | "reduceObligation" | "paid";
export type UnusedLeaveMode = "addPayable" | "creditObligation" | "none";
export type RoundMode = "nearest" | "down" | "up";

/** Rules of one month, frozen the first time the month is used so later settings never rewrite the past. */
export type MonthPolicy = {
  month: MonthKey;
  workStart: number;
  workEnd: number;
  graceMinutes: number;
  /** Working weekdays, index 0 = Saturday. */
  weekDays: boolean[];
  leaveDaysPerMonth: number;
  usedLeavePaid: boolean;
  justifiedMode: JustifiedMode;
  unusedLeaveMode: UnusedLeaveMode;
  penaltyOnLateEarly: boolean;
  roundStep: number;
  roundMode: RoundMode;
  overtimeRequiresApproval: boolean;
  overtimeMultiplier: number;
  financeEnabled: boolean;
};

export type Holiday = { id: string; day: DayKey; title: string };

export type SettlementRecord = {
  id: string;
  employeeId: string;
  month: MonthKey;
  finalizedAt: number;
  /** The full computed result at the time of approval. */
  result: unknown;
  policy: MonthPolicy;
  note?: string;
};

export type AuditLog = {
  id: string;
  at: number;
  actor: "manager" | "system" | "kiosk";
  action: string;
  entity: string;
  entityId?: string;
  summary: string;
  before?: string;
  after?: string;
  reason?: string;
};

export type Attempt = {
  id: string;
  at: number;
  result: "unknown" | "liveness" | "multi" | "duplicate" | "clock" | "inactive" | "timeout";
  employeeId?: string;
  distance?: number;
};

export type BackupLog = { id: string; at: number; kind: "backup" | "restore"; bytes: number; summary: string };

export type FaceSettings = {
  /** Largest embedding distance still accepted as the same person. Calibrate on the real phone. */
  matchThreshold: number;
  /** Required gap between the best and the second-best employee. */
  margin: number;
  livenessEnabled: boolean;
  /** How many random movement challenges per punch (1 or 2). */
  challenges: number;
  blinkRatio: number;
  turnDelta: number;
  minFaceSize: number;
  minBrightness: number;
  maxBrightness: number;
  minSharpness: number;
  challengeSeconds: number;
};

export type AppSettings = {
  schema: number;
  shopName: string;
  digits: "fa" | "en";
  workStart: number;
  workEnd: number;
  graceMinutes: number;
  weekDays: boolean[];
  dailyMinutes: number;
  leaveDaysPerMonth: number;
  usedLeavePaid: boolean;
  justifiedMode: JustifiedMode;
  unusedLeaveMode: UnusedLeaveMode;
  penaltyOnLateEarly: boolean;
  roundStep: number;
  roundMode: RoundMode;
  overtimeRequiresApproval: boolean;
  overtimeMultiplier: number;
  financeEnabled: boolean;
  duplicateGuardSec: number;
  resultSeconds: number;
  face: FaceSettings;
  pinHash?: string;
  pinSalt?: string;
  notifyCheckout: boolean;
  notifyMorning: boolean;
  notifyMonthEnd: boolean;
  notifyBackup: boolean;
  lastBackupAt?: number;
  installedAt: number;
};

export type DB = {
  settings: AppSettings;
  employees: Employee[];
  faces: FaceProfile[];
  events: AttendanceEvent[];
  sessions: AttendanceSession[];
  obligations: MonthlyObligation[];
  leaves: LeaveRecord[];
  absences: AbsenceRecord[];
  overtimes: OvertimeRecord[];
  policies: MonthPolicy[];
  holidays: Holiday[];
  schedules: EmployeeSchedule[];
  shiftOverrides: ShiftOverride[];
  settlements: SettlementRecord[];
  audit: AuditLog[];
  attempts: Attempt[];
  backups: BackupLog[];
};

export const TABLES = ["settings", "employees", "faces", "events", "sessions", "obligations", "leaves", "absences", "overtimes", "policies", "holidays", "schedules", "shiftOverrides", "settlements", "audit", "attempts", "backups"] as const;
export type TableName = (typeof TABLES)[number];

export function defaultSettings(now: number): AppSettings {
  return {
    schema: 4,
    shopName: "کافی‌نت آریانا",
    digits: "fa",
    workStart: 8 * 60,
    workEnd: 20 * 60,
    graceMinutes: 10,
    weekDays: [true, true, true, true, true, true, false],
    dailyMinutes: 8 * 60,
    leaveDaysPerMonth: 1,
    usedLeavePaid: true,
    justifiedMode: "unpaid",
    unusedLeaveMode: "addPayable",
    penaltyOnLateEarly: false,
    roundStep: 1,
    roundMode: "nearest",
    overtimeRequiresApproval: true,
    overtimeMultiplier: 1.4,
    financeEnabled: false,
    duplicateGuardSec: 120,
    resultSeconds: 6,
    face: {
      matchThreshold: 0.54,
      margin: 0.04,
      livenessEnabled: true,
      challenges: 1,
      blinkRatio: 0.8,
      turnDelta: 0.06,
      minFaceSize: 0.2,
      minBrightness: 35,
      maxBrightness: 240,
      minSharpness: 2,
      challengeSeconds: 7,
    },
    notifyCheckout: false,
    notifyMorning: false,
    notifyMonthEnd: false,
    notifyBackup: false,
    installedAt: now,
  };
}

export function emptyDB(now: number): DB {
  return { settings: defaultSettings(now), employees: [], faces: [], events: [], sessions: [], obligations: [], leaves: [], absences: [], overtimes: [], policies: [], holidays: [], schedules: [], shiftOverrides: [], settlements: [], audit: [], attempts: [], backups: [] };
}

export function policyFromSettings(s: AppSettings, month: MonthKey): MonthPolicy {
  return {
    month,
    workStart: s.workStart,
    workEnd: s.workEnd,
    graceMinutes: s.graceMinutes,
    weekDays: [...s.weekDays],
    leaveDaysPerMonth: s.leaveDaysPerMonth,
    usedLeavePaid: s.usedLeavePaid,
    justifiedMode: s.justifiedMode,
    unusedLeaveMode: s.unusedLeaveMode,
    penaltyOnLateEarly: s.penaltyOnLateEarly,
    roundStep: s.roundStep,
    roundMode: s.roundMode,
    overtimeRequiresApproval: s.overtimeRequiresApproval,
    overtimeMultiplier: s.overtimeMultiplier,
    financeEnabled: s.financeEnabled,
  };
}
