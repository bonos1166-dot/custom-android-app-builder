import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { Btn, Choice, Field, Screen, Section, T, useRun } from "@/components/kit";
import { Toggle } from "@/components/native";
import { policyFor } from "@/lib/engine/month";
import { updatePolicy, updateRules, updateSettings } from "@/lib/repo";
import { getDB } from "@/lib/store";
import { WEEKDAY_NAMES, clockOfMinutes, hoursInput, monthLabel, parseClock, parseHours, parseNumber, toLatinDigits } from "@/lib/time";
import type { JustifiedMode, MonthPolicy, RoundMode, UnusedLeaveMode } from "@/lib/types";
import { policyFromSettings } from "@/lib/types";
import { cn } from "@/lib/utils";

const LABELS: Partial<Record<keyof MonthPolicy, string>> = { workStart: "شروع کار", workEnd: "پایان کار", graceMinutes: "مهلت تأخیر", weekDays: "روزهای کاری", leaveDaysPerMonth: "سهمیه مرخصی", usedLeavePaid: "پرداخت مرخصی استفاده‌شده", justifiedMode: "اثر غیبت موجه", unusedLeaveMode: "مرخصی استفاده‌نشده", penaltyOnLateEarly: "جریمه تأخیر و خروج زودهنگام", roundStep: "گرد کردن", roundMode: "جهت گرد کردن", overtimeRequiresApproval: "تأیید اضافه‌کار", overtimeMultiplier: "ضریب اضافه‌کار", financeEnabled: "محاسبات مالی" };

function Block({ children }: { children: React.ReactNode }) {
  return <View className="gap-item px-inset py-item">{children}</View>;
}

export default function Rules() {
  const { month } = useLocalSearchParams<{ month?: string }>();
  const router = useRouter();
  const run = useRun();
  const db = getDB();
  const initial = month ? policyFor(db, month) : policyFromSettings(db.settings, "");
  const [p, setP] = useState<MonthPolicy>(initial);
  const [start, setStart] = useState(toLatinDigits(clockOfMinutes(initial.workStart)));
  const [end, setEnd] = useState(toLatinDigits(clockOfMinutes(initial.workEnd)));
  const [grace, setGrace] = useState(String(initial.graceMinutes));
  const [leave, setLeave] = useState(String(initial.leaveDaysPerMonth));
  const [mult, setMult] = useState(String(initial.overtimeMultiplier));
  const [daily, setDaily] = useState(hoursInput(db.settings.dailyMinutes));
  const [error, setError] = useState("");
  const set = <K extends keyof MonthPolicy>(k: K, v: MonthPolicy[K]) => setP((x) => ({ ...x, [k]: v }));

  const save = async () => {
    const workStart = parseClock(start);
    const workEnd = parseClock(end);
    const graceMinutes = parseNumber(grace);
    const leaveDaysPerMonth = parseNumber(leave);
    const overtimeMultiplier = parseNumber(mult);
    const dailyMinutes = parseHours(daily);
    if (workStart == null || workEnd == null || workEnd <= workStart) return setError("ساعت شروع و پایان کار را درست وارد کنید (مثلاً ۸:۰۰ و ۲۰:۰۰).");
    if (graceMinutes == null || graceMinutes < 0 || graceMinutes > 120) return setError("مهلت تأخیر باید بین ۰ تا ۱۲۰ دقیقه باشد.");
    if (leaveDaysPerMonth == null || !Number.isInteger(leaveDaysPerMonth) || leaveDaysPerMonth < 0 || leaveDaysPerMonth > 10) return setError("سهمیه مرخصی ماهانه را به روز وارد کنید.");
    if (overtimeMultiplier == null || overtimeMultiplier <= 0 || overtimeMultiplier > 5) return setError("ضریب اضافه‌کار را درست وارد کنید (مثلاً ۱٫۴).");
    if (!month && (dailyMinutes == null || dailyMinutes <= 0 || dailyMinutes > 1440)) return setError("ساعت استاندارد روزانه را درست وارد کنید.");
    if (!p.weekDays.some(Boolean)) return setError("دست‌کم یک روز کاری انتخاب کنید.");
    setError("");
    const next: MonthPolicy = { ...p, workStart, workEnd, graceMinutes, leaveDaysPerMonth, overtimeMultiplier };
    const changed = (Object.keys(LABELS) as (keyof MonthPolicy)[]).filter((k) => JSON.stringify(next[k]) !== JSON.stringify(initial[k])).map((k) => LABELS[k]).join("، ");
    const { month: _m, ...patch } = next;
    const ok = await run(async () => {
      if (month) await updatePolicy(month, patch, "قوانین محاسبه تغییر کرد", undefined, changed || "بدون تغییر");
      else {
        await updateRules(patch, changed || "بدون تغییر");
        if (dailyMinutes !== db.settings.dailyMinutes) {
          await updateSettings({ dailyMinutes: dailyMinutes! }, "ساعت استاندارد روزانه پیش‌فرض تغییر کرد", hoursInput(db.settings.dailyMinutes), hoursInput(dailyMinutes!));
        }
      }
    }, "قوانین ذخیره شد");
    if (ok) router.back();
  };

  return (
    <Screen footer={<Btn label="ذخیره قوانین" onPress={save} />}>
      <T className="text-muted-foreground">{month ? `این تغییرات فقط برای ${monthLabel(month)} اعمال می‌شود.` : "این قوانین برای ماه جاری و ماه‌های بعد اعمال می‌شود. ماه‌های گذشته و ماه‌های تسویه‌شده تغییر نمی‌کنند."}</T>
      {error ? <T className="text-destructive">{error}</T> : null}

      <Section title="ساعات کاری مجموعه">
        <Block>
          <View className="flex-row gap-item">
            <View className="flex-1"><Field label="شروع کار" value={start} onChangeText={setStart} keyboardType="numbers-and-punctuation" /></View>
            <View className="flex-1"><Field label="پایان کار" value={end} onChangeText={setEnd} keyboardType="numbers-and-punctuation" /></View>
          </View>
          <Field label="مهلت تأخیر (دقیقه)" value={grace} onChangeText={setGrace} keyboardType="number-pad" hint="ورود تا این مدت پس از شروع کار، تأخیر حساب نمی‌شود." />
          <T size={13} w="medium" className="text-muted-foreground">روزهای کاری هفته</T>
          <View className="flex-row flex-wrap gap-stack">
            {WEEKDAY_NAMES.map((name, i) => (
              <Pressable key={name} accessibilityRole="checkbox" accessibilityState={{ checked: p.weekDays[i] }} onPress={() => set("weekDays", p.weekDays.map((v, j) => (j === i ? !v : v)))} className={cn("min-h-[44px] items-center justify-center rounded-control px-item", p.weekDays[i] ? "bg-primary" : "bg-secondary")}>
                <T size={13} w="medium" className={p.weekDays[i] ? "text-primary-foreground" : "text-foreground"}>{name}</T>
              </Pressable>
            ))}
          </View>
        </Block>
      </Section>

      <Section title="مرخصی استحقاقی">
        <Block>
          <Field label="سهمیه مرخصی هر کارمند در ماه (روز)" value={leave} onChangeText={setLeave} keyboardType="number-pad" />
          {!month ? <Field label="ساعت استاندارد یک روز (پیش‌فرض)" value={daily} onChangeText={setDaily} keyboardType="numbers-and-punctuation" hint="برای هر کارمند و هر ماه در «موظفی ماهانه» قابل تغییر است." /> : null}
          <Toggle label="مرخصی استفاده‌شده قابل پرداخت است" detail="ساعت آن روز به کارکرد تعدیل‌شده اضافه می‌شود" value={p.usedLeavePaid} onChange={(v) => set("usedLeavePaid", v)} />
          <T size={13} w="medium" className="text-muted-foreground">مرخصی استفاده‌نشده در تسویه</T>
          <Choice<UnusedLeaveMode> value={p.unusedLeaveMode} onChange={(v) => set("unusedLeaveMode", v)} options={[{ label: "افزوده به قابل پرداخت", value: "addPayable" }, { label: "جبران کسری کار", value: "creditObligation" }, { label: "محاسبه نشود", value: "none" }]} />
        </Block>
      </Section>

      <Section title="غیبت" footer="جریمه دوبرابری غیبت غیرموجه ثابت است: هر ساعت غیبت، یک ساعت جریمه اضافی. غیبت موجه جریمه ندارد.">
        <Block>
          <T size={13} w="medium" className="text-muted-foreground">اثر غیبت موجه</T>
          <Choice<JustifiedMode> value={p.justifiedMode} onChange={(v) => set("justifiedMode", v)} options={[{ label: "بدون پرداخت", value: "unpaid" }, { label: "کسر از موظفی", value: "reduceObligation" }, { label: "قابل پرداخت", value: "paid" }]} />
          <Toggle label="تأخیر و خروج زودهنگام، غیبت غیرموجه حساب شود" detail="در این حالت دقیقه‌های تأخیر هم جریمه برابر دارند" value={p.penaltyOnLateEarly} onChange={(v) => set("penaltyOnLateEarly", v)} />
        </Block>
      </Section>

      <Section title="گرد کردن دقیقه‌های حضور">
        <Block>
          <Choice value={String(p.roundStep)} onChange={(v) => set("roundStep", Number(v))} options={[{ label: "بدون گرد کردن", value: "1" }, { label: "۵ دقیقه", value: "5" }, { label: "۱۵ دقیقه", value: "15" }, { label: "۳۰ دقیقه", value: "30" }]} />
          {p.roundStep > 1 ? <Choice<RoundMode> value={p.roundMode} onChange={(v) => set("roundMode", v)} options={[{ label: "نزدیک‌ترین", value: "nearest" }, { label: "رو به پایین", value: "down" }, { label: "رو به بالا", value: "up" }]} /> : null}
        </Block>
      </Section>

      <Section title="اضافه‌کار و مالی">
        <Block>
          <Toggle label="اضافه‌کار فقط با تأیید مدیر قابل پرداخت است" value={p.overtimeRequiresApproval} onChange={(v) => set("overtimeRequiresApproval", v)} />
          <Toggle label="محاسبات مالی" detail="با نرخ دستمزد ساعتی هر کارمند، مبلغ تسویه محاسبه می‌شود" value={p.financeEnabled} onChange={(v) => set("financeEnabled", v)} />
          {p.financeEnabled ? <Field label="ضریب پرداخت اضافه‌کار" value={mult} onChangeText={setMult} keyboardType="decimal-pad" hint="هر ساعت اضافه‌کار تأییدشده، چند برابر نرخ ساعتی پرداخت شود." /> : null}
        </Block>
      </Section>
    </Screen>
  );
}
