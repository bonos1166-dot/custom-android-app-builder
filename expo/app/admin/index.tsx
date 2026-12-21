import { useRouter } from "expo-router";
import { View } from "react-native";

import { Figure, Row, Screen, Section, T } from "@/components/kit";
import { useNow } from "@/components/native";
import { dayInfo, monthSummary, obligationFor, policyFor } from "@/lib/engine/month";
import { useDB } from "@/lib/store";
import { dayKeyOf, dayLabel, fa, monthLabel, monthOf } from "@/lib/time";

export default function AdminHome() {
  const router = useRouter();
  const db = useDB();
  const now = useNow("minute").getTime();
  const today = dayKeyOf(now);
  const month = monthOf(today);
  const policy = policyFor(db, month);
  const staff = db.employees.filter((e) => e.active);
  const infos = staff.map((e) => dayInfo(db, e, today, now, policy));
  const present = infos.filter((i) => i.sessions.some((s) => s.status === "open")).length;
  const left = infos.filter((i) => i.sessions.length > 0 && !i.sessions.some((s) => s.status === "open")).length;

  const review = db.sessions.filter((s) => s.status === "review").length;
  const pendingLeaves = db.leaves.filter((l) => l.status === "pending").length;
  const faces = new Set(db.faces.map((f) => f.employeeId));
  const noFace = staff.filter((e) => !faces.has(e.id)).length;
  const noObligation = staff.filter((e) => !obligationFor(db, e.id, month)).length;
  const unjustified = db.absences.filter((a) => !a.void && a.status === "unjustified" && monthOf(a.day) === month && !a.reason).length;
  const overtimePending = staff.filter((e) => monthSummary(db, e, month, now).result.overtimePending).length;
  const todo: { title: string; subtitle: string; href: string }[] = [];
  if (staff.length === 0) todo.push({ title: "افزودن اولین کارمند", subtitle: "برای شروع، کارکنان را ثبت کنید", href: "/admin/employees/edit" });
  if (noFace) todo.push({ title: `${fa(noFace)} کارمند بدون الگوی چهره`, subtitle: "تا ثبت چهره، امکان ثبت تردد ندارند", href: "/admin/employees" });
  if (noObligation) todo.push({ title: `موظفی ${monthLabel(month)} برای ${fa(noObligation)} کارمند تعیین نشده`, subtitle: "بدون موظفی، کسری و اضافه‌کار محاسبه نمی‌شود", href: "/admin/obligations" });
  if (review) todo.push({ title: `${fa(review)} تردد ناقص`, subtitle: "خروج ثبت نشده است؛ ساعتی فرض نشده", href: "/admin/review" });
  if (pendingLeaves) todo.push({ title: `${fa(pendingLeaves)} درخواست مرخصی در انتظار`, subtitle: "تأیید یا رد کنید", href: "/admin/leaves" });
  if (unjustified) todo.push({ title: `${fa(unjustified)} غیبت بررسی‌نشده در این ماه`, subtitle: "بدون مجوز قبلی، غیرموجه ثبت شده‌اند", href: "/admin/absences" });
  if (overtimePending) todo.push({ title: `اضافه‌کار ${fa(overtimePending)} کارمند در انتظار تأیید`, subtitle: "تا تأیید مدیر قابل پرداخت نیست", href: "/admin/overtime" });

  const go = (href: string) => () => router.push(href as never);
  return (
    <Screen>
      <View className="gap-item">
        <T size={13} className="text-muted-foreground">{dayLabel(today)}</T>
        <View className="flex-row flex-wrap gap-inset">
          <Figure label="کارکنان فعال" value={fa(staff.length)} />
          <Figure label="حاضر" value={fa(present)} tone="accent" />
          <Figure label="خارج‌شده" value={fa(left)} />
        </View>
      </View>

      {todo.length ? (
        <Section title="نیازمند رسیدگی">
          {todo.map((t) => (
            <Row key={t.title} icon="exclamationmark.triangle" title={t.title} subtitle={t.subtitle} onPress={go(t.href)} />
          ))}
        </Section>
      ) : null}

      <Section title="کارکنان و حضور">
        <Row icon="person.2" title="کارکنان و چهره‌ها" value={fa(db.employees.length)} onPress={go("/admin/employees")} />
        <Row icon="clock" title="موظفی ماهانه" onPress={go("/admin/obligations")} />
        <Row icon="calendar" title="مرخصی" onPress={go("/admin/leaves")} />
        <Row icon="xmark.circle" title="غیبت" onPress={go("/admin/absences")} />
        <Row icon="timer" title="اضافه‌کار" onPress={go("/admin/overtime")} />
        <Row icon="checklist" title="ترددهای نیازمند بررسی" value={review ? fa(review) : undefined} onPress={go("/admin/review")} />
      </Section>

      <Section title="گزارش و تسویه">
        <Row icon="doc.text" title="گزارش روزانه" onPress={go("/admin/daily")} />
        <Row icon="chart.bar" title="گزارش ماهانه و تسویه" onPress={go("/admin/monthly")} />
      </Section>

      <Section title="سامانه">
        <Row icon="calendar" title="تقویم کاری و تعطیلات" onPress={go("/admin/calendar")} />
        <Row icon="gearshape" title="تنظیمات" onPress={go("/admin/settings")} />
        <Row icon="archivebox" title="پشتیبان‌گیری و بازیابی" onPress={go("/admin/backup")} />
        <Row icon="arrow.counterclockwise" title="تاریخچه تغییرات" onPress={go("/admin/audit")} />
      </Section>
    </Screen>
  );
}
