// Jalali calendar and Persian formatting. Day keys are Jalali ("1405-09-30"), month keys "1405-09".
import { d2j, j2d, jalaaliMonthLength, toGregorian, toJalaali } from "jalaali-js";

export type DayKey = string;
export type MonthKey = string;

export const MONTH_NAMES = ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"];
/** Persian week, index 0 = Saturday. */
export const WEEKDAY_NAMES = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"];
export const WEEKDAY_SHORT = ["ش", "ی", "د", "س", "چ", "پ", "ج"];

let digitMode: "fa" | "en" = "fa";
export function setDigitMode(mode: "fa" | "en") {
  digitMode = mode;
}
const FA = "۰۱۲۳۴۵۶۷۸۹";
/** Renders digits in the manager's chosen numerals. */
export function fa(value: string | number): string {
  const s = String(value);
  return digitMode === "fa" ? s.replace(/[0-9]/g, (d) => FA[Number(d)]) : s;
}
/** Accepts Persian and Arabic numerals the way people type them. */
export function toLatinDigits(s: string): string {
  return s.replace(/[۰-۹]/g, (d) => String(FA.indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}
export function parseNumber(s: string): number | null {
  const clean = toLatinDigits(s).replace(/[,٬\s]/g, "").replace("٫", ".").replace("/", ".");
  if (clean === "" || !/^-?\d*\.?\d*$/.test(clean)) return null;
  const n = Number(clean);
  return Number.isFinite(n) ? n : null;
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");
export function makeDayKey(jy: number, jm: number, jd: number): DayKey {
  return `${pad(jy, 4)}-${pad(jm)}-${pad(jd)}`;
}
export function parts(day: DayKey): { jy: number; jm: number; jd: number } {
  const [jy, jm, jd] = day.split("-").map(Number);
  return { jy, jm, jd };
}
export function dayKeyOf(ts: number | Date): DayKey {
  const d = typeof ts === "number" ? new Date(ts) : ts;
  const j = toJalaali(d.getFullYear(), d.getMonth() + 1, d.getDate());
  return makeDayKey(j.jy, j.jm, j.jd);
}
/** Local timestamp of a Jalali day at `minutes` past midnight. */
export function tsOf(day: DayKey, minutes = 0): number {
  const { jy, jm, jd } = parts(day);
  const g = toGregorian(jy, jm, jd);
  return new Date(g.gy, g.gm - 1, g.gd, 0, minutes, 0, 0).getTime();
}
export function minutesOfDay(ts: number): number {
  const d = new Date(ts);
  return d.getHours() * 60 + d.getMinutes();
}
export function monthOf(day: DayKey): MonthKey {
  return day.slice(0, 7);
}
export function monthKeyOf(ts: number): MonthKey {
  return monthOf(dayKeyOf(ts));
}
export function addDays(day: DayKey, n: number): DayKey {
  const { jy, jm, jd } = parts(day);
  const j = d2j(j2d(jy, jm, jd) + n);
  return makeDayKey(j.jy, j.jm, j.jd);
}
/** A running day number: the difference of two is the number of days between them. */
export function dayNumber(day: DayKey): number {
  const { jy, jm, jd } = parts(day);
  return j2d(jy, jm, jd);
}
export function addMonths(month: MonthKey, n: number): MonthKey {
  const [jy, jm] = month.split("-").map(Number);
  const total = jy * 12 + (jm - 1) + n;
  return `${pad(Math.floor(total / 12), 4)}-${pad((total % 12) + 1)}`;
}
export function daysOfMonth(month: MonthKey): DayKey[] {
  const [jy, jm] = month.split("-").map(Number);
  const len = jalaaliMonthLength(jy, jm);
  return Array.from({ length: len }, (_, i) => makeDayKey(jy, jm, i + 1));
}
/** 0 = Saturday … 6 = Friday. */
export function weekdayOf(day: DayKey): number {
  const { jy, jm, jd } = parts(day);
  return (j2d(jy, jm, jd) + 2) % 7;
}
export function isValidDay(jy: number, jm: number, jd: number): boolean {
  return jm >= 1 && jm <= 12 && jd >= 1 && jd <= jalaaliMonthLength(jy, jm);
}

export function monthLabel(month: MonthKey): string {
  const [jy, jm] = month.split("-").map(Number);
  return `${MONTH_NAMES[jm - 1]} ${fa(jy)}`;
}
export function dayLabel(day: DayKey, withWeekday = true): string {
  const { jy, jm, jd } = parts(day);
  const base = `${fa(jd)} ${MONTH_NAMES[jm - 1]} ${fa(jy)}`;
  return withWeekday ? `${WEEKDAY_NAMES[weekdayOf(day)]} ${base}` : base;
}
export function dayShort(day: DayKey): string {
  const { jy, jm, jd } = parts(day);
  return fa(`${jy}/${pad(jm)}/${pad(jd)}`);
}
export function clock(ts: number, seconds = false): string {
  const d = new Date(ts);
  return fa(`${pad(d.getHours())}:${pad(d.getMinutes())}${seconds ? `:${pad(d.getSeconds())}` : ""}`);
}
export function clockOfMinutes(min: number): string {
  return fa(`${pad(Math.floor(min / 60))}:${pad(min % 60)}`);
}
export function dateTime(ts: number): string {
  return `${dayShort(dayKeyOf(ts))} ${clock(ts)}`;
}
/** "08:30" (any numerals) → minutes past midnight. */
export function parseClock(s: string): number | null {
  const m = /^\s*(\d{1,2})\s*[:٫.،,]\s*(\d{1,2})\s*$/.exec(toLatinDigits(s));
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  return h < 24 && mi < 60 ? h * 60 + mi : null;
}
/** Like parseClock, and a bare hour ("8", "16") counts as that hour sharp. */
export function parseShiftClock(s: string): number | null {
  const t = toLatinDigits(s).trim();
  if (/^\d{1,2}$/.test(t)) return Number(t) < 24 ? Number(t) * 60 : null;
  return parseClock(t);
}
/** Minutes as hours:minutes, e.g. 495 → "۸:۱۵". */
export function hm(min: number): string {
  const sign = min < 0 ? "−" : "";
  const a = Math.abs(Math.round(min));
  return fa(`${sign}${Math.floor(a / 60)}:${pad(a % 60)}`);
}
export function hoursText(min: number): string {
  const a = Math.abs(Math.round(min));
  const h = Math.floor(a / 60);
  const m = a % 60;
  if (h && m) return `${fa(h)} ساعت و ${fa(m)} دقیقه`;
  if (h) return `${fa(h)} ساعت`;
  return `${fa(m)} دقیقه`;
}
export function money(amount: number): string {
  return `${fa(Math.round(amount).toLocaleString("en-US").replace(/,/g, "٬"))} تومان`;
}
/** Hours as people type them: "180", "7.5", "7:30" → minutes. */
export function parseHours(s: string): number | null {
  const t = toLatinDigits(s).trim();
  const m = /^(\d{1,4})\s*:\s*(\d{1,2})$/.exec(t);
  if (m) return Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : null;
  const n = parseNumber(t);
  return n == null || n < 0 ? null : Math.round(n * 60);
}
/** Minutes as an editable hours value: 10800 → "180", 450 → "7:30". */
export function hoursInput(min: number): string {
  return min % 60 === 0 ? String(min / 60) : `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
}
