import { useState } from "react";

import { Btn, Field, Row, Screen, Section, Sheet, T, useRun } from "@/components/kit";
import { createBackup, pickBackup, type RestorePreview } from "@/lib/backup";
import { useDB } from "@/lib/store";
import { dateTime, fa } from "@/lib/time";

export default function Backup() {
  const db = useDB();
  const run = useRun();
  const [password, setPassword] = useState("");
  const [restorePassword, setRestorePassword] = useState("");
  const [busy, setBusy] = useState<"backup" | "pick" | "apply" | null>(null);
  const [preview, setPreview] = useState<RestorePreview | null>(null);
  const logs = [...db.backups].reverse().slice(0, 20);

  return (
    <Screen>
      <Section title="تهیه پشتیبان" footer="فایل پشتیبان همه اطلاعات (کارکنان، ترددها، الگوهای چهره، تنظیمات و تاریخچه) را رمزنگاری‌شده در خود دارد. آن را در جایی بیرون از این گوشی نگه دارید. بدون رمز، فایل باز نمی‌شود.">
        <Row icon="clock" title="آخرین پشتیبان" value={db.settings.lastBackupAt ? dateTime(db.settings.lastBackupAt) : "گرفته نشده"} />
      </Section>
      <Field label="رمز پشتیبان" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="new-password" hint="دست‌کم ۶ نویسه. این رمز را فراموش نکنید؛ قابل بازیابی نیست." />
      <Btn label="تهیه و ذخیره فایل پشتیبان" loading={busy === "backup"} onPress={async () => { setBusy("backup"); if (await run(() => createBackup(password), "پشتیبان تهیه شد")) setPassword(""); setBusy(null); }} />

      <Section title="بازیابی اطلاعات" footer="بازیابی، همه اطلاعات فعلی این گوشی را با محتوای فایل پشتیبان جایگزین می‌کند.">
        <Row icon="exclamationmark.triangle" title="پیش از بازیابی، از اطلاعات فعلی پشتیبان بگیرید" />
      </Section>
      <Field label="رمز فایل پشتیبان" value={restorePassword} onChangeText={setRestorePassword} secureTextEntry autoCapitalize="none" />
      <Btn kind="tinted" label="انتخاب فایل پشتیبان" disabled={!restorePassword} loading={busy === "pick"} onPress={async () => { setBusy("pick"); await run(async () => { const p = await pickBackup(restorePassword); if (p) setPreview(p); }); setBusy(null); }} />

      {logs.length ? (
        <Section title="سابقه پشتیبان‌گیری و بازیابی">
          {logs.map((l) => (
            <Row key={l.id} icon={l.kind === "backup" ? "archivebox" : "arrow.counterclockwise"} title={l.summary} subtitle={`${dateTime(l.at)} · ${fa(Math.max(1, Math.round(l.bytes / 1024)))} کیلوبایت`} />
          ))}
        </Section>
      ) : null}

      <Sheet visible={preview != null} onClose={() => setPreview(null)} title="بازیابی از پشتیبان">
        <T>{preview ? `تاریخ پشتیبان: ${dateTime(preview.createdAt)}` : ""}</T>
        <T>{preview ? `${fa(preview.employees)} کارمند · ${fa(preview.events)} رویداد تردد` : ""}</T>
        {preview && !preview.chainOk ? <T className="text-warn">در سوابق تردد این فایل ناهمخوانی دیده می‌شود.</T> : null}
        <T className="text-destructive">اطلاعات فعلی این گوشی (شامل {fa(db.employees.length)} کارمند و {fa(db.events.length)} رویداد) جایگزین می‌شود و قابل برگشت نیست.</T>
        <Btn kind="danger" label="جایگزینی و بازیابی" loading={busy === "apply"} onPress={async () => { const p = preview; if (!p) return; setBusy("apply"); if (await run(() => p.apply(), "اطلاعات بازیابی شد")) { setPreview(null); setRestorePassword(""); } setBusy(null); }} />
        <Btn kind="ghost" label="انصراف" onPress={() => setPreview(null)} />
      </Sheet>
    </Screen>
  );
}
