import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { Avatar, Badge, Btn, Empty, Field, Figure, MonthSwitcher, Row, Screen, Section, Sheet, T, useRun } from "@/components/kit";
import { monthSummary } from "@/lib/engine/month";
import { STATUS_TEXT } from "@/lib/export/reports";
import { openScanner } from "@/lib/face/service";
import { deleteFace, setEmployeeActive } from "@/lib/repo";
import { useDB } from "@/lib/store";
import { clock, dateTime, dayKeyOf, dayLabel, fa, hm, money, monthKeyOf, monthLabel, monthOf } from "@/lib/time";

export default function EmployeeProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const run = useRun();
  const db = useDB();
  const [month, setMonth] = useState(monthKeyOf(Date.now()));
  const [confirm, setConfirm] = useState<"face" | "deactivate" | null>(null);
  const [reason, setReason] = useState("");
  const e = db.employees.find((x) => x.id === id);
  if (!e) return <Screen><Empty icon="person" title="این کارمند پیدا نشد" /></Screen>;
  const face = db.faces.find((f) => f.employeeId === e.id);
  const s = monthSummary(db, e, month, Date.now());
  const r = s.result;
  const leaves = db.leaves.filter((l) => l.employeeId === e.id && monthOf(l.day) === month);
  const absences = db.absences.filter((a) => a.employeeId === e.id && monthOf(a.day) === month && !a.void);
  const settlements = db.settlements.filter((x) => x.employeeId === e.id).sort((a, b) => (a.month < b.month ? 1 : -1));
  const days = s.days.filter((d) => d.sessions.length > 0).reverse();
  const leaveNames = { pending: "در انتظار", approved: "تأییدشده", rejected: "ردشده" } as const;

  return (
    <Screen>
      <View className="items-center gap-stack">
        <Avatar employee={e} size={96} />
        <T size={22} w="bold" className="text-center">{e.fullName}</T>
        <T className="text-muted-foreground">{`شناسه ${fa(e.code)} · شروع همکاری ${dayLabel(e.startDay, false)}`}</T>
        <Badge label={e.active ? "فعال" : "غیرفعال"} tone={e.active ? "ok" : "muted"} />
      </View>

      <Section title="چهره" footer="تصویر خام چهره نگهداری نمی‌شود؛ فقط الگوی عددی رمزنگاری‌شده روی همین گوشی ذخیره می‌شود.">
        <Row icon="camera" title={face ? "ثبت دوباره چهره" : "ثبت چهره"} subtitle={face ? `${fa(face.samples)} نمونه · ${dateTime(face.createdAt)}` : "هنوز الگویی ثبت نشده است"} onPress={e.active ? () => openScanner({ mode: "enroll", employeeId: e.id }) : undefined} />
        {face ? <Row icon="trash" tone="danger" title="حذف اطلاعات بیومتریک" subtitle="الگوی چهره و تصویر پروفایل پاک می‌شود؛ سوابق حضور می‌ماند" onPress={() => { setReason(""); setConfirm("face"); }} /> : null}
      </Section>

      <Section title="پرونده">
        <Row icon="pencil" title="ویرایش مشخصات" onPress={() => router.push({ pathname: "/admin/employees/edit", params: { id: e.id } })} />
        {e.active ? (
          <Row icon="power" tone="danger" title="غیرفعال کردن" subtitle="سوابق ماه‌های قبل حذف نمی‌شود" onPress={() => { setReason(""); setConfirm("deactivate"); }} />
        ) : (
          <Row icon="power" tone="accent" title="فعال کردن دوباره" onPress={() => run(() => setEmployeeActive(e.id, true), "کارمند فعال شد")} />
        )}
      </Section>

      <View className="gap-inset">
        <MonthSwitcher month={month} onChange={setMonth} />
        <View className="flex-row flex-wrap gap-inset">
          <Figure label="موظفی" value={r.obligationSet ? hm(r.obligationMin) : "—"} />
          <Figure label="حضور واقعی" value={hm(r.actualMin)} />
          <Figure label="روز حضور" value={fa(s.counts.present)} />
          <Figure label="کسری کار" value={hm(r.shortfallMin)} tone={r.shortfallMin ? "warn" : undefined} />
          <Figure label="اضافه‌کار اولیه" value={hm(r.overtimeInitialMin)} />
          <Figure label="قابل پرداخت" value={hm(r.payableMin)} tone="accent" />
        </View>
        <Btn kind="tinted" label={`جزئیات و تسویه ${monthLabel(month)}`} onPress={() => router.push({ pathname: "/admin/settlement", params: { employeeId: e.id, month } })} />
      </View>

      <Section title="موظفی این ماه">
        <Row title={s.obligation ? `${hm(s.obligation.minutes)} ساعت` : "تعیین نشده"} subtitle={s.obligation ? `روز استاندارد ${hm(s.obligation.dailyMinutes)} ساعت${s.obligation.hourlyRate != null ? ` · نرخ ساعتی ${money(s.obligation.hourlyRate)}` : ""}` : "برای هر ماه جداگانه تعیین می‌شود"} onPress={() => router.push({ pathname: "/admin/obligations", params: { month } })} />
      </Section>

      <Section title="مرخصی‌های این ماه" footer={`سهمیه: ${fa(s.policy.leaveDaysPerMonth)} روز · استفاده‌شده ${fa(r.leaveUsedDays)} · استفاده‌نشده ${fa(r.leaveUnusedDays)}`}>
        {leaves.length ? leaves.map((l) => <Row key={l.id} title={dayLabel(l.day)} subtitle={l.note} right={<Badge label={leaveNames[l.status]} tone={l.status === "approved" ? "ok" : l.status === "pending" ? "warn" : "muted"} />} />) : <Row title="مرخصی ثبت نشده است" />}
        <Row icon="plus" title="مدیریت مرخصی" onPress={() => router.push("/admin/leaves")} />
      </Section>

      <Section title="غیبت‌های این ماه">
        {absences.length ? absences.map((a) => <Row key={a.id} title={dayLabel(a.day)} subtitle={`${a.kind === "full" ? "روز کامل" : "ساعتی"} · ${hm(a.minutes)} ساعت${a.reason ? ` · ${a.reason}` : ""}`} right={<Badge label={a.status === "justified" ? "موجه" : "غیرموجه"} tone={a.status === "justified" ? "info" : "bad"} />} />) : <Row title="غیبتی ثبت نشده است" />}
        <Row icon="plus" title="مدیریت غیبت" onPress={() => router.push("/admin/absences")} />
      </Section>

      <Section title="سوابق حضور این ماه">
        {days.length ? days.map((d) => <Row key={d.day} title={dayLabel(d.day)} subtitle={`ورود ${clock(d.firstIn!)}${d.lastOut ? ` · خروج ${clock(d.lastOut)}` : " · بدون خروج"}${d.lateMin ? ` · تأخیر ${hm(d.lateMin)}` : ""}${d.earlyMin ? ` · خروج زودهنگام ${hm(d.earlyMin)}` : ""}${d.manual ? " · ثبت مدیر" : ""}`} value={d.workedMin ? hm(d.workedMin) : STATUS_TEXT[d.status]} />) : <Row title="در این ماه حضوری ثبت نشده است" />}
      </Section>

      <Section title="تسویه‌های تأییدشده">
        {settlements.length ? settlements.map((x) => <Row key={x.id} title={monthLabel(x.month)} subtitle={`تأیید در ${dayLabel(dayKeyOf(x.finalizedAt), false)}`} onPress={() => router.push({ pathname: "/admin/settlement", params: { employeeId: e.id, month: x.month } })} />) : <Row title="هنوز تسویه‌ای تأیید نشده است" />}
      </Section>

      <Sheet visible={confirm != null} onClose={() => setConfirm(null)} title={confirm === "face" ? "حذف اطلاعات بیومتریک" : "غیرفعال کردن کارمند"}>
        <T className="text-muted-foreground">{confirm === "face" ? "الگوی چهره این کارمند برای همیشه از این گوشی پاک می‌شود و دیگر نمی‌تواند تردد ثبت کند. این کار برگشت‌پذیر نیست." : "این کارمند دیگر نمی‌تواند تردد ثبت کند. همه سوابق او باقی می‌ماند."}</T>
        <Field label="دلیل (اختیاری)" value={reason} onChangeText={setReason} />
        <Btn kind="danger" label={confirm === "face" ? "حذف الگوی چهره" : "غیرفعال کردن"} onPress={async () => { const c = confirm; setConfirm(null); await run(() => (c === "face" ? deleteFace(e.id, reason) : setEmployeeActive(e.id, false, reason)), c === "face" ? "اطلاعات بیومتریک حذف شد" : "کارمند غیرفعال شد"); }} />
        <Btn kind="ghost" label="انصراف" onPress={() => setConfirm(null)} />
      </Sheet>
    </Screen>
  );
}
