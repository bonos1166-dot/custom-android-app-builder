import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { PinPad } from "@/components/PinGate";
import { Btn, Choice, Field, Row, Screen, Section, Sheet, T, useRun } from "@/components/kit";
import { Toggle } from "@/components/native";
import { askNotificationPermission } from "@/lib/os/notifications";
import { setPin, updateSettings, verifyPin } from "@/lib/repo";
import { useDB } from "@/lib/store";
import { clockOfMinutes, fa, parseNumber } from "@/lib/time";
import type { AppSettings } from "@/lib/types";

type NotifyKey = "notifyCheckout" | "notifyMorning" | "notifyMonthEnd" | "notifyBackup";
const NOTIFY: { key: NotifyKey; label: string; detail: string }[] = [
  { key: "notifyCheckout", label: "خروج ثبت‌نشده", detail: "پس از پایان ساعت کاری، اگر کسی هنوز خروج نزده باشد" },
  { key: "notifyMorning", label: "ورود دیرهنگام و غیبت", detail: "کمی پس از شروع کار، اگر کسی نیامده باشد" },
  { key: "notifyMonthEnd", label: "پایان ماه و بررسی تسویه", detail: "روز آخر ماه و اول ماه بعد" },
  { key: "notifyBackup", label: "یادآوری پشتیبان‌گیری", detail: "هر هفته، اگر پشتیبان تازه‌ای گرفته نشده باشد" },
];

export default function Settings() {
  const router = useRouter();
  const run = useRun();
  const db = useDB();
  const s = db.settings;
  const [edit, setEdit] = useState<"shop" | "kiosk" | "pin" | null>(null);
  const [shop, setShop] = useState(s.shopName);
  const [guard, setGuard] = useState(String(s.duplicateGuardSec));
  const [seconds, setSeconds] = useState(String(s.resultSeconds));
  const [pinStep, setPinStep] = useState<{ step: "old" | "new" | "again"; first?: string; error?: string }>({ step: "old" });
  const [denied, setDenied] = useState(false);

  const notify = async (key: NotifyKey, value: boolean, label: string) => {
    if (value && !(await askNotificationPermission())) return setDenied(true);
    setDenied(false);
    await run(() => updateSettings({ [key]: value } as Partial<AppSettings>, `یادآور «${label}» ${value ? "روشن" : "خاموش"} شد`));
  };
  const onPin = async (pin: string) => {
    if (pinStep.step === "old") return setPinStep((await verifyPin(pin)) ? { step: "new" } : { step: "old", error: "رمز فعلی نادرست است." });
    if (pinStep.step === "new") return setPinStep({ step: "again", first: pin });
    if (pin !== pinStep.first) return setPinStep({ step: "new", error: "دو رمز یکسان نبودند." });
    if (await run(() => setPin(pin, false), "رمز پنل تغییر کرد")) setEdit(null);
  };

  return (
    <Screen>
      <Section title="مجموعه">
        <Row icon="storefront" title="نام مجموعه" value={s.shopName} onPress={() => { setShop(s.shopName); setEdit("shop"); }} />
        <Row icon="slider.horizontal.3" title="قوانین محاسبه و ساعات کاری" subtitle={`${clockOfMinutes(s.workStart)} تا ${clockOfMinutes(s.workEnd)} · مهلت تأخیر ${fa(s.graceMinutes)} دقیقه`} onPress={() => router.push("/admin/rules")} />
        <Row icon="calendar" title="تقویم کاری و تعطیلات" onPress={() => router.push("/admin/calendar")} />
      </Section>

      <Section title="نمایش اعداد" footer="تاریخ همیشه شمسی است.">
        <View className="px-inset py-item">
          <Choice value={s.digits} onChange={(v) => run(() => updateSettings({ digits: v }, "نمایش اعداد تغییر کرد", s.digits, v))} options={[{ label: "فارسی ۱۲۳", value: "fa" as const }, { label: "لاتین 123", value: "en" as const }]} />
        </View>
      </Section>

      <Section title="ثبت تردد">
        <Row icon="camera" title="تشخیص چهره و زنده‌بودن" subtitle={`آستانه تطبیق ${fa(s.face.matchThreshold.toFixed(2))} · ${s.face.livenessEnabled ? `${fa(s.face.challenges)} چالش حرکتی` : "چالش حرکتی خاموش"}`} onPress={() => router.push("/admin/face")} />
        <Row icon="timer" title="فاصله ثبت‌ها و نمایش نتیجه" subtitle={`ثبت دوباره پس از ${fa(s.duplicateGuardSec)} ثانیه · نمایش نتیجه ${fa(s.resultSeconds)} ثانیه`} onPress={() => { setGuard(String(s.duplicateGuardSec)); setSeconds(String(s.resultSeconds)); setEdit("kiosk"); }} />
      </Section>

      <Section title="هشدارها و یادآورها" footer={denied ? "اعلان‌های این برنامه در تنظیمات گوشی بسته است. آن را فعال کنید و دوباره تلاش کنید." : undefined}>
        {NOTIFY.map((n) => (
          <View key={n.key} className="px-inset py-stack">
            <Toggle label={n.label} detail={n.detail} value={s[n.key]} onChange={(v) => notify(n.key, v, n.label)} />
          </View>
        ))}
      </Section>

      <Section title="امنیت">
        <Row icon="key" title="تغییر رمز پنل مدیریت" onPress={() => { setPinStep({ step: "old" }); setEdit("pin"); }} />
        <Row icon="archivebox" title="پشتیبان‌گیری و بازیابی" onPress={() => router.push("/admin/backup")} />
        <Row icon="arrow.counterclockwise" title="تاریخچه تغییرات" onPress={() => router.push("/admin/audit")} />
      </Section>

      <Sheet visible={edit === "shop"} onClose={() => setEdit(null)} title="نام مجموعه">
        <Field label="نام" value={shop} onChangeText={setShop} autoFocus />
        <Btn label="ذخیره" disabled={!shop.trim()} onPress={async () => { if (await run(() => updateSettings({ shopName: shop.trim() }, "نام مجموعه تغییر کرد", s.shopName, shop.trim()), "ذخیره شد")) setEdit(null); }} />
      </Sheet>
      <Sheet visible={edit === "kiosk"} onClose={() => setEdit(null)} title="فاصله ثبت‌ها و نمایش نتیجه">
        <Field label="کمترین فاصله بین دو ثبت یک کارمند (ثانیه)" value={guard} onChangeText={setGuard} keyboardType="number-pad" hint="از ثبت چندباره ورود و خروج پشت‌سرهم جلوگیری می‌کند." />
        <Field label="مدت نمایش نتیجه ثبت (ثانیه)" value={seconds} onChangeText={setSeconds} keyboardType="number-pad" />
        <Btn label="ذخیره" onPress={async () => { const g = parseNumber(guard); const r = parseNumber(seconds); if (g == null || r == null || g < 10 || g > 3600 || r < 2 || r > 30) return; if (await run(() => updateSettings({ duplicateGuardSec: Math.round(g), resultSeconds: Math.round(r) }, "تنظیمات ثبت تردد تغییر کرد", `${s.duplicateGuardSec}s · ${s.resultSeconds}s`, `${g}s · ${r}s`), "ذخیره شد")) setEdit(null); }} />
        <T size={13} className="text-muted-foreground">فاصله ثبت بین ۱۰ تا ۳۶۰۰ ثانیه و نمایش نتیجه بین ۲ تا ۳۰ ثانیه.</T>
      </Sheet>
      <Sheet visible={edit === "pin"} onClose={() => setEdit(null)} title="تغییر رمز پنل مدیریت">
        <PinPad key={pinStep.step + (pinStep.error ?? "")} title={pinStep.step === "old" ? "رمز فعلی" : pinStep.step === "new" ? "رمز جدید" : "تکرار رمز جدید"} onComplete={onPin} error={pinStep.error} />
      </Sheet>
    </Screen>
  );
}
