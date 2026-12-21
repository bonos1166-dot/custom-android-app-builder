import { useState } from "react";

import { Btn, Choice, DayField, Empty, Field, Row, Screen, Section, Sheet, T, useRun } from "@/components/kit";
import { addManualSession, closeSessionManually, verifyEventChain, voidSession } from "@/lib/repo";
import { useDB } from "@/lib/store";
import { clock, dateTime, dayKeyOf, dayLabel, fa, parseClock } from "@/lib/time";
import type { AttendanceSession } from "@/lib/types";

const ATTEMPT = { unknown: "چهره ناشناس", liveness: "تأیید زنده‌بودن ناموفق", multi: "چند چهره هم‌زمان", duplicate: "ثبت تکراری", clock: "ساعت گوشی عقب رفته", inactive: "کارمند غیرفعال", timeout: "بدون پاسخ به چالش" } as const;

export default function Review() {
  const db = useDB();
  const run = useRun();
  const [selected, setSelected] = useState<AttendanceSession | null>(null);
  const [out, setOut] = useState("");
  const [reason, setReason] = useState("");
  const [adding, setAdding] = useState(false);
  const staff = db.employees.filter((e) => e.active);
  const [employeeId, setEmployeeId] = useState("");
  const [day, setDay] = useState(dayKeyOf(Date.now()));
  const [inAt, setInAt] = useState("");
  const names = new Map(db.employees.map((e) => [e.id, e.fullName]));
  const list = db.sessions.filter((s) => s.status === "review").sort((a, b) => b.inAt - a.inAt);
  const flagged = db.events.filter((e) => e.flags.includes("off_day") || e.flags.includes("outside_hours")).slice(-10).reverse();
  const attempts = db.attempts.slice(-15).reverse();
  const chain = verifyEventChain(db);

  return (
    <Screen footer={<Btn kind="tinted" label="ثبت دستی تردد توسط مدیر" disabled={staff.length === 0} onPress={() => { setEmployeeId(staff[0]?.id ?? ""); setInAt(""); setOut(""); setReason(""); setAdding(true); }} />}>
      {list.length ? (
        <Section title="خروج ثبت‌نشده" footer="برنامه برای این موارد ساعتی فرض نکرده است. ساعت خروج را خودتان تعیین کنید یا حضور را بدون احتساب ساعت ببندید.">
          {list.map((s) => (
            <Row key={s.id} icon="exclamationmark.triangle" title={`${names.get(s.employeeId) ?? ""} · ${dayLabel(s.day)}`} subtitle={`ورود ${clock(s.inAt)} · خروج ثبت نشده`} onPress={() => { setOut(""); setReason(""); setSelected(s); }} />
          ))}
        </Section>
      ) : (
        <Empty icon="checkmark.circle" title="تردد ناقصی وجود ندارد" description="اگر کارمندی خروج خود را ثبت نکند، روز بعد اینجا نمایش داده می‌شود." />
      )}

      {flagged.length ? (
        <Section title="تردد در زمان تعطیلی یا خارج از ساعت کاری">
          {flagged.map((e) => (
            <Row key={e.id} title={`${e.type === "in" ? "ورود" : "خروج"} ${names.get(e.employeeId) ?? ""}`} subtitle={e.flags.includes("off_day") ? "روز تعطیل" : "خارج از ساعت کاری"} value={dateTime(e.at)} />
          ))}
        </Section>
      ) : null}

      {attempts.length ? (
        <Section title="تلاش‌های ناموفق اخیر">
          {attempts.map((a) => (
            <Row key={a.id} title={ATTEMPT[a.result]} subtitle={a.employeeId ? names.get(a.employeeId) : undefined} value={dateTime(a.at)} />
          ))}
        </Section>
      ) : null}

      <Section title="سلامت سوابق تردد">
        <Row icon={chain.ok ? "checkmark.circle" : "exclamationmark.triangle"} tone={chain.ok ? "accent" : "danger"} title={chain.ok ? "زنجیره سوابق سالم است" : "در سوابق تردد دستکاری دیده شد"} subtitle={chain.ok ? `${fa(db.events.length)} رویداد بررسی شد` : `ناهمخوانی از رویداد شماره ${fa((chain.brokenAt ?? 0) + 1)}`} />
      </Section>

      <Sheet visible={selected != null} onClose={() => setSelected(null)} title={selected ? `${names.get(selected.employeeId) ?? ""} · ${dayLabel(selected.day)}` : ""}>
        <T className="text-muted-foreground">{selected ? `ورود ساعت ${clock(selected.inAt)} ثبت شده و خروج ثبت نشده است.` : ""}</T>
        <Field label="ساعت خروج" value={out} onChangeText={setOut} keyboardType="numbers-and-punctuation" placeholder="مثلاً ۱۷:۳۰" />
        <Field label="دلیل (الزامی)" value={reason} onChangeText={setReason} />
        <Btn label="ثبت خروج با این ساعت" onPress={async () => { const s = selected; const m = parseClock(out); if (!s) return; if (await run(() => closeSessionManually(s.id, m ?? -1, reason), "خروج ثبت شد")) setSelected(null); }} />
        <Btn kind="danger" label="بستن بدون احتساب ساعت" onPress={async () => { const s = selected; if (!s) return; if (await run(() => voidSession(s.id, reason), "حضور بدون احتساب ساعت بسته شد")) setSelected(null); }} />
      </Sheet>
      <Sheet visible={adding} onClose={() => setAdding(false)} title="ثبت دستی تردد">
        <T size={13} className="text-muted-foreground">فقط برای مواردی که کارمند حاضر بوده اما ثبت با چهره انجام نشده است. با نام مدیر و دلیل در تاریخچه می‌ماند.</T>
        <Choice options={staff.map((e) => ({ label: e.fullName, value: e.id }))} value={employeeId} onChange={setEmployeeId} />
        <DayField label="روز" day={day} onChange={setDay} max={dayKeyOf(Date.now())} />
        <Field label="ساعت ورود" value={inAt} onChangeText={setInAt} keyboardType="numbers-and-punctuation" placeholder="مثلاً ۸:۰۰" />
        <Field label="ساعت خروج" value={out} onChangeText={setOut} keyboardType="numbers-and-punctuation" placeholder="مثلاً ۱۶:۰۰" />
        <Field label="دلیل (الزامی)" value={reason} onChangeText={setReason} />
        <Btn label="ثبت" onPress={async () => { const a = parseClock(inAt); const b = parseClock(out); if (await run(() => addManualSession(employeeId, day, a ?? 0, b ?? -1, reason), "تردد ثبت شد")) setAdding(false); }} />
      </Sheet>
    </Screen>
  );
}
