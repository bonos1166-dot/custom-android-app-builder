import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { ExportButtons } from "@/components/ExportButtons";
import { Avatar, Badge, Empty, Figure, MonthSwitcher, Row, Screen, Section, T } from "@/components/kit";
import { monthSummary } from "@/lib/engine/month";
import { employeesFor, monthlyCsvRows, monthlySheets, overviewPdf } from "@/lib/export/reports";
import { useDB } from "@/lib/store";
import { fa, hm, money, monthKeyOf } from "@/lib/time";

export default function Monthly() {
  const router = useRouter();
  const db = useDB();
  const now = Date.now();
  const [month, setMonth] = useState(monthKeyOf(now));
  const list = employeesFor(db, month).map((e) => monthSummary(db, e, month, now));
  const max = Math.max(1, ...list.map((s) => Math.max(s.result.actualMin, s.result.obligationMin)));
  const total = (f: (s: (typeof list)[number]) => number) => list.reduce((a, s) => a + f(s), 0);
  const amount = list.some((s) => s.result.amount) ? total((s) => s.result.amount?.total ?? 0) : null;
  return (
    <Screen>
      <MonthSwitcher month={month} onChange={setMonth} />
      {list.length === 0 ? (
        <Empty icon="chart.bar" title="برای این ماه اطلاعاتی نیست" />
      ) : (
        <>
          <View className="flex-row flex-wrap gap-inset">
            <Figure label="مجموع حضور واقعی" value={hm(total((s) => s.result.actualMin))} />
            <Figure label="غیبت غیرموجه" value={hm(total((s) => s.result.unjustifiedMin))} tone={total((s) => s.result.unjustifiedMin) ? "bad" : undefined} />
            <Figure label="اضافه‌کار تأییدشده" value={hm(total((s) => s.result.overtimeApprovedMin))} />
            <Figure label="قابل پرداخت" value={hm(total((s) => s.result.payableMin))} tone="accent" />
            {amount != null ? <Figure label="مجموع مبلغ" value={money(amount)} className="min-w-[200px]" /> : null}
          </View>

          <View className="gap-item">
            <T size={13} w="medium" className="px-inline text-muted-foreground">مقایسه حضور با موظفی</T>
            {list.map((s) => (
              <View key={s.employee.id} className="gap-inline">
                <View className="flex-row justify-between">
                  <T w="medium">{s.employee.fullName}</T>
                  <T className="text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>{`${hm(s.result.actualMin)} از ${s.result.obligationSet ? hm(s.result.obligationMin) : "—"}`}</T>
                </View>
                <View className="h-[10px] overflow-hidden rounded-full bg-secondary" style={{ direction: "ltr" }}>
                  <View className="absolute h-[10px] rounded-full bg-primary/25" style={{ width: `${(s.result.obligationMin / max) * 100}%` }} />
                  <View className="absolute h-[10px] rounded-full bg-accent" style={{ width: `${(s.result.actualMin / max) * 100}%` }} />
                </View>
              </View>
            ))}
          </View>

          <Section title="کارکنان" footer="برای جزئیات هر عدد و تأیید تسویه، کارمند را انتخاب کنید.">
            {list.map((s) => {
              const done = db.settlements.some((x) => x.employeeId === s.employee.id && x.month === month);
              return (
                <Row
                  key={s.employee.id}
                  left={<Avatar employee={s.employee} size={40} />}
                  title={s.employee.fullName}
                  subtitle={`${fa(s.counts.present)} روز حضور · غیبت غیرموجه ${fa(s.counts.unjustifiedDays)} روز · کسری ${hm(s.result.shortfallMin)} · قابل پرداخت ${hm(s.result.payableMin)}`}
                  right={<Badge label={done ? "تسویه‌شده" : "باز"} tone={done ? "ok" : "muted"} />}
                  onPress={() => router.push({ pathname: "/admin/settlement", params: { employeeId: s.employee.id, month } })}
                />
              );
            })}
          </Section>
          <ExportButtons name={`ariana-monthly-${month}`} pdf={() => overviewPdf(db, month, now)} sheets={() => monthlySheets(db, month, now)} csv={() => monthlyCsvRows(db, month, now)} />
        </>
      )}
    </Screen>
  );
}
