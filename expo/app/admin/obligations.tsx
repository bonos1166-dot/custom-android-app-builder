import { useLocalSearchParams } from "expo-router";
import { useState } from "react";

import { Avatar, Btn, Empty, Field, MonthSwitcher, Row, Screen, Section, Sheet, T, useRun } from "@/components/kit";
import { obligationFor, policyFor } from "@/lib/engine/month";
import { setObligation } from "@/lib/repo";
import { useDB } from "@/lib/store";
import { addMonths, dateTime, hm, hoursInput, money, monthKeyOf, monthLabel, parseHours, parseNumber, type MonthKey } from "@/lib/time";
import type { Employee } from "@/lib/types";

export default function Obligations() {
  const params = useLocalSearchParams<{ month?: string }>();
  const db = useDB();
  const run = useRun();
  const [month, setMonth] = useState<MonthKey>(params.month ?? monthKeyOf(Date.now()));
  const [editing, setEditing] = useState<Employee | null>(null);
  const [hours, setHours] = useState("");
  const [daily, setDaily] = useState("");
  const [rate, setRate] = useState("");
  const [reason, setReason] = useState("");
  const finance = policyFor(db, month).financeEnabled;
  const staff = db.employees.filter((e) => e.active || obligationFor(db, e.id, month));

  const open = (e: Employee) => {
    const cur = obligationFor(db, e.id, month);
    // A new month starts from this employee's own previous month, never from a colleague's.
    const prev = cur ?? obligationFor(db, e.id, addMonths(month, -1));
    setHours(prev ? hoursInput(prev.minutes) : "");
    setDaily(hoursInput(prev?.dailyMinutes ?? db.settings.dailyMinutes));
    setRate(prev?.hourlyRate != null ? String(prev.hourlyRate) : "");
    setReason("");
    setEditing(e);
  };
  const save = async () => {
    if (!editing) return;
    const minutes = parseHours(hours);
    const dailyMinutes = parseHours(daily);
    const hourlyRate = rate.trim() === "" ? null : parseNumber(rate);
    const e = editing;
    const ok = await run(() => setObligation(e.id, month, { minutes: minutes ?? 0, dailyMinutes: dailyMinutes ?? 0, hourlyRate: finance ? hourlyRate : obligationFor(db, e.id, month)?.hourlyRate ?? null }, reason), "موظفی ذخیره شد");
    if (ok) setEditing(null);
  };

  return (
    <Screen>
      <MonthSwitcher month={month} onChange={setMonth} />
      {staff.length === 0 ? (
        <Empty icon="person.2" title="کارمندی برای این ماه نیست" />
      ) : (
        <Section footer="موظفی هر کارمند و هر ماه جداگانه است. تغییر یک ماه، ماه‌های دیگر یا کارکنان دیگر را تغییر نمی‌دهد.">
          {staff.map((e) => {
            const o = obligationFor(db, e.id, month);
            return <Row key={e.id} left={<Avatar employee={e} size={40} />} title={e.fullName} subtitle={o ? `روز استاندارد ${hm(o.dailyMinutes)}${finance && o.hourlyRate != null ? ` · ${money(o.hourlyRate)} در ساعت` : ""} · ${dateTime(o.updatedAt)}` : "تعیین نشده"} value={o ? `${hm(o.minutes)} ساعت` : undefined} onPress={() => open(e)} />;
          })}
        </Section>
      )}
      <Sheet visible={editing != null} onClose={() => setEditing(null)} title={`موظفی ${monthLabel(month)} · ${editing?.fullName ?? ""}`}>
        <Field label="ساعت موظفی ماهانه" value={hours} onChangeText={setHours} keyboardType="numbers-and-punctuation" placeholder="مثلاً ۱۸۰" autoFocus />
        <Field label="ساعت استاندارد یک روز" value={daily} onChangeText={setDaily} keyboardType="numbers-and-punctuation" hint="ارزش یک روز مرخصی و غیبت روز کامل با این عدد محاسبه می‌شود." />
        {finance ? <Field label="نرخ دستمزد ساعتی (تومان)" value={rate} onChangeText={setRate} keyboardType="number-pad" hint="خالی بماند، مبلغ محاسبه نمی‌شود." /> : <T size={13} className="text-muted-foreground">محاسبات مالی خاموش است؛ از «قوانین محاسبه» می‌توانید آن را روشن کنید.</T>}
        <Field label="دلیل تغییر (اختیاری)" value={reason} onChangeText={setReason} />
        <Btn label="ذخیره" onPress={save} />
      </Sheet>
    </Screen>
  );
}
