import { useState } from "react";

import { Badge, Btn, Choice, DayField, Empty, Field, MonthSwitcher, Row, Screen, Section, Sheet, T, useRun } from "@/components/kit";
import { addPartialAbsence, removeAbsence, setAbsence } from "@/lib/repo";
import { useDB } from "@/lib/store";
import { dayKeyOf, dayLabel, hm, monthKeyOf, monthOf, parseHours } from "@/lib/time";
import type { AbsenceRecord } from "@/lib/types";

type Status = "justified" | "unjustified";
const STATUS = [{ label: "غیرموجه", value: "unjustified" as const }, { label: "موجه", value: "justified" as const }];

export default function Absences() {
  const db = useDB();
  const run = useRun();
  const [month, setMonth] = useState(monthKeyOf(Date.now()));
  const [selected, setSelected] = useState<AbsenceRecord | null>(null);
  const [status, setStatus] = useState<Status>("unjustified");
  const [reason, setReason] = useState("");
  const [adding, setAdding] = useState(false);
  const staff = db.employees.filter((e) => e.active);
  const [employeeId, setEmployeeId] = useState("");
  const [day, setDay] = useState(dayKeyOf(Date.now()));
  const [hours, setHours] = useState("");
  const names = new Map(db.employees.map((e) => [e.id, e.fullName]));
  const list = db.absences.filter((a) => !a.void && monthOf(a.day) === month).sort((a, b) => (a.day < b.day ? 1 : -1));
  const history = selected ? db.audit.filter((l) => l.entityId === selected.id).reverse() : [];

  const save = async () => {
    const a = selected;
    if (!a) return;
    if (await run(() => setAbsence(a.id, { status, reason }), "وضعیت غیبت ذخیره شد")) setSelected(null);
  };
  const add = async () => {
    if (await run(() => addPartialAbsence(employeeId, day, parseHours(hours) ?? 0, status, reason), "غیبت ساعتی ثبت شد")) setAdding(false);
  };

  return (
    <Screen footer={<Btn label="ثبت غیبت ساعتی" disabled={staff.length === 0} onPress={() => { setEmployeeId(staff[0]?.id ?? ""); setStatus("unjustified"); setReason(""); setHours(""); setAdding(true); }} />}>
      <MonthSwitcher month={month} onChange={setMonth} />
      {list.length ? (
        <Section footer="غیبت روز کاری بدون مجوز قبلی، غیرموجه ثبت می‌شود. هر ساعت غیبت غیرموجه یک ساعت جریمه اضافی دارد؛ غیبت موجه جریمه ندارد.">
          {list.map((a) => (
            <Row key={a.id} title={`${names.get(a.employeeId) ?? ""} · ${dayLabel(a.day)}`} subtitle={`${a.kind === "full" ? "روز کامل" : "ساعتی"} · ${hm(a.minutes)} ساعت${a.status === "unjustified" ? ` · جریمه اضافی ${hm(a.minutes)}` : ""}${a.reason ? ` · ${a.reason}` : ""}`} right={<Badge label={a.status === "justified" ? "موجه" : "غیرموجه"} tone={a.status === "justified" ? "info" : "bad"} />} onPress={() => { setStatus(a.status); setReason(a.reason ?? ""); setSelected(a); }} />
          ))}
        </Section>
      ) : (
        <Empty icon="checkmark.circle" title="در این ماه غیبتی ثبت نشده است" />
      )}

      <Sheet visible={selected != null} onClose={() => setSelected(null)} title={selected ? `${names.get(selected.employeeId) ?? ""} · ${dayLabel(selected.day)}` : ""}>
        <Choice options={STATUS} value={status} onChange={setStatus} />
        <Field label="دلیل غیبت" value={reason} onChangeText={setReason} />
        <Btn label="ذخیره" onPress={save} />
        {selected && !selected.auto ? <Btn kind="danger" label="حذف این غیبت ساعتی" onPress={async () => { const a = selected; setSelected(null); await run(() => removeAbsence(a.id, reason), "غیبت حذف شد"); }} /> : null}
        {history.length ? <T size={13} w="medium" className="text-muted-foreground">سابقه تغییر وضعیت</T> : null}
        {history.map((h) => (
          <T key={h.id} size={13} className="text-muted-foreground">{`${dayLabel(dayKeyOf(h.at), false)} · ${h.before ? `${h.before} ← ` : ""}${h.after ?? h.summary}`}</T>
        ))}
      </Sheet>
      <Sheet visible={adding} onClose={() => setAdding(false)} title="ثبت غیبت ساعتی">
        <Choice options={staff.map((e) => ({ label: e.fullName, value: e.id }))} value={employeeId} onChange={setEmployeeId} />
        <DayField label="روز" day={day} onChange={setDay} max={dayKeyOf(Date.now())} />
        <Field label="مدت غیبت (ساعت)" value={hours} onChangeText={setHours} keyboardType="numbers-and-punctuation" placeholder="مثلاً ۲ یا ۱:۳۰" hint="جریمه دقیقاً بر اساس همین مدت محاسبه می‌شود." />
        <Choice options={STATUS} value={status} onChange={setStatus} />
        <Field label="دلیل" value={reason} onChangeText={setReason} />
        <Btn label="ثبت" onPress={add} />
      </Sheet>
    </Screen>
  );
}
