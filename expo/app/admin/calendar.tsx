import { useState } from "react";
import { View } from "react-native";

import { Btn, Field, JalaliCalendar, Row, Screen, Section, Sheet, T, useRun } from "@/components/kit";
import { policyFor } from "@/lib/engine/month";
import { toggleHoliday } from "@/lib/repo";
import { useDB } from "@/lib/store";
import { dayLabel, monthKeyOf, monthOf, weekdayOf, type DayKey } from "@/lib/time";

export default function WorkCalendar() {
  const db = useDB();
  const run = useRun();
  const [month, setMonth] = useState(monthKeyOf(Date.now()));
  const [day, setDay] = useState<DayKey | null>(null);
  const [title, setTitle] = useState("");
  const policy = policyFor(db, month);
  const holidays = new Map(db.holidays.map((h) => [h.day, h.title]));
  const names = new Map(db.employees.map((e) => [e.id, e.fullName]));
  const leaves = db.leaves.filter((l) => l.status === "approved");
  const absences = db.absences.filter((a) => !a.void && a.kind === "full");
  const monthHolidays = db.holidays.filter((h) => monthOf(h.day) === month).sort((a, b) => (a.day < b.day ? -1 : 1));
  const dayLeaves = day ? leaves.filter((l) => l.day === day) : [];
  const dayAbsences = day ? absences.filter((a) => a.day === day) : [];
  const isHoliday = day ? holidays.has(day) : false;

  return (
    <Screen>
      <JalaliCalendar
        month={month}
        onMonth={setMonth}
        onDay={(d) => { setTitle(holidays.get(d) ?? ""); setDay(d); }}
        renderDay={(d) => {
          if (holidays.has(d)) return { tone: "bad" };
          if (!policy.weekDays[weekdayOf(d)]) return { tone: "muted" };
          if (absences.some((a) => a.day === d && a.status === "unjustified")) return { tone: "warn", dot: true };
          if (leaves.some((l) => l.day === d) || absences.some((a) => a.day === d)) return { tone: "primary", dot: true };
          return {};
        }}
      />
      <View className="flex-row flex-wrap gap-inset">
        {[["bg-destructive/10", "تعطیل اعلام‌شده"], ["bg-secondary", "روز غیرکاری هفته"], ["bg-primary/10", "مرخصی یا غیبت موجه"], ["bg-warn/15", "غیبت غیرموجه"]].map(([c, l]) => (
          <View key={l} className="flex-row items-center gap-stack">
            <View className={`h-[16px] w-[16px] rounded-[5px] ${c}`} />
            <T size={13} className="text-muted-foreground">{l}</T>
          </View>
        ))}
      </View>
      <Section title="تعطیلات این ماه" footer="روزهای کاری هفته در «قوانین محاسبه» تعیین می‌شود. برای اعلام تعطیلی، روی روز بزنید.">
        {monthHolidays.length ? monthHolidays.map((h) => <Row key={h.id} title={dayLabel(h.day)} subtitle={h.title} onPress={() => { setTitle(h.title); setDay(h.day); }} />) : <Row title="تعطیلی اعلام نشده است" />}
      </Section>

      <Sheet visible={day != null} onClose={() => setDay(null)} title={day ? dayLabel(day) : ""}>
        <T className="text-muted-foreground">{day ? (isHoliday ? `تعطیل: ${holidays.get(day)}` : policy.weekDays[weekdayOf(day)] ? "روز کاری" : "روز غیرکاری هفته") : ""}</T>
        {dayLeaves.map((l) => <T key={l.id}>{`مرخصی: ${names.get(l.employeeId) ?? ""}`}</T>)}
        {dayAbsences.map((a) => <T key={a.id}>{`غیبت ${a.status === "justified" ? "موجه" : "غیرموجه"}: ${names.get(a.employeeId) ?? ""}`}</T>)}
        {isHoliday ? null : <Field label="عنوان تعطیلی" value={title} onChangeText={setTitle} placeholder="مثلاً تعطیل رسمی" />}
        <Btn kind={isHoliday ? "danger" : "primary"} label={isHoliday ? "حذف تعطیلی این روز" : "اعلام تعطیلی این روز"} onPress={async () => { const d = day; if (!d) return; setDay(null); await run(() => toggleHoliday(d, title), isHoliday ? "تعطیلی حذف شد" : "روز تعطیل اعلام شد"); }} />
      </Sheet>
    </Screen>
  );
}
