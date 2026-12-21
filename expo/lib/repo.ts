// Every change to the records goes through here, with its checks and its line in the change history.
import { decryptLocal, encryptLocal, hashPin, randomId, sha256Hex } from "./crypto";
import { decidePunch, isPlannedDay } from "./engine/attendance";
import { holidaySet, inService, monthSummary, policyFor } from "./engine/month";
import type { Enrolled } from "./face/match";
import { getDB, mutate } from "./store";
import { addDays, clock, clockOfMinutes, dayKeyOf, dayLabel, hm, minutesOfDay, monthKeyOf, monthLabel, monthOf, tsOf, type DayKey, type MonthKey } from "./time";
import { policyFromSettings, type AppSettings, type Attempt, type AttendanceEvent, type AttendanceSession, type AuditLog, type DB, type Employee, type MonthPolicy, type PunchType } from "./types";

export class UserError extends Error {}

function log(d: DB, actor: AuditLog["actor"], action: string, entity: string, summary: string, extra: Partial<AuditLog> = {}) {
  d.audit.push({ id: randomId(), at: Date.now(), actor, action, entity, summary, ...extra });
}
function employeeName(d: DB, id: string): string {
  return d.employees.find((e) => e.id === id)?.fullName ?? "کارمند حذف‌شده";
}
function assertOpen(d: DB, employeeId: string, month: MonthKey) {
  if (d.settlements.some((s) => s.employeeId === employeeId && s.month === month)) {
    throw new UserError(`تسویه ${monthLabel(month)} این کارمند تأیید شده است. برای تغییر، ابتدا تسویه را بازگشایی کنید.`);
  }
}
function ensurePolicy(d: DB, month: MonthKey): MonthPolicy {
  let p = d.policies.find((x) => x.month === month);
  if (!p) {
    p = policyFromSettings(d.settings, month);
    d.policies.push(p);
  }
  return p;
}

// MARK: - PIN

export async function setPin(pin: string, first: boolean): Promise<void> {
  const { hash, salt } = await hashPin(pin);
  await mutate(["settings", "audit"], (d) => {
    d.settings.pinHash = hash;
    d.settings.pinSalt = salt;
    log(d, "manager", first ? "pin.create" : "pin.change", "settings", first ? "رمز پنل مدیریت تعیین شد" : "رمز پنل مدیریت تغییر کرد");
  });
}
export async function verifyPin(pin: string): Promise<boolean> {
  const s = getDB().settings;
  if (!s.pinHash || !s.pinSalt) return false;
  return (await hashPin(pin, s.pinSalt)).hash === s.pinHash;
}

// MARK: - Employees

export async function saveEmployee(input: { id?: string; code: string; fullName: string; startDay: DayKey }): Promise<string> {
  const code = input.code.trim();
  const fullName = input.fullName.trim().replace(/\s+/g, " ");
  if (fullName.length < 3) throw new UserError("نام و نام خانوادگی را کامل وارد کنید.");
  if (!code) throw new UserError("شناسه داخلی کارمند را وارد کنید.");
  const db = getDB();
  if (db.employees.some((e) => e.code === code && e.id !== input.id)) throw new UserError("این شناسه برای کارمند دیگری ثبت شده است.");
  const id = input.id ?? randomId();
  const today = dayKeyOf(Date.now());
  await mutate(["employees", "audit"], (d) => {
    const i = d.employees.findIndex((e) => e.id === id);
    if (i >= 0) {
      const before = d.employees[i];
      d.employees[i] = { ...before, code, fullName, startDay: input.startDay, trackFromDay: input.startDay > before.trackFromDay ? input.startDay : before.trackFromDay };
      log(d, "manager", "employee.update", "employee", `مشخصات ${fullName} ویرایش شد`, { entityId: id, before: `${before.fullName} · ${before.code} · ${before.startDay}`, after: `${fullName} · ${code} · ${input.startDay}` });
    } else {
      d.employees.push({ id, code, fullName, startDay: input.startDay, active: true, createdAt: Date.now(), trackFromDay: input.startDay > today ? input.startDay : today });
      log(d, "manager", "employee.create", "employee", `${fullName} به کارکنان اضافه شد`, { entityId: id });
    }
  });
  return id;
}

export async function setEmployeeActive(id: string, active: boolean, reason?: string): Promise<void> {
  const today = dayKeyOf(Date.now());
  await mutate(["employees", "audit"], (d) => {
    const i = d.employees.findIndex((e) => e.id === id);
    if (i < 0) return;
    const e = d.employees[i];
    // Records of earlier months stay untouched; absences are derived again only from the day of reactivation.
    d.employees[i] = active ? { ...e, active: true, deactivatedDay: undefined, trackFromDay: today } : { ...e, active: false, deactivatedDay: today };
    log(d, "manager", active ? "employee.activate" : "employee.deactivate", "employee", `${e.fullName} ${active ? "فعال" : "غیرفعال"} شد`, { entityId: id, reason });
  });
}

// MARK: - Faces

export async function enrollFace(employeeId: string, samples: number[][], photo: string | undefined, model: string): Promise<void> {
  const cipher = await encryptLocal(JSON.stringify(samples));
  enrolledCache = null;
  await mutate(["faces", "employees", "audit"], (d) => {
    d.faces = d.faces.filter((f) => f.employeeId !== employeeId);
    d.faces.push({ id: randomId(), employeeId, cipher, samples: samples.length, model, createdAt: Date.now() });
    if (photo) d.employees = d.employees.map((e) => (e.id === employeeId ? { ...e, photo } : e));
    log(d, "manager", "face.enroll", "face", `الگوی چهره ${employeeName(d, employeeId)} ثبت شد (${samples.length} نمونه)`, { entityId: employeeId });
  });
}

/** Removes the biometric template and the profile picture; attendance history stays. */
export async function deleteFace(employeeId: string, reason?: string): Promise<void> {
  enrolledCache = null;
  await mutate(["faces", "employees", "audit"], (d) => {
    d.faces = d.faces.filter((f) => f.employeeId !== employeeId);
    d.employees = d.employees.map((e) => (e.id === employeeId ? { ...e, photo: undefined } : e));
    log(d, "manager", "face.delete", "face", `اطلاعات بیومتریک ${employeeName(d, employeeId)} حذف شد`, { entityId: employeeId, reason });
  });
}

let enrolledCache: { faces: DB["faces"]; employees: DB["employees"]; list: Enrolled[] } | null = null;
/** Decrypted templates of the active staff, kept in memory only. */
export async function loadEnrolled(): Promise<Enrolled[]> {
  const db = getDB();
  if (enrolledCache && enrolledCache.faces === db.faces && enrolledCache.employees === db.employees) return enrolledCache.list;
  const active = new Set(db.employees.filter((e) => e.active).map((e) => e.id));
  const list: Enrolled[] = [];
  for (const f of db.faces) {
    if (!active.has(f.employeeId)) continue;
    try {
      list.push({ employeeId: f.employeeId, samples: JSON.parse(await decryptLocal(f.cipher)) });
    } catch {
      // A template that cannot be opened (for example after restoring to another phone without its key) is skipped.
    }
  }
  enrolledCache = { faces: db.faces, employees: db.employees, list };
  return list;
}
export function clearEnrolledCache() {
  enrolledCache = null;
}

// MARK: - Punching

export type PunchResult =
  | { ok: true; type: PunchType; employee: Employee; at: number; workedMin?: number; flags: string[] }
  | { ok: false; reason: "duplicate" | "clock" | "inactive"; employee?: Employee; waitSec?: number };

function chainHash(prev: string, e: Pick<AttendanceEvent, "id" | "employeeId" | "type" | "at" | "source">): string {
  return sha256Hex([prev, e.id, e.employeeId, e.type, e.at, e.source].join("|"));
}
function pushEvent(d: DB, e: Omit<AttendanceEvent, "prevHash" | "hash" | "id" | "day" | "valid">): AttendanceEvent {
  const prevHash = d.events[d.events.length - 1]?.hash ?? "genesis";
  const id = randomId();
  const full: AttendanceEvent = { ...e, id, day: dayKeyOf(e.at), valid: true, prevHash, hash: chainHash(prevHash, { ...e, id }) };
  d.events.push(full);
  return full;
}
/** Re-computes the chain; a record edited outside the app breaks it. */
export function verifyEventChain(db: DB): { ok: boolean; brokenAt?: number } {
  let prev = "genesis";
  for (let i = 0; i < db.events.length; i++) {
    const e = db.events[i];
    if (e.prevHash !== prev || e.hash !== chainHash(prev, e)) return { ok: false, brokenAt: i };
    prev = e.hash;
  }
  return { ok: true };
}

export async function recordPunch(employeeId: string, info: { distance: number; confidence: number; liveness: string[] }, now = Date.now()): Promise<PunchResult> {
  const db = getDB();
  const employee = db.employees.find((e) => e.id === employeeId);
  if (!employee || !employee.active) {
    await logAttempt({ result: "inactive", employeeId, distance: info.distance });
    return { ok: false, reason: "inactive", employee };
  }
  const today = dayKeyOf(now);
  const policy = policyFor(db, monthOf(today));
  const own = db.events.filter((e) => e.employeeId === employeeId);
  const decision = decidePunch({
    now,
    openSessions: db.sessions.filter((s) => s.employeeId === employeeId && s.status === "open"),
    lastOwnEventAt: own.length ? own[own.length - 1].at : null,
    lastAnyEventAt: db.events.length ? Math.max(db.events[db.events.length - 1].at, db.events[0].at) : null,
    guardSec: db.settings.duplicateGuardSec,
    policy,
    isHoliday: db.holidays.some((h) => h.day === today),
  });
  if (!decision.ok) {
    await logAttempt({ result: decision.reason, employeeId, distance: info.distance });
    return { ok: false, reason: decision.reason, employee, waitSec: decision.waitSec };
  }
  let workedMin: number | undefined;
  await mutate(["events", "sessions", "audit", "policies", "absences"], (d) => {
    ensurePolicy(d, monthOf(today));
    for (const id of decision.staleSessionIds) {
      d.sessions = d.sessions.map((s) => (s.id === id ? { ...s, status: "review" } : s));
      log(d, "system", "session.review", "session", `خروج ${employee.fullName} در ${dayLabel(d.sessions.find((s) => s.id === id)?.day ?? today, false)} ثبت نشده است؛ برای بررسی مدیر علامت‌گذاری شد`, { entityId: id });
    }
    if (decision.type === "in") {
      const session: AttendanceSession = { id: randomId(), employeeId, day: today, inAt: now, status: "open", flags: decision.flags };
      d.sessions.push(session);
      pushEvent(d, { employeeId, type: "in", at: now, source: "face", confidence: info.confidence, distance: info.distance, liveness: info.liveness, flags: decision.flags, sessionId: session.id });
      // Someone marked absent who then arrives is no longer absent for the whole day.
      d.absences = d.absences.map((a) => (a.employeeId === employeeId && a.day === today && a.auto && a.kind === "full" && !a.void ? { ...a, void: true } : a));
    } else {
      d.sessions = d.sessions.map((s) => (s.id === decision.sessionId ? { ...s, outAt: now, status: "closed", flags: [...s.flags, ...decision.flags] } : s));
      const s = d.sessions.find((x) => x.id === decision.sessionId);
      workedMin = s ? Math.round((now - s.inAt) / 60_000) : undefined;
      pushEvent(d, { employeeId, type: "out", at: now, source: "face", confidence: info.confidence, distance: info.distance, liveness: info.liveness, flags: decision.flags, sessionId: decision.sessionId });
    }
  });
  return { ok: true, type: decision.type, employee, at: now, workedMin, flags: decision.flags };
}

export async function logAttempt(a: Omit<Attempt, "id" | "at">): Promise<void> {
  await mutate(["attempts"], (d) => {
    d.attempts.push({ id: randomId(), at: Date.now(), ...a });
    if (d.attempts.length > 500) d.attempts = d.attempts.slice(-500);
  });
}

// MARK: - Derived records (run at launch and whenever the manager opens a report)

export async function syncDerived(now = Date.now()): Promise<void> {
  const db = getDB();
  const today = dayKeyOf(now);
  const holidays = holidaySet(db);
  const adds: { employeeId: string; day: DayKey; minutes: number }[] = [];
  const voids: string[] = [];
  const stale = db.sessions.filter((s) => s.status === "open" && s.day < today).map((s) => s.id);
  const needPolicy = !db.policies.some((p) => p.month === monthOf(today));

  for (const e of db.employees) {
    const from = e.trackFromDay > addDays(today, -62) ? e.trackFromDay : addDays(today, -62);
    for (let day = from; day <= today; day = addDays(day, 1)) {
      if (!inService(e, day)) continue;
      const month = monthOf(day);
      if (db.settlements.some((s) => s.employeeId === e.id && s.month === month)) continue;
      const policy = policyFor(db, month);
      // Today counts as an absence only once the working day is over.
      if (day === today && minutesOfDay(now) < policy.workEnd) continue;
      const planned = isPlannedDay(day, policy.weekDays, holidays);
      const hasSession = db.sessions.some((s) => s.employeeId === e.id && s.day === day && s.status !== "void");
      const onLeave = db.leaves.some((l) => l.employeeId === e.id && l.day === day && l.status === "approved");
      const full = db.absences.find((a) => a.employeeId === e.id && a.day === day && a.kind === "full" && !a.void);
      const shouldBeAbsent = planned && !hasSession && !onLeave;
      if (shouldBeAbsent && !full) {
        const ob = db.obligations.find((o) => o.employeeId === e.id && o.month === month);
        adds.push({ employeeId: e.id, day, minutes: ob?.dailyMinutes ?? db.settings.dailyMinutes });
      } else if (!shouldBeAbsent && full?.auto) voids.push(full.id);
    }
  }
  if (!adds.length && !voids.length && !stale.length && !needPolicy) return;
  await mutate(["absences", "sessions", "policies", "audit"], (d) => {
    ensurePolicy(d, monthOf(today));
    for (const a of adds) {
      ensurePolicy(d, monthOf(a.day));
      // No permission was recorded before the day, so the absence starts as unjustified; the manager can change it.
      d.absences.push({ id: randomId(), employeeId: a.employeeId, day: a.day, minutes: a.minutes, kind: "full", status: "unjustified", auto: true, createdAt: now });
      log(d, "system", "absence.detect", "absence", `غیبت ${employeeName(d, a.employeeId)} در ${dayLabel(a.day, false)} ثبت شد (بدون مجوز قبلی)`, { entityId: a.employeeId });
    }
    if (voids.length) d.absences = d.absences.map((a) => (voids.includes(a.id) ? { ...a, void: true } : a));
    for (const id of stale) {
      const s = d.sessions.find((x) => x.id === id);
      d.sessions = d.sessions.map((x) => (x.id === id ? { ...x, status: "review" } : x));
      if (s) log(d, "system", "session.review", "session", `خروج ${employeeName(d, s.employeeId)} در ${dayLabel(s.day, false)} ثبت نشده است`, { entityId: id });
    }
  });
}

// MARK: - Obligations

export async function setObligation(employeeId: string, month: MonthKey, v: { minutes: number; dailyMinutes: number; hourlyRate: number | null }, reason?: string): Promise<void> {
  if (!(v.minutes > 0) || v.minutes > 744 * 60) throw new UserError("ساعت موظفی ماهانه را درست وارد کنید.");
  if (!(v.dailyMinutes > 0) || v.dailyMinutes > 24 * 60) throw new UserError("ساعت استاندارد روزانه را درست وارد کنید.");
  if (v.hourlyRate != null && v.hourlyRate < 0) throw new UserError("نرخ دستمزد نمی‌تواند منفی باشد.");
  assertOpen(getDB(), employeeId, month);
  await mutate(["obligations", "audit", "policies"], (d) => {
    ensurePolicy(d, month);
    const i = d.obligations.findIndex((o) => o.employeeId === employeeId && o.month === month);
    const before = i >= 0 ? d.obligations[i] : undefined;
    const next = { id: before?.id ?? randomId(), employeeId, month, ...v, updatedAt: Date.now() };
    if (i >= 0) d.obligations[i] = next;
    else d.obligations.push(next);
    log(d, "manager", "obligation.set", "obligation", `موظفی ${monthLabel(month)} ${employeeName(d, employeeId)} ${before ? "ویرایش" : "ثبت"} شد`, {
      entityId: employeeId,
      before: before ? `${hm(before.minutes)} ساعت · روزانه ${hm(before.dailyMinutes)}${before.hourlyRate != null ? ` · نرخ ${before.hourlyRate}` : ""}` : undefined,
      after: `${hm(v.minutes)} ساعت · روزانه ${hm(v.dailyMinutes)}${v.hourlyRate != null ? ` · نرخ ${v.hourlyRate}` : ""}`,
      reason,
    });
  });
}

// MARK: - Leave

function leaveQuotaLeft(d: DB, employeeId: string, month: MonthKey, exceptId?: string): number {
  const used = d.leaves.filter((l) => l.employeeId === employeeId && monthOf(l.day) === month && l.status === "approved" && l.id !== exceptId).length;
  return policyFor(d, month).leaveDaysPerMonth - used;
}

export async function addLeave(employeeId: string, day: DayKey, note: string, approve: boolean): Promise<void> {
  const db = getDB();
  const month = monthOf(day);
  assertOpen(db, employeeId, month);
  if (db.leaves.some((l) => l.employeeId === employeeId && l.day === day && l.status !== "rejected")) throw new UserError("برای این روز قبلاً مرخصی ثبت شده است.");
  if (approve && leaveQuotaLeft(db, employeeId, month) <= 0) throw new UserError(`سهمیه مرخصی استحقاقی ${monthLabel(month)} این کارمند استفاده شده است.`);
  await mutate(["leaves", "absences", "audit", "policies"], (d) => {
    ensurePolicy(d, month);
    const id = randomId();
    d.leaves.push({ id, employeeId, day, status: approve ? "approved" : "pending", note: note.trim() || undefined, createdAt: Date.now(), decidedAt: approve ? Date.now() : undefined });
    if (approve) d.absences = d.absences.map((a) => (a.employeeId === employeeId && a.day === day && a.kind === "full" && a.auto && !a.void ? { ...a, void: true } : a));
    log(d, "manager", approve ? "leave.approve" : "leave.request", "leave", `مرخصی ${employeeName(d, employeeId)} برای ${dayLabel(day, false)} ${approve ? "ثبت و تأیید" : "به‌صورت درخواست ثبت"} شد`, { entityId: id, reason: note.trim() || undefined });
  });
}

export async function decideLeave(id: string, status: "approved" | "rejected" | "pending", reason?: string): Promise<void> {
  const db = getDB();
  const leave = db.leaves.find((l) => l.id === id);
  if (!leave) return;
  const month = monthOf(leave.day);
  assertOpen(db, leave.employeeId, month);
  if (status === "approved" && leaveQuotaLeft(db, leave.employeeId, month, id) <= 0) throw new UserError(`سهمیه مرخصی استحقاقی ${monthLabel(month)} این کارمند استفاده شده است.`);
  const names = { approved: "تأیید", rejected: "رد", pending: "در انتظار" } as const;
  await mutate(["leaves", "absences", "audit"], (d) => {
    d.leaves = d.leaves.map((l) => (l.id === id ? { ...l, status, decidedAt: Date.now() } : l));
    if (status === "approved") d.absences = d.absences.map((a) => (a.employeeId === leave.employeeId && a.day === leave.day && a.kind === "full" && a.auto && !a.void ? { ...a, void: true } : a));
    log(d, "manager", `leave.${status}`, "leave", `مرخصی ${employeeName(d, leave.employeeId)} در ${dayLabel(leave.day, false)}: ${names[status]}`, { entityId: id, before: names[leave.status], after: names[status], reason });
  });
  if (status !== "approved") await syncDerived();
}

// MARK: - Absences

export async function setAbsence(id: string, v: { status: "justified" | "unjustified"; reason: string }): Promise<void> {
  const db = getDB();
  const a = db.absences.find((x) => x.id === id);
  if (!a) return;
  assertOpen(db, a.employeeId, monthOf(a.day));
  const names = { justified: "موجه", unjustified: "غیرموجه" } as const;
  await mutate(["absences", "audit"], (d) => {
    d.absences = d.absences.map((x) => (x.id === id ? { ...x, status: v.status, reason: v.reason.trim() || undefined } : x));
    log(d, "manager", "absence.status", "absence", `غیبت ${employeeName(d, a.employeeId)} در ${dayLabel(a.day, false)}: ${names[v.status]}`, { entityId: id, before: `${names[a.status]}${a.reason ? ` · ${a.reason}` : ""}`, after: `${names[v.status]}${v.reason.trim() ? ` · ${v.reason.trim()}` : ""}`, reason: v.reason.trim() || undefined });
  });
}

export async function addPartialAbsence(employeeId: string, day: DayKey, minutes: number, status: "justified" | "unjustified", reason: string): Promise<void> {
  if (!(minutes > 0) || minutes > 24 * 60) throw new UserError("مدت غیبت را درست وارد کنید.");
  const db = getDB();
  assertOpen(db, employeeId, monthOf(day));
  await mutate(["absences", "audit", "policies"], (d) => {
    ensurePolicy(d, monthOf(day));
    const id = randomId();
    d.absences.push({ id, employeeId, day, minutes, kind: "partial", status, reason: reason.trim() || undefined, auto: false, createdAt: Date.now() });
    log(d, "manager", "absence.add", "absence", `غیبت ساعتی ${employeeName(d, employeeId)} در ${dayLabel(day, false)} ثبت شد (${hm(minutes)})`, { entityId: id, reason: reason.trim() || undefined });
  });
}

export async function removeAbsence(id: string, reason: string): Promise<void> {
  const db = getDB();
  const a = db.absences.find((x) => x.id === id);
  if (!a) return;
  if (a.auto) throw new UserError("غیبت روز کامل را نمی‌توان حذف کرد؛ آن را موجه کنید یا تردد همان روز را ثبت کنید.");
  assertOpen(db, a.employeeId, monthOf(a.day));
  await mutate(["absences", "audit"], (d) => {
    d.absences = d.absences.map((x) => (x.id === id ? { ...x, void: true } : x));
    log(d, "manager", "absence.remove", "absence", `غیبت ساعتی ${employeeName(d, a.employeeId)} در ${dayLabel(a.day, false)} حذف شد`, { entityId: id, before: hm(a.minutes), reason: reason.trim() || undefined });
  });
}

// MARK: - Overtime

export async function decideOvertime(employeeId: string, month: MonthKey, status: "approved" | "rejected" | "pending", minutes: number, note: string): Promise<void> {
  const db = getDB();
  assertOpen(db, employeeId, month);
  const e = db.employees.find((x) => x.id === employeeId);
  if (!e) return;
  const initial = monthSummary(db, e, month, Date.now()).result.overtimeInitialMin;
  if (status === "approved" && (!(minutes > 0) || minutes > initial)) throw new UserError(`اضافه‌کار تأییدشده باید بین صفر و ${hm(initial)} ساعت باشد.`);
  const names = { approved: "تأیید", rejected: "رد", pending: "در انتظار" } as const;
  await mutate(["overtimes", "audit"], (d) => {
    const i = d.overtimes.findIndex((o) => o.employeeId === employeeId && o.month === month);
    const before = i >= 0 ? d.overtimes[i] : undefined;
    const next = { id: before?.id ?? randomId(), employeeId, month, status, approvedMinutes: status === "approved" ? minutes : 0, note: note.trim() || undefined, decidedAt: Date.now() };
    if (i >= 0) d.overtimes[i] = next;
    else d.overtimes.push(next);
    log(d, "manager", `overtime.${status}`, "overtime", `اضافه‌کار ${monthLabel(month)} ${e.fullName}: ${names[status]}${status === "approved" ? ` (${hm(minutes)})` : ""}`, { entityId: employeeId, before: before ? `${names[before.status]} · ${hm(before.approvedMinutes)}` : undefined, after: `${names[status]} · ${hm(next.approvedMinutes)}`, reason: note.trim() || undefined });
  });
}

// MARK: - Sessions the manager has to settle

export async function closeSessionManually(sessionId: string, outMinute: number, reason: string): Promise<void> {
  const db = getDB();
  const s = db.sessions.find((x) => x.id === sessionId);
  if (!s) return;
  if (!reason.trim()) throw new UserError("دلیل ثبت دستی را بنویسید.");
  assertOpen(db, s.employeeId, monthOf(s.day));
  const outAt = tsOf(s.day, outMinute);
  if (outAt <= s.inAt) throw new UserError(`ساعت خروج باید بعد از ورود (${clock(s.inAt)}) باشد.`);
  await mutate(["sessions", "events", "audit"], (d) => {
    d.sessions = d.sessions.map((x) => (x.id === sessionId ? { ...x, outAt, status: "closed", manual: true, note: reason.trim() } : x));
    pushEvent(d, { employeeId: s.employeeId, type: "out", at: outAt, source: "manager", flags: ["manual"], sessionId, note: reason.trim() });
    log(d, "manager", "session.close", "session", `خروج ${employeeName(d, s.employeeId)} در ${dayLabel(s.day, false)} توسط مدیر ${clockOfMinutes(outMinute)} ثبت شد`, { entityId: sessionId, before: "بدون خروج", after: clockOfMinutes(outMinute), reason: reason.trim() });
  });
}

export async function voidSession(sessionId: string, reason: string): Promise<void> {
  const db = getDB();
  const s = db.sessions.find((x) => x.id === sessionId);
  if (!s) return;
  if (!reason.trim()) throw new UserError("دلیل را بنویسید.");
  assertOpen(db, s.employeeId, monthOf(s.day));
  await mutate(["sessions", "audit"], (d) => {
    d.sessions = d.sessions.map((x) => (x.id === sessionId ? { ...x, status: "void", note: reason.trim() } : x));
    log(d, "manager", "session.void", "session", `حضور ${employeeName(d, s.employeeId)} در ${dayLabel(s.day, false)} بدون احتساب ساعت بسته شد`, { entityId: sessionId, before: `ورود ${clock(s.inAt)}${s.outAt ? ` · خروج ${clock(s.outAt)}` : ""}`, reason: reason.trim() });
  });
  await syncDerived();
}

export async function addManualSession(employeeId: string, day: DayKey, inMinute: number, outMinute: number, reason: string): Promise<void> {
  const db = getDB();
  if (!reason.trim()) throw new UserError("دلیل ثبت دستی را بنویسید.");
  if (outMinute <= inMinute) throw new UserError("ساعت خروج باید بعد از ساعت ورود باشد.");
  if (day > dayKeyOf(Date.now())) throw new UserError("برای روزهای آینده نمی‌توان تردد ثبت کرد.");
  assertOpen(db, employeeId, monthOf(day));
  const inAt = tsOf(day, inMinute);
  const outAt = tsOf(day, outMinute);
  if (db.sessions.some((s) => s.employeeId === employeeId && s.day === day && s.status !== "void" && inAt < (s.outAt ?? Infinity) && outAt > s.inAt)) {
    throw new UserError("این بازه با تردد ثبت‌شده دیگری در همان روز هم‌پوشانی دارد.");
  }
  await mutate(["sessions", "events", "absences", "audit", "policies"], (d) => {
    ensurePolicy(d, monthOf(day));
    const session: AttendanceSession = { id: randomId(), employeeId, day, inAt, outAt, status: "closed", manual: true, note: reason.trim(), flags: ["manual"] };
    d.sessions.push(session);
    pushEvent(d, { employeeId, type: "in", at: inAt, source: "manager", flags: ["manual"], sessionId: session.id, note: reason.trim() });
    pushEvent(d, { employeeId, type: "out", at: outAt, source: "manager", flags: ["manual"], sessionId: session.id, note: reason.trim() });
    d.absences = d.absences.map((a) => (a.employeeId === employeeId && a.day === day && a.auto && a.kind === "full" && !a.void ? { ...a, void: true } : a));
    log(d, "manager", "session.manual", "session", `تردد ${employeeName(d, employeeId)} در ${dayLabel(day, false)} توسط مدیر ثبت شد (${clockOfMinutes(inMinute)} تا ${clockOfMinutes(outMinute)})`, { entityId: session.id, reason: reason.trim() });
  });
}

// MARK: - Settlement

export async function finalizeSettlement(employeeId: string, month: MonthKey, note: string): Promise<void> {
  const db = getDB();
  const e = db.employees.find((x) => x.id === employeeId);
  if (!e) return;
  if (month >= monthKeyOf(Date.now())) throw new UserError("تسویه پس از پایان ماه قابل تأیید است.");
  const s = monthSummary(db, e, month, Date.now());
  if (!s.obligation) throw new UserError("ابتدا ساعت موظفی این ماه را تعیین کنید.");
  if (s.counts.incomplete > 0) throw new UserError("ترددهای ناقص این ماه هنوز بررسی نشده‌اند.");
  if (db.leaves.some((l) => l.employeeId === employeeId && monthOf(l.day) === month && l.status === "pending")) throw new UserError("درخواست مرخصی بررسی‌نشده در این ماه وجود دارد.");
  if (s.result.overtimePending) throw new UserError("اضافه‌کار این ماه هنوز تأیید یا رد نشده است.");
  await mutate(["settlements", "policies", "audit"], (d) => {
    const policy = ensurePolicy(d, month);
    d.settlements.push({ id: randomId(), employeeId, month, finalizedAt: Date.now(), result: s.result, policy, note: note.trim() || undefined });
    log(d, "manager", "settlement.finalize", "settlement", `تسویه ${monthLabel(month)} ${e.fullName} تأیید شد (قابل پرداخت ${hm(s.result.payableMin)} ساعت)`, { entityId: employeeId, reason: note.trim() || undefined });
  });
}

export async function reopenSettlement(id: string, reason: string): Promise<void> {
  if (!reason.trim()) throw new UserError("دلیل بازگشایی تسویه را بنویسید.");
  await mutate(["settlements", "audit"], (d) => {
    const s = d.settlements.find((x) => x.id === id);
    if (!s) return;
    d.settlements = d.settlements.filter((x) => x.id !== id);
    log(d, "manager", "settlement.reopen", "settlement", `تسویه ${monthLabel(s.month)} ${employeeName(d, s.employeeId)} بازگشایی شد`, { entityId: s.employeeId, reason: reason.trim() });
  });
}

// MARK: - Settings, month rules, calendar

export async function updateSettings(patch: Partial<AppSettings>, summary: string, before?: string, after?: string): Promise<void> {
  await mutate(["settings", "audit"], (d) => {
    d.settings = { ...d.settings, ...patch, face: { ...d.settings.face, ...(patch.face ?? {}) } };
    log(d, "manager", "settings.update", "settings", summary, { before, after });
  });
}

export async function updatePolicy(month: MonthKey, patch: Partial<MonthPolicy>, summary: string, before?: string, after?: string): Promise<void> {
  if (getDB().settlements.some((s) => s.month === month)) throw new UserError(`برای ${monthLabel(month)} تسویه تأییدشده وجود دارد؛ قوانین این ماه قابل تغییر نیست.`);
  await mutate(["policies", "audit"], (d) => {
    const p = ensurePolicy(d, month);
    d.policies = d.policies.map((x) => (x.month === month ? { ...p, ...patch, month } : x));
    log(d, "manager", "policy.update", "policy", `${summary} (${monthLabel(month)})`, { before, after });
  });
  await syncDerived();
}

export async function toggleHoliday(day: DayKey, title: string): Promise<void> {
  await mutate(["holidays", "audit"], (d) => {
    const existing = d.holidays.find((h) => h.day === day);
    if (existing) {
      d.holidays = d.holidays.filter((h) => h.day !== day);
      log(d, "manager", "holiday.remove", "holiday", `تعطیلی ${dayLabel(day, false)} حذف شد`, { before: existing.title });
    } else {
      d.holidays.push({ id: randomId(), day, title: title.trim() || "تعطیل" });
      log(d, "manager", "holiday.add", "holiday", `${dayLabel(day, false)} تعطیل اعلام شد`, { after: title.trim() || "تعطیل" });
    }
  });
  await syncDerived();
}

export async function logBackup(kind: "backup" | "restore", bytes: number, summary: string): Promise<void> {
  await mutate(["backups", "settings", "audit"], (d) => {
    d.backups.push({ id: randomId(), at: Date.now(), kind, bytes, summary });
    if (kind === "backup") d.settings.lastBackupAt = Date.now();
    log(d, "manager", `backup.${kind}`, "backup", summary);
  });
}

/** Rules for this month and, as the default, for every later month. Earlier months keep their own. */
export async function updateRules(patch: Partial<MonthPolicy>, changed: string): Promise<void> {
  const month = monthKeyOf(Date.now());
  const settled = getDB().settlements.some((s) => s.month === month);
  const { month: _m, ...defaults } = patch;
  await mutate(["settings", "policies", "audit"], (d) => {
    d.settings = { ...d.settings, ...defaults };
    if (!settled) {
      const p = ensurePolicy(d, month);
      d.policies = d.policies.map((x) => (x.month === month ? { ...p, ...patch, month } : x));
    }
    // Months after this one that were already opened follow the new default too.
    d.policies = d.policies.map((x) => (x.month > month ? { ...x, ...patch, month: x.month } : x));
    log(d, "manager", "rules.update", "policy", `قوانین محاسبه تغییر کرد (${settled ? "از ماه آینده" : `از ${monthLabel(month)}`})`, { after: changed });
  });
  await syncDerived();
}
