import { useState } from "react";
import { View } from "react-native";

import { Btn, Choice, Field, Row, Screen, Section, T, useRun } from "@/components/kit";
import { Toggle } from "@/components/native";
import { FACE_MODEL, openScanner, useFace } from "@/lib/face/service";
import { updateSettings } from "@/lib/repo";
import { useDB } from "@/lib/store";
import { fa, parseNumber } from "@/lib/time";
import { defaultSettings, type FaceSettings } from "@/lib/types";

const FIELDS: { key: keyof FaceSettings; label: string; hint: string; min: number; max: number }[] = [
  { key: "matchThreshold", label: "آستانه تطبیق چهره", hint: "بیشترین فاصله قابل قبول. کمتر = سخت‌گیرانه‌تر (۰٫۳۵ تا ۰٫۶۵).", min: 0.35, max: 0.65 },
  { key: "margin", label: "فاصله لازم با نفر دوم", hint: "اگر دو کارمند به یک اندازه شبیه باشند، ثبت انجام نمی‌شود.", min: 0, max: 0.2 },
  { key: "blinkRatio", label: "حساسیت پلک‌زدن", hint: "نسبت بسته‌شدن چشم به حالت عادی (۰٫۵ تا ۰٫۹).", min: 0.5, max: 0.9 },
  { key: "turnDelta", label: "میزان چرخش سر", hint: "جابه‌جایی لازم بینی نسبت به پهنای صورت (۰٫۰۶ تا ۰٫۲).", min: 0.06, max: 0.2 },
  { key: "minFaceSize", label: "کمترین اندازه چهره در تصویر", hint: "نسبت ارتفاع چهره به تصویر (۰٫۱۵ تا ۰٫۵).", min: 0.15, max: 0.5 },
  { key: "minBrightness", label: "کمترین روشنایی", hint: "۰ تا ۲۵۵.", min: 0, max: 150 },
  { key: "maxBrightness", label: "بیشترین روشنایی", hint: "۰ تا ۲۵۵.", min: 150, max: 255 },
  { key: "minSharpness", label: "کمترین وضوح تصویر", hint: "تصویر تار پذیرفته نمی‌شود (۰ تا ۲۰۰).", min: 0, max: 200 },
  { key: "challengeSeconds", label: "مهلت هر چالش (ثانیه)", hint: "۳ تا ۲۰ ثانیه.", min: 3, max: 20 },
];

export default function FaceSettingsScreen() {
  const db = useDB();
  const run = useRun();
  const face = useFace();
  const cfg = db.settings.face;
  const [draft, setDraft] = useState<Record<string, string>>(() => Object.fromEntries(FIELDS.map((f) => [f.key, String(cfg[f.key])])));
  const [live, setLive] = useState(cfg.livenessEnabled);
  const [count, setCount] = useState(String(cfg.challenges));
  const [error, setError] = useState("");

  const save = async (values = draft, liveness = live, challenges = count) => {
    const next: Record<string, number | boolean> = { livenessEnabled: liveness, challenges: Number(challenges) };
    for (const f of FIELDS) {
      const n = parseNumber(values[f.key]);
      if (n == null || n < f.min || n > f.max) return setError(`«${f.label}» باید بین ${fa(f.min)} و ${fa(f.max)} باشد.`);
      next[f.key] = n;
    }
    setError("");
    await run(() => updateSettings({ face: next as unknown as FaceSettings }, "تنظیمات تشخیص چهره تغییر کرد", FIELDS.map((f) => `${f.label}: ${cfg[f.key]}`).join(" · "), FIELDS.map((f) => `${f.label}: ${next[f.key]}`).join(" · ")), "تنظیمات ذخیره شد");
  };
  const reset = () => {
    const d = defaultSettings(0).face;
    const values = Object.fromEntries(FIELDS.map((f) => [f.key, String(d[f.key])]));
    setDraft(values);
    setLive(d.livenessEnabled);
    setCount(String(d.challenges));
    save(values, d.livenessEnabled, String(d.challenges));
  };

  return (
    <Screen footer={<Btn label="ذخیره تنظیمات" onPress={() => save()} />}>
      <Section title="وضعیت" footer="تشخیص چهره کاملاً روی همین گوشی و بدون اینترنت انجام می‌شود و تصویری به بیرون فرستاده نمی‌شود.">
        <Row icon={face.engine === "ready" ? "checkmark.circle" : "exclamationmark.triangle"} tone={face.engine === "ready" ? "accent" : undefined} title={face.engine === "ready" ? "موتور تشخیص چهره آماده است" : face.engine === "loading" ? "در حال آماده‌سازی…" : "موتور آماده نیست"} subtitle={face.engine === "error" ? face.engineError : `مدل ${FACE_MODEL}${face.backend ? ` · ${face.backend}` : ""}`} />
        <Row icon="camera" title="آزمون تشخیص روی این گوشی" subtitle="فاصله چهره با الگوی هر کارمند را زنده نشان می‌دهد؛ چیزی ثبت نمی‌شود" onPress={() => openScanner({ mode: "test" })} />
      </Section>

      <T className="text-muted-foreground">آستانه‌ها را با «آزمون تشخیص» روی همین گوشی و در نور محل کار تنظیم کنید: فاصله خودِ کارمند باید به‌روشنی کمتر از آستانه و فاصله دیگران بیشتر از آن باشد. هیچ سامانه‌ای جلوگیری صددرصدی از جعل هویت را تضمین نمی‌کند؛ هدف، کاهش جدی احتمال تقلب است.</T>
      {error ? <T className="text-destructive">{error}</T> : null}

      <Section title="تشخیص زنده‌بودن">
        <View className="gap-item px-inset py-item">
          <Toggle label="چالش حرکتی هنگام ثبت تردد" detail="حرکتی که عکس یا تصویر چاپی نمی‌تواند انجام دهد" value={live} onChange={setLive} />
          {live ? <Choice value={count} onChange={setCount} options={[{ label: "یک حرکت (سریع)", value: "1" }, { label: "دو حرکت (سخت‌گیرانه)", value: "2" }]} /> : <T size={13} className="text-warn">با خاموش کردن چالش، عکس یا ویدئوی چهره راحت‌تر پذیرفته می‌شود.</T>}
        </View>
      </Section>

      <Section title="آستانه‌ها">
        <View className="gap-inset px-inset py-item">
          {FIELDS.map((f) => (
            <Field key={f.key} label={f.label} hint={f.hint} value={draft[f.key]} onChangeText={(v) => setDraft((d) => ({ ...d, [f.key]: v }))} keyboardType="decimal-pad" />
          ))}
        </View>
      </Section>
      <Btn kind="ghost" label="بازگشت به مقادیر پیش‌فرض" onPress={reset} />
    </Screen>
  );
}
