import { useState } from "react";

import { Badge, Btn, Empty, Field, MonthSwitcher, Row, Screen, Section, Sheet, T, useRun } from "@/components/kit";
import { monthSummary, type MonthSummary } from "@/lib/engine/month";
import { employeesFor } from "@/lib/export/reports";
import { decideOvertime } from "@/lib/repo";
import { useDB } from "@/lib/store";
import { clock, dayKeyOf, dayLabel, hm, hoursInput, money, monthKeyOf, monthLabel, parseHours } from "@/lib/time";

export default function Overtime() {
  const db = useDB();
  const run = useRun();
  const [month, setMonth] = useState(monthKeyOf(Date.now()));
  const [selected, setSelected] = useState<MonthSummary | null>(null);
  const [hours, setHours] = useState("");
  const [note, setNote] = useState("");
  const list = employeesFor(db, month).map((e) => monthSummary(db, e, month, Date.now()));
  const record = (id: string) => db.overtimes.find((o) => o.employeeId === id && o.month === month);
  const decide = async (status: "approved" | "rejected") => {
    const s = selected;
    if (!s) return;
    if (await run(() => decideOvertime(s.employee.id, month, status, parseHours(hours) ?? 0, note), status === "approved" ? "اضافه‌کار تأیید شد" : "اضافه‌کار رد شد")) setSelected(null);
  };
  // Days that ran past the end of the working day: where the extra hours were made.
  const longDays = selected ? selected.days.filter((d) => d.sessions.length && d.workedMin > (selected.obligation?.dailyMinutes ?? db.settings.dailyMinutes)) : [];
  return (
    <Screen>
      <MonthSwitcher month={month} onChange={setMonth} />
      {list.length ? (
        <Section footer={list[0].policy.overtimeRequiresApproval ? "حضور بیش از موظفی خودکار قابل پرداخت نمی‌شود؛ تا تأیید مدیر، اضافه‌کار اولیه است." : "طبق قوانین این ماه، اضافه‌کار بدون نیاز به تأیید محاسبه می‌شود."}>
          {list.map((s) => {
            const rec = record(s.employee.id);
            const r = s.result;
            const label = !r.obligationSet ? "موظفی تعیین نشده" : r.overtimeInitialMin === 0 ? "ندارد" : rec?.status === "approved" ? "تأییدشده" : rec?.status === "rejected" ? "ردشده" : "در انتظار";
            return <Row key={s.employee.id} title={s.employee.fullName} subtitle={r.obligationSet ? `اولیه ${hm(r.overtimeInitialMin)} · تأییدشده ${hm(r.overtimeApprovedMin)}${r.amount ? ` · ${money(r.amount.overtime)}` : ""}` : undefined} right={<Badge label={label} tone={label === "تأییدشده" ? "ok" : label === "در انتظار" ? "warn" : "muted"} />} onPress={r.overtimeInitialMin > 0 && s.policy.overtimeRequiresApproval ? () => { setHours(hoursInput(rec?.status === "approved" ? rec.approvedMinutes : r.overtimeInitialMin)); setNote(rec?.note ?? ""); setSelected(s); } : undefined} />;
          })}
        </Section>
      ) : (
        <Empty icon="timer" title="کارمندی برای این ماه نیست" />
      )}
      <Sheet visible={selected != null} onClose={() => setSelected(null)} title={selected ? `اضافه‌کار ${monthLabel(month)} · ${selected.employee.fullName}` : ""}>
        <T className="text-muted-foreground">{selected ? `موظفی ${hm(selected.result.effectiveObligationMin)} · کارکرد تعدیل‌شده ${hm(selected.result.adjustedMin)} · اضافه‌کار اولیه ${hm(selected.result.overtimeInitialMin)} ساعت` : ""}</T>
        {longDays.map((d) => (
          <T key={d.day} size={13} className="text-muted-foreground">{`${dayLabel(d.day, false)} · ${clock(d.firstIn!)} تا ${d.lastOut ? clock(d.lastOut) : "—"} · ${hm(d.workedMin)} ساعت`}</T>
        ))}
        {record(selected?.employee.id ?? "")?.decidedAt ? <T size={13} className="text-muted-foreground">{`آخرین تصمیم: ${dayLabel(dayKeyOf(record(selected!.employee.id)!.decidedAt!), false)}`}</T> : null}
        <Field label="ساعت اضافه‌کار قابل پرداخت" value={hours} onChangeText={setHours} keyboardType="numbers-and-punctuation" />
        <Field label="توضیح (اختیاری)" value={note} onChangeText={setNote} />
        <Btn kind="accent" label="تأیید اضافه‌کار" onPress={() => decide("approved")} />
        <Btn kind="danger" label="رد اضافه‌کار" onPress={() => decide("rejected")} />
      </Sheet>
    </Screen>
  );
}
