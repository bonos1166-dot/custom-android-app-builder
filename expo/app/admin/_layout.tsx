import { Stack, useRouter } from "expo-router";
import { useEffect } from "react";
import { AppState, Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/kit";

import { PinGate } from "@/components/PinGate";
import { platformStackOptions } from "@/components/native";
import { font, useThemeColors } from "@/lib/theme";
import { setUnlocked, useUnlocked } from "@/lib/store";

const TITLES: Record<string, string> = {
  index: "پنل مدیریت",
  "employees/index": "کارکنان",
  "employees/[id]": "پرونده کارمند",
  "employees/edit": "مشخصات کارمند",
  obligations: "موظفی ماهانه",
  leaves: "مرخصی",
  absences: "غیبت",
  overtime: "اضافه‌کار",
  review: "ترددهای نیازمند بررسی",
  daily: "گزارش روزانه",
  monthly: "گزارش ماهانه",
  settlement: "تسویه ماهانه",
  calendar: "تقویم کاری",
  settings: "تنظیمات",
  rules: "قوانین محاسبه",
  face: "تنظیمات تشخیص چهره",
  backup: "پشتیبان‌گیری و بازیابی",
  audit: "تاریخچه تغییرات",
};

export default function AdminLayout() {
  const c = useThemeColors();
  const unlocked = useUnlocked();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    // The shared phone is left on the counter: the panel locks shortly after the app leaves the foreground.
    // A short absence (the camera permission dialog, a share sheet) does not lock it.
    let timer: ReturnType<typeof setTimeout> | null = null;
    const sub = AppState.addEventListener("change", (s) => {
      if (timer) clearTimeout(timer);
      timer = s === "active" ? null : setTimeout(() => setUnlocked(false), 20_000);
    });
    return () => {
      if (timer) clearTimeout(timer);
      sub.remove();
    };
  }, []);
  const screens = Object.entries(TITLES).map(([name, title]) => <Stack.Screen key={name} name={name} options={{ title }} />);
  return (
    <>
      <Stack
        screenOptions={{
          headerShown: true,
          headerBackButtonDisplayMode: "minimal",
          headerShadowVisible: false,
          headerTitleStyle: { fontFamily: font.bold, color: c.foreground },
          headerTintColor: c.primary,
          headerStyle: Platform.OS === "web" ? { backgroundColor: c.background } : undefined,
          contentStyle: { backgroundColor: c.background },
          ...platformStackOptions,
        }}
      >
        {screens}
      </Stack>
      {unlocked ? null : (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: c.background }]}>
          <View className="items-start px-inset" style={{ paddingTop: insets.top + 4 }}>
            <Pressable accessibilityRole="button" accessibilityLabel="بازگشت به ساعت" onPress={() => router.replace("/")} className="h-[48px] w-[48px] items-center justify-center rounded-full active:bg-secondary">
              <Icon name="xmark" size={22} />
            </Pressable>
          </View>
          <PinGate />
        </View>
      )}
    </>
  );
}
