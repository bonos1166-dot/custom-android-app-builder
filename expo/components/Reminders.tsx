// Reminders for the manager, kept equal to the app's state: an id that no longer applies is cancelled by the schedule.
import { useMemo } from "react";

import { useNow } from "@/components/native";
import { policyFor } from "@/lib/engine/month";
import { defineNotifications, type Planned } from "@/lib/os/notifications";
import { useDB } from "@/lib/store";
import { addMonths, dayKeyOf, daysOfMonth, monthLabel, monthOf, tsOf } from "@/lib/time";

export const reminders = defineNotifications({
  checkout: { label: "خروج ثبت‌نشده", interruption: "timeSensitive" },
  morning: { label: "ورود دیرهنگام و غیبت" },
  monthEnd: { label: "پایان ماه و تسویه" },
  backup: { label: "پشتیبان‌گیری" },
});

type Kind = "checkout" | "morning" | "monthEnd" | "backup";

export function Reminders() {
  const db = useDB();
  const now = useNow("hour").getTime();
  const list = useMemo(() => {
    const s = db.settings;
    const today = dayKeyOf(now);
    const month = monthOf(today);
    const policy = policyFor(db, month);
    const out: Planned<Kind>[] = [];
    const future = (ts: number) => ts > now + 60_000;
    if (s.notifyCheckout) {
      const open = db.sessions.filter((x) => x.status === "open" && x.day === today);
      const at = tsOf(today, Math.min(policy.workEnd + 20, 23 * 60 + 55));
      if (open.length && future(at)) {
        const names = open.map((x) => db.employees.find((e) => e.id === x.employeeId)?.fullName).filter(Boolean).join("، ");
        out.push({ id: `checkout-${today}`, kind: "checkout", title: "خروج ثبت نشده است", body: `${names} هنوز خروج خود را ثبت نکرده‌اند.`, at: new Date(at) });
      }
    }
    if (s.notifyMorning) {
      const at = tsOf(today, policy.workStart + policy.graceMinutes + 20);
      const here = new Set(db.sessions.filter((x) => x.day === today).map((x) => x.employeeId));
      const missing = db.employees.filter((e) => e.active && !here.has(e.id) && !db.leaves.some((l) => l.employeeId === e.id && l.day === today && l.status === "approved"));
      const planned = policy.weekDays[(new Date(now).getDay() + 1) % 7] && !db.holidays.some((h) => h.day === today);
      if (planned && missing.length && future(at)) out.push({ id: `morning-${today}`, kind: "morning", title: "ورود دیرهنگام یا غیبت", body: `${missing.map((e) => e.fullName).join("، ")} هنوز ورود ثبت نکرده‌اند.`, at: new Date(at) });
    }
    if (s.notifyMonthEnd) {
      const days = daysOfMonth(month);
      const last = tsOf(days[days.length - 1], 18 * 60);
      if (future(last)) out.push({ id: `monthend-${month}`, kind: "monthEnd", title: `پایان ${monthLabel(month)}`, body: "موظفی ماه آینده را تعیین کنید و حضور این ماه را بررسی کنید.", at: new Date(last) });
      const first = tsOf(daysOfMonth(addMonths(month, 1))[0], 10 * 60);
      out.push({ id: `settle-${month}`, kind: "monthEnd", title: `تسویه ${monthLabel(month)}`, body: "گزارش ماهانه آماده بررسی و تأیید تسویه است.", at: new Date(first) });
    }
    if (s.notifyBackup && db.employees.length) {
      const due = (s.lastBackupAt ?? s.installedAt) + 7 * 86_400_000;
      const at = Math.max(due, now + 3_600_000);
      out.push({ id: `backup-${dayKeyOf(due)}`, kind: "backup", title: "یادآوری پشتیبان‌گیری", body: "یک هفته از آخرین پشتیبان گذشته است.", at: new Date(at) });
    }
    return out;
  }, [db, now]);
  reminders.useSchedule(list);
  return null;
}
