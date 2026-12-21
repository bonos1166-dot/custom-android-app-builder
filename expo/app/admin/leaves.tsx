import { useState } from "react";

import { Badge, Btn, Choice, DayField, Empty, Field, MonthSwitcher, Row, Screen, Section, Sheet, T, useRun } from "@/components/kit";
import { policyFor } from "@/lib/engine/month";
import { addLeave, decideLeave } from "@/lib/repo";
import { useDB } from "@/lib/store";
import { dayKeyOf, dayLabel, fa, monthKeyOf, monthOf } from "@/lib/time";
import type { LeaveRecord } from "@/lib/types";

const NAMES = { pending: "در انتظار", approved: "تأییدشده", rejected: "ردشده" } as const;

export default function Leaves() {
  const db = useDB();
  const run = useRun();
  const [month, setMonth] = useState(monthKeyOf(Date.now()));
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<LeaveRecord | null>(null);
  const staff = db.employees.filter((e) => e.active);
  const [employeeId, setEmployeeId] = useState(staff[0]?.id ?? "");
  const [day, setDay] = useState(dayKeyOf(Date.now()));
  const [note, setNote] = useState("");
  const names = new Map(db.employees.map((e) => [e.id, e.fullName]));
  const quota = policyFor(db, month).leaveDaysPerMonth;
  const list = db.leaves.filter((l) => monthOf(l.day) === month).sort((a, b) => (a.day < b.day ? 1 : -1));

  const add = async (approve: boolean) => {
    if (await run(() => addLeave(employeeId, day, note, approve), approve ? "مرخصی تأیید شد" : "درخواست مرخصی ثبت شد")) {
      setAdding(false);
      setNote("");
    }
  };
  const decide = async (status: "approved" | "rejected" | "pending") => {
    const l = selected;
    if (!l) return;
    setSelected(null);
    await run(() => decideLeave(l.id, status), `وضعیت مرخصی: ${NAMES[status]}`);
  };

  return (
    <Screen footer={<Btn label="ثبت مرخصی" disabled={staff.length === 0} onPress={() => { setEmployeeId(staff[0]?.id ?? ""); setAdding(true); }} />}>
      <MonthSwitcher month={month} onChange={setMonth} />
      <Section title="سهمیه مرخصی استحقاقی این ماه" footer="فقط مرخصی تأییدشده از سهمیه کم می‌شود. مرخصی استفاده‌نشده در تسویه جداگانه محاسبه می‌شود.">
        {staff.map((e) => {
          const used = db.leaves.filter((l) => l.employeeId === e.id && monthOf(l.day) === month && l.status === "approved").length;
          return <Row key={e.id} title={e.fullName} value={`${fa(used)} از ${fa(quota)} روز`} />;
        })}
      </Section>
      {list.length ? (
        <Section title="مرخصی‌های ثبت‌شده">
          {list.map((l) => (
            <Row key={l.id} title={`${names.get(l.employeeId) ?? ""} · ${dayLabel(l.day)}`} subtitle={l.note} right={<Badge label={NAMES[l.status]} tone={l.status === "approved" ? "ok" : l.status === "pending" ? "warn" : "muted"} />} onPress={() => setSelected(l)} />
          ))}
        </Section>
      ) : (
        <Empty icon="calendar" title="در این ماه مرخصی ثبت نشده است" />
      )}

      <Sheet visible={adding} onClose={() => setAdding(false)} title="ثبت مرخصی">
        <Choice options={staff.map((e) => ({ label: e.fullName, value: e.id }))} value={employeeId} onChange={setEmployeeId} />
        <DayField label="روز مرخصی" day={day} onChange={setDay} />
        <Field label="توضیح (اختیاری)" value={note} onChangeText={setNote} />
        <Btn label="ثبت و تأیید" onPress={() => add(true)} />
        <Btn kind="tinted" label="ثبت به‌عنوان درخواست" onPress={() => add(false)} />
      </Sheet>
      <Sheet visible={selected != null} onClose={() => setSelected(null)} title={selected ? `${names.get(selected.employeeId) ?? ""} · ${dayLabel(selected.day)}` : ""}>
        <T className="text-muted-foreground">{selected ? `وضعیت فعلی: ${NAMES[selected.status]}${selected.note ? ` · ${selected.note}` : ""}` : ""}</T>
        {selected?.status !== "approved" ? <Btn kind="accent" label="تأیید مرخصی" onPress={() => decide("approved")} /> : null}
        {selected?.status !== "rejected" ? <Btn kind="danger" label="رد مرخصی" onPress={() => decide("rejected")} /> : null}
        {selected?.status !== "pending" ? <Btn kind="ghost" label="برگرداندن به «در انتظار»" onPress={() => decide("pending")} /> : null}
      </Sheet>
    </Screen>
  );
}
