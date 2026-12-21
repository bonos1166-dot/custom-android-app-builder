import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { ExportButtons } from "@/components/ExportButtons";
import { Badge, Btn, Empty, Field, Figure, Row, Screen, Section, Sheet, T, useRun } from "@/components/kit";
import { monthSummary } from "@/lib/engine/month";
import { monthlyCsvRows, monthlySheets, settlementLines, settlementPdf } from "@/lib/export/reports";
import { finalizeSettlement, reopenSettlement } from "@/lib/repo";
import { useDB } from "@/lib/store";
import { dayKeyOf, dayLabel, fa, hm, money, monthKeyOf, monthLabel } from "@/lib/time";

const JUSTIFIED = { unpaid: "بدون پرداخت؛ از موظفی کم نمی‌شود", reduceObligation: "از موظفی ماه کسر می‌شود", paid: "به‌عنوان ساعت قابل پرداخت منظور می‌شود" } as const;
const UNUSED = { addPayable: "علاوه بر کارکرد، به ساعات قابل پرداخت اضافه می‌شود", creditObligation: "کسری کار را جبران می‌کند", none: "در تسویه محاسبه نمی‌شود" } as const;

export default function Settlement() {
  const { employeeId, month } = useLocalSearchParams<{ employeeId: string; month: string }>();
  const router = useRouter();
  const run = useRun();
  const db = useDB();
  const now = Date.now();
  const [sheet, setSheet] = useState<"finalize" | "reopen" | null>(null);
  const [note, setNote] = useState("");
  const e = db.employees.find((x) => x.id === employeeId);
  if (!e || !month) return <Screen><Empty icon="doc.text" title="این تسویه پیدا نشد" /></Screen>;
  const s = monthSummary(db, e, month, now);
  const r = s.result;
  const p = s.policy;
  const done = db.settlements.find((x) => x.employeeId === e.id && x.month === month);
  const ended = month < monthKeyOf(now);
  const blockers = [
    !ended ? "ماه هنوز تمام نشده است." : null,
    !s.obligation ? "ساعت موظفی این ماه تعیین نشده است." : null,
    s.counts.incomplete ? `${fa(s.counts.incomplete)} تردد ناقص بررسی نشده است.` : null,
    r.overtimePending ? "اضافه‌کار هنوز تأیید یا رد نشده است." : null,
  ].filter(Boolean) as string[];

  return (
    <Screen>
      <View className="gap-stack">
        <T size={22} w="bold">{e.fullName}</T>
        <View className="flex-row items-center gap-stack">
          <T className="text-muted-foreground">{monthLabel(month)}</T>
          <Badge label={done ? `تأییدشده در ${dayLabel(dayKeyOf(done.finalizedAt), false)}` : "تأییدنشده"} tone={done ? "ok" : "muted"} />
        </View>
      </View>

      <View className="flex-row flex-wrap gap-inset">
        <Figure label="ساعات قابل پرداخت" value={hm(r.payableMin)} tone="accent" />
        <Figure label="کارکرد تعدیل‌شده" value={hm(r.adjustedMin)} />
        <Figure label="کسری کار" value={hm(r.shortfallMin)} tone={r.shortfallMin ? "warn" : undefined} />
        {r.amount ? <Figure label="مبلغ نهایی" value={money(r.amount.total)} className="min-w-[200px]" /> : null}
      </View>

      <Section title="نحوه محاسبه کارکرد تعدیل‌شده" footer="ساعت غیبت از ابتدا در حضور واقعی نیست و دوباره کسر نمی‌شود؛ فقط جریمه اضافیِ برابر با آن کم می‌شود. بنابراین اثر منفی هر ساعت غیبت غیرموجه دو ساعت است.">
        {r.steps.map((st) => (
          <Row key={st.label} title={st.label} value={`${st.sign === "=" ? "" : st.sign} ${hm(st.minutes)}`} />
        ))}
      </Section>

      <Section title="همه شاخص‌ها">
        {settlementLines(s).map((l) => (
          <Row key={l.label} title={l.label} subtitle={l.note} value={l.value} />
        ))}
      </Section>

      <Section title="قوانین این ماه" footer="این قوانین هنگام اولین استفاده از ماه ثبت شده‌اند و با تغییر تنظیمات ماه‌های بعد عوض نمی‌شوند.">
        <Row title="مرخصی استفاده‌شده" subtitle={p.usedLeavePaid ? "ساعت آن روز قابل پرداخت است" : "بدون پرداخت"} />
        <Row title="غیبت موجه" subtitle={JUSTIFIED[p.justifiedMode]} />
        <Row title="مرخصی استفاده‌نشده" subtitle={UNUSED[p.unusedLeaveMode]} />
        <Row title="گرد کردن دقیقه‌ها" subtitle={p.roundStep <= 1 ? "بدون گرد کردن" : `هر ${fa(p.roundStep)} دقیقه`} />
        {!done ? <Row icon="slider.horizontal.3" title="تغییر قوانین این ماه" onPress={() => router.push({ pathname: "/admin/rules", params: { month } })} /> : null}
      </Section>

      <ExportButtons name={`ariana-settlement-${e.code}-${month}`} pdf={() => settlementPdf(db, s, now, done?.finalizedAt)} sheets={() => monthlySheets(db, month, now, e)} csv={() => monthlyCsvRows(db, month, now, e)} />

      {done ? (
        <Btn kind="danger" label="بازگشایی تسویه" onPress={() => { setNote(""); setSheet("reopen"); }} />
      ) : (
        <View className="gap-stack">
          {blockers.map((b) => (
            <T key={b} size={13} className="text-warn">{b}</T>
          ))}
          <Btn kind="accent" label="تأیید تسویه این ماه" disabled={blockers.length > 0} onPress={() => { setNote(""); setSheet("finalize"); }} />
        </View>
      )}

      <Sheet visible={sheet != null} onClose={() => setSheet(null)} title={sheet === "finalize" ? "تأیید تسویه" : "بازگشایی تسویه"}>
        <T className="text-muted-foreground">{sheet === "finalize" ? `با تأیید، سوابق ${monthLabel(month)} این کارمند قفل می‌شود و دیگر قابل تغییر نیست مگر با بازگشایی. ساعات قابل پرداخت: ${hm(r.payableMin)}${r.amount ? ` · ${money(r.amount.total)}` : ""}` : "با بازگشایی، سوابق این ماه دوباره قابل تغییر می‌شود. این کار با دلیل در تاریخچه ثبت می‌شود."}</T>
        <Field label={sheet === "finalize" ? "یادداشت (اختیاری)" : "دلیل (الزامی)"} value={note} onChangeText={setNote} />
        <Btn kind={sheet === "finalize" ? "accent" : "danger"} label={sheet === "finalize" ? "تأیید نهایی" : "بازگشایی"} onPress={async () => { const k = sheet; if (await run(() => (k === "finalize" ? finalizeSettlement(e.id, month, note) : reopenSettlement(done!.id, note)), k === "finalize" ? "تسویه تأیید شد" : "تسویه بازگشایی شد")) setSheet(null); }} />
      </Sheet>
    </Screen>
  );
}
