import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";

import { Btn, DayField, Field, Screen, useRun } from "@/components/kit";
import { saveEmployee } from "@/lib/repo";
import { getDB } from "@/lib/store";
import { dayKeyOf, toLatinDigits } from "@/lib/time";

export default function EditEmployee() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const run = useRun();
  const existing = getDB().employees.find((e) => e.id === id);
  const next = () => {
    const codes = getDB().employees.map((e) => Number(e.code)).filter((n) => Number.isFinite(n));
    return String((codes.length ? Math.max(...codes) : 100) + 1);
  };
  const [fullName, setFullName] = useState(existing?.fullName ?? "");
  const [code, setCode] = useState(existing?.code ?? next());
  const [startDay, setStartDay] = useState(existing?.startDay ?? dayKeyOf(Date.now()));
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    let newId = "";
    const ok = await run(async () => {
      newId = await saveEmployee({ id: existing?.id, fullName, code: toLatinDigits(code), startDay });
    }, existing ? "مشخصات ذخیره شد" : undefined);
    setBusy(false);
    if (!ok) return;
    if (existing) router.back();
    else router.replace({ pathname: "/admin/employees/[id]", params: { id: newId } });
  };

  return (
    <Screen footer={<Btn label={existing ? "ذخیره" : "افزودن کارمند"} onPress={save} loading={busy} />}>
      <Field label="نام و نام خانوادگی" value={fullName} onChangeText={setFullName} autoComplete="name" textContentType="name" returnKeyType="next" />
      <Field label="شناسه داخلی کارمند" value={code} onChangeText={setCode} keyboardType="number-pad" hint="برای هر کارمند یکتا است." />
      <DayField label="تاریخ شروع همکاری" day={startDay} onChange={setStartDay} />
    </Screen>
  );
}
