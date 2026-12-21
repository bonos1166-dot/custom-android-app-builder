// Report bodies (PDF, Excel, CSV) built from the same month and day summaries the screens show.
import { dayInfo, monthSummary, type DayInfo, type DayStatus, type MonthSummary } from "../engine/month";
import { clock, dayKeyOf, dayLabel, dayShort, fa, hm, money, monthLabel, WEEKDAY_NAMES, weekdayOf, type DayKey, type MonthKey } from "../time";
import type { DB, Employee } from "../types";
import type { Cell, SheetData } from "./xlsx";

export const STATUS_TEXT: Record<DayStatus, string> = {
  present: "حاضر",
  incomplete: "ثبت ناقص",
  leave: "مرخصی",
  absent_j: "غیبت موجه",
  absent_u: "غیبت غیرموجه",
  waiting: "هنوز نیامده",
  off: "تعطیل",
  future: "—",
  none: "—",
};

const hours = (min: number) => Math.round((min / 60) * 100) / 100;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function employeesFor(db: DB, month: MonthKey): Employee[] {
  return db.employees.filter((e) => e.active || db.sessions.some((s) => s.employeeId === e.id && s.day.startsWith(month)) || db.absences.some((a) => a.employeeId === e.id && a.day.startsWith(month) && !a.void));
}

/** The rows of the monthly breakdown, in the order the settlement is read. */
export function settlementLines(s: MonthSummary): { label: string; value: string; note?: string; strong?: boolean }[] {
  const r = s.result;
  const lines: { label: string; value: string; note?: string; strong?: boolean }[] = [
    { label: "روزهای کاری برنامه‌ریزی‌شده", value: `${fa(s.counts.planned)} روز` },
    { label: "روزهای حضور", value: `${fa(s.counts.present)} روز` },
    { label: "روزهای مرخصی", value: `${fa(s.counts.leaveDays)} روز` },
    { label: "روزهای غیبت موجه", value: `${fa(s.counts.justifiedDays)} روز` },
    { label: "روزهای غیبت غیرموجه", value: `${fa(s.counts.unjustifiedDays)} روز` },
    { label: "ساعات موظفی", value: r.obligationSet ? hm(r.obligationMin) : "تعیین نشده" },
    { label: "ساعات حضور واقعی", value: hm(r.actualMin) },
    { label: "ساعات تأخیر", value: hm(r.lateMin) },
    { label: "ساعات خروج زودهنگام", value: hm(r.earlyMin) },
    { label: "ساعات غیبت موجه", value: hm(r.justifiedMin) },
    { label: "ساعات غیبت غیرموجه", value: hm(r.unjustifiedMin) },
    { label: "جریمه اضافی غیبت غیرموجه", value: hm(r.penaltyMin), note: "برابر با ساعات غیبت غیرموجه" },
    { label: "مجموع اثر منفی غیبت", value: hm(r.totalNegativeMin) },
    { label: "مرخصی استفاده‌شده", value: `${fa(r.leaveUsedDays)} روز (${hm(r.leaveUsedMin)})` },
    { label: "مرخصی استفاده‌نشده", value: `${fa(r.leaveUnusedDays)} روز (${hm(r.leaveUnusedMin)})` },
    { label: "کارکرد تعدیل‌شده", value: hm(r.adjustedMin), strong: true },
    { label: "کسری کار", value: hm(r.shortfallMin) },
    { label: "اضافه‌کار اولیه", value: hm(r.overtimeInitialMin) },
    { label: "اضافه‌کار تأییدشده", value: r.overtimePending ? "در انتظار تأیید" : hm(r.overtimeApprovedMin) },
    { label: "ساعات قابل پرداخت بابت کارکرد", value: hm(r.regularPayableMin) },
    { label: "قابل پرداخت بابت مرخصی استفاده‌نشده", value: hm(r.unusedLeavePayableMin) },
    { label: "ساعات قابل پرداخت", value: hm(r.payableMin), strong: true },
  ];
  if (r.amount) {
    lines.push(
      { label: "مبلغ کارکرد", value: money(r.amount.regular) },
      { label: "مبلغ مرخصی استفاده‌نشده", value: money(r.amount.unusedLeave) },
      { label: "مبلغ اضافه‌کار تأییدشده", value: money(r.amount.overtime), note: `ضریب ${fa(s.policy.overtimeMultiplier)}` },
      { label: "مبلغ نهایی قابل پرداخت", value: money(r.amount.total), strong: true },
    );
  }
  return lines;
}

function dayCells(d: DayInfo, name?: string): Cell[] {
  const note = [...d.absences.map((a) => a.reason), d.leave?.note, ...d.sessions.map((s) => s.note)].filter(Boolean).join(" · ");
  const row: Cell[] = [dayShort(d.day), WEEKDAY_NAMES[weekdayOf(d.day)], d.firstIn ? clock(d.firstIn) : "", d.lastOut ? clock(d.lastOut) : "", hours(d.workedMin), STATUS_TEXT[d.status], hours(d.lateMin), hours(d.earlyMin), hours(d.absences.reduce((s, a) => s + a.minutes, 0)), note];
  return name ? [name, ...row] : row;
}
const DAY_HEAD = ["تاریخ", "روز", "ورود", "خروج", "حضور (ساعت)", "وضعیت", "تأخیر (ساعت)", "خروج زودهنگام (ساعت)", "غیبت (ساعت)", "توضیحات مدیر"];
const MONTH_HEAD = ["کارمند", "شناسه", "روز کاری", "روز حضور", "روز مرخصی", "غیبت موجه (روز)", "غیبت غیرموجه (روز)", "موظفی", "حضور واقعی", "تأخیر", "خروج زودهنگام", "غیبت موجه", "غیبت غیرموجه", "جریمه اضافی", "مرخصی استفاده‌نشده", "کارکرد تعدیل‌شده", "کسری کار", "اضافه‌کار اولیه", "اضافه‌کار تأییدشده", "قابل پرداخت", "مبلغ نهایی"];
function monthCells(s: MonthSummary): Cell[] {
  const r = s.result;
  return [s.employee.fullName, s.employee.code, s.counts.planned, s.counts.present, s.counts.leaveDays, s.counts.justifiedDays, s.counts.unjustifiedDays, r.obligationSet ? hours(r.obligationMin) : "", hours(r.actualMin), hours(r.lateMin), hours(r.earlyMin), hours(r.justifiedMin), hours(r.unjustifiedMin), hours(r.penaltyMin), hours(r.leaveUnusedMin), hours(r.adjustedMin), hours(r.shortfallMin), hours(r.overtimeInitialMin), hours(r.overtimeApprovedMin), hours(r.payableMin), r.amount ? Math.round(r.amount.total) : ""];
}

export function monthlySheets(db: DB, month: MonthKey, now: number, only?: Employee): SheetData[] {
  const list = (only ? [only] : employeesFor(db, month)).map((e) => monthSummary(db, e, month, now));
  return [
    { name: `خلاصه ${monthLabel(month)}`, rows: [MONTH_HEAD, ...list.map(monthCells)] },
    ...list.map((s) => ({ name: s.employee.fullName, rows: [DAY_HEAD, ...s.days.filter((d) => d.status !== "none" && d.status !== "future").map((d) => dayCells(d))] })),
  ];
}
export function monthlyCsvRows(db: DB, month: MonthKey, now: number, only?: Employee): Cell[][] {
  if (only) return [DAY_HEAD, ...monthSummary(db, only, month, now).days.filter((d) => d.status !== "none" && d.status !== "future").map((d) => dayCells(d))];
  return [MONTH_HEAD, ...employeesFor(db, month).map((e) => monthCells(monthSummary(db, e, month, now)))];
}
export function dailyRows(db: DB, day: DayKey, now: number): Cell[][] {
  return [["کارمند", ...DAY_HEAD], ...db.employees.map((e) => ({ e, d: dayInfo(db, e, day, now) })).filter((x) => x.d.status !== "none").map((x) => dayCells(x.d, x.e.fullName))];
}

const CSS = `@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font-family:Vazirmatn,Tahoma,"Noto Naskh Arabic",sans-serif;direction:rtl;color:#0f1b3d;font-size:11px;margin:0}
header{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #1b2f6b;padding-bottom:8px;margin-bottom:14px}
h1{font-size:18px;margin:0;color:#1b2f6b}h2{font-size:13px;margin:18px 0 6px;color:#1b2f6b}.sub{color:#525c76}
table{width:100%;border-collapse:collapse;margin-bottom:6px}th,td{border:1px solid #dde2eb;padding:5px 6px;text-align:right;vertical-align:top}th{background:#eef1f7;font-weight:700}
tr{page-break-inside:avoid}.strong td{font-weight:700;background:#f3f7f4}.two{display:grid;grid-template-columns:1fr 1fr;gap:0 16px}
.sign{display:flex;justify-content:space-between;margin-top:36px}.sign div{width:40%;border-top:1px solid #525c76;padding-top:6px;text-align:center}footer{margin-top:14px;color:#525c76;font-size:9px}`;

function page(title: string, sub: string, shop: string, body: string, now: number): string {
  return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><style>${CSS}</style></head><body><header><div><h1>${esc(title)}</h1><div class="sub">${esc(sub)}</div></div><div class="sub">${esc(shop)} · آریانا حضور</div></header>${body}<footer>تاریخ تهیه گزارش: ${dayLabel(dayKeyOfNow(now))} ساعت ${clock(now)}</footer></body></html>`;
}
function dayKeyOfNow(now: number): DayKey {
  return dayKeyOf(now);
}
const table = (head: string[], rows: (string | number)[][], strong: number[] = []) => `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r, i) => `<tr${strong.includes(i) ? ' class="strong"' : ""}>${r.map((c) => `<td>${esc(String(c))}</td>`).join("")}</tr>`).join("")}</tbody></table>`;

function dayRowsHtml(days: DayInfo[]): string {
  return table(
    ["تاریخ", "روز", "ورود", "خروج", "حضور", "وضعیت", "تأخیر", "خروج زودهنگام", "توضیحات"],
    days.map((d) => [dayShort(d.day), WEEKDAY_NAMES[weekdayOf(d.day)], d.firstIn ? clock(d.firstIn) : "—", d.lastOut ? clock(d.lastOut) : "—", d.workedMin ? hm(d.workedMin) : "—", STATUS_TEXT[d.status] + (d.manual ? " (ثبت مدیر)" : ""), d.lateMin ? hm(d.lateMin) : "—", d.earlyMin ? hm(d.earlyMin) : "—", [...d.absences.map((a) => a.reason), d.leave?.note, ...d.sessions.map((s) => s.note)].filter(Boolean).join(" · ")]),
  );
}

export function settlementPdf(db: DB, s: MonthSummary, now: number, finalizedAt?: number): string {
  const lines = settlementLines(s);
  const body = `<h2>خلاصه کارکرد و تسویه</h2>${table(["شاخص", "مقدار", "توضیح"], lines.map((l) => [l.label, l.value, l.note ?? ""]), lines.map((l, i) => (l.strong ? i : -1)).filter((i) => i >= 0))}
<h2>نحوه محاسبه کارکرد تعدیل‌شده</h2>${table(["", "شرح", "ساعت"], s.result.steps.map((st) => [st.sign, st.label, hm(st.minutes)]), [s.result.steps.length - 1])}
<h2>ریز حضور روزانه</h2>${dayRowsHtml(s.days.filter((d) => d.status !== "none" && d.status !== "future"))}
<div class="sign"><div>امضای مدیر</div><div>امضای کارمند</div></div>`;
  return page(`گزارش کارکرد و تسویه ${monthLabel(s.month)}`, `${s.employee.fullName} · شناسه ${fa(s.employee.code)} · ${finalizedAt ? `تسویه تأییدشده در ${dayShort(dayKeyOf(finalizedAt))}` : "پیش‌نمایش (تأییدنشده)"}`, db.settings.shopName, body, now);
}

export function overviewPdf(db: DB, month: MonthKey, now: number): string {
  const list = employeesFor(db, month).map((e) => monthSummary(db, e, month, now));
  const body = `<h2>مقایسه کارکنان</h2>${table(
    ["کارمند", "روز حضور", "موظفی", "حضور واقعی", "غیبت غیرموجه", "جریمه", "کارکرد تعدیل‌شده", "کسری", "اضافه‌کار تأییدشده", "قابل پرداخت", ...(list.some((s) => s.result.amount) ? ["مبلغ نهایی"] : [])],
    list.map((s) => [s.employee.fullName, fa(s.counts.present), s.result.obligationSet ? hm(s.result.obligationMin) : "—", hm(s.result.actualMin), hm(s.result.unjustifiedMin), hm(s.result.penaltyMin), hm(s.result.adjustedMin), hm(s.result.shortfallMin), s.result.overtimePending ? "در انتظار" : hm(s.result.overtimeApprovedMin), hm(s.result.payableMin), ...(list.some((x) => x.result.amount) ? [s.result.amount ? money(s.result.amount.total) : "—"] : [])]),
  )}`;
  return page(`گزارش کلی کارکنان ${monthLabel(month)}`, `${fa(list.length)} کارمند`, db.settings.shopName, body, now);
}

export function dailyPdf(db: DB, day: DayKey, now: number): string {
  const rows = db.employees.map((e) => ({ e, d: dayInfo(db, e, day, now) })).filter((x) => x.d.status !== "none");
  const body = table(
    ["کارمند", "ورود", "خروج", "مدت حضور", "وضعیت", "تأخیر", "خروج زودهنگام", "توضیحات مدیر"],
    rows.map(({ e, d }) => [e.fullName, d.firstIn ? clock(d.firstIn) : "—", d.lastOut ? clock(d.lastOut) : "—", d.workedMin ? hm(d.workedMin) : "—", STATUS_TEXT[d.status] + (d.manual ? " (ثبت مدیر)" : ""), d.lateMin ? hm(d.lateMin) : "—", d.earlyMin ? hm(d.earlyMin) : "—", [...d.absences.map((a) => a.reason), d.leave?.note, ...d.sessions.map((s) => s.note)].filter(Boolean).join(" · ")]),
  );
  return page("گزارش روزانه حضور و غیاب", dayLabel(day), db.settings.shopName, body, now);
}
