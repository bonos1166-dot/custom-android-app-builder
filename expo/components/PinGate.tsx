// The manager panel's lock: a numeric code, created on first use, with a pause after repeated wrong tries.
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon, T } from "@/components/kit";
import { tick } from "@/lib/haptics";
import { setPin, verifyPin } from "@/lib/repo";
import { setUnlocked, useDB } from "@/lib/store";
import { fa } from "@/lib/time";
import { useThemeColors } from "@/lib/theme";

let failures = 0;
let lockedUntil = 0;

export function PinPad({ title, subtitle, length = 6, onComplete, error, busy }: { title: string; subtitle?: string; length?: number; onComplete: (pin: string) => void; error?: string; busy?: boolean }) {
  const c = useThemeColors();
  const [pin, setPinValue] = useState("");
  useEffect(() => {
    if (error) setPinValue("");
  }, [error]);
  const press = (d: string) => {
    if (busy || pin.length >= length) return;
    tick();
    const next = pin + d;
    setPinValue(next);
    if (next.length === length) onComplete(next);
  };
  return (
    <View className="items-center gap-group">
      <View className="items-center gap-stack">
        <Icon name="lock.fill" size={32} color={c.primary} />
        <T size={22} w="bold" className="text-center">{title}</T>
        {subtitle ? <T className="text-center text-muted-foreground">{subtitle}</T> : null}
      </View>
      <View className="flex-row gap-item" style={{ direction: "ltr" }} accessibilityLabel={`${fa(pin.length)} رقم از ${fa(length)} وارد شده`}>
        {Array.from({ length }, (_, i) => (
          <View key={i} className={i < pin.length ? "h-[16px] w-[16px] rounded-full bg-primary" : "h-[16px] w-[16px] rounded-full bg-secondary"} />
        ))}
      </View>
      <T size={15} className="min-h-[24px] text-center text-destructive">{error ?? ""}</T>
      <View className="gap-item" style={{ direction: "ltr" }}>
        {[["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"], ["", "0", "del"]].map((row, r) => (
          <View key={r} className="flex-row gap-inset">
            {row.map((d, i) =>
              d === "" ? (
                <View key={i} className="h-[68px] w-[76px]" />
              ) : d === "del" ? (
                <Pressable key={i} accessibilityRole="button" accessibilityLabel="پاک کردن" onPress={() => setPinValue((p) => p.slice(0, -1))} className="h-[68px] w-[76px] items-center justify-center rounded-card active:bg-secondary">
                  <Icon name="arrow.left" size={24} />
                </Pressable>
              ) : (
                <Pressable key={i} accessibilityRole="button" accessibilityLabel={fa(d)} onPress={() => press(d)} className="h-[68px] w-[76px] items-center justify-center rounded-card bg-card active:bg-secondary">
                  <T size={28} w="bold" style={{ fontVariant: ["tabular-nums"] }}>{fa(d)}</T>
                </Pressable>
              ),
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

export function PinGate() {
  const insets = useSafeAreaInsets();
  const hasPin = !!useDB().settings.pinHash;
  const [first, setFirst] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [, force] = useState(0);
  const wait = Math.max(0, Math.ceil((lockedUntil - Date.now()) / 1000));
  useEffect(() => {
    if (!wait) return;
    const t = setTimeout(() => force((n) => n + 1), 1000);
    return () => clearTimeout(t);
  });

  const create = async (pin: string) => {
    if (first == null) {
      setFirst(pin);
      setError(undefined);
      return;
    }
    if (pin !== first) {
      setFirst(null);
      setError("دو رمز یکسان نبودند. دوباره وارد کنید.");
      return;
    }
    setBusy(true);
    await setPin(pin, true);
    setUnlocked(true);
  };
  const enter = async (pin: string) => {
    if (wait) return;
    setBusy(true);
    const ok = await verifyPin(pin);
    setBusy(false);
    if (ok) {
      failures = 0;
      setUnlocked(true);
      return;
    }
    failures += 1;
    if (failures >= 5) {
      lockedUntil = Date.now() + 60_000 * Math.min(10, failures - 4);
      setError(undefined);
      force((n) => n + 1);
    } else setError(`رمز نادرست است. ${fa(5 - failures)} تلاش دیگر باقی مانده است.`);
  };

  return (
    <View className="flex-1 items-center justify-center bg-background px-margin" style={{ paddingBottom: insets.bottom + 24, direction: "rtl" }}>
      {!hasPin ? (
        <PinPad key={first == null ? "a" : "b"} title={first == null ? "رمز پنل مدیریت را تعیین کنید" : "رمز را دوباره وارد کنید"} subtitle="یک رمز ۶ رقمی که فقط مدیر می‌داند. کارکنان بدون این رمز به پنل دسترسی ندارند." onComplete={create} error={error} busy={busy} />
      ) : wait ? (
        <View className="items-center gap-item">
          <Icon name="lock.fill" size={40} />
          <T size={22} w="bold" className="text-center">پنل موقتاً قفل است</T>
          <T className="text-center text-muted-foreground">{`به دلیل چند تلاش نادرست، ${fa(wait)} ثانیه دیگر دوباره تلاش کنید.`}</T>
        </View>
      ) : (
        <PinPad title="رمز پنل مدیریت" onComplete={enter} error={error} busy={busy} />
      )}
    </View>
  );
}
