// The time clock: what the shared phone shows all day. Live time, who is in, and the one control staff use.
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar, Icon, T } from "@/components/kit";
import { useNow } from "@/components/native";
import { dayInfo, policyFor, type DayInfo } from "@/lib/engine/month";
import { openScanner, useFace } from "@/lib/face/service";
import { readable } from "@/lib/layout";
import { setUnlocked, useDB } from "@/lib/store";
import { palette } from "@/lib/theme";
import { clock, dayKeyOf, dayLabel, fa, hm, minutesOfDay, monthOf } from "@/lib/time";
import type { Employee } from "@/lib/types";

const k = palette.light;

function ClockFace() {
  const now = useNow("second");
  const d = now.getTime();
  return (
    <View className="items-center">
      <View className="flex-row items-baseline" style={{ direction: "ltr" }}>
        <T w="heavy" className="text-kiosk-text" style={{ fontSize: 76, lineHeight: 96, fontVariant: ["tabular-nums"] }} accessibilityLabel={`ساعت ${clock(d)}`}>{clock(d)}</T>
        <T size={28} w="medium" className="text-kiosk-dim" style={{ fontVariant: ["tabular-nums"], width: 48, textAlign: "left" }}>{fa(String(now.getSeconds()).padStart(2, "0"))}</T>
      </View>
      <T size={17} w="medium" className="text-kiosk-dim">{dayLabel(dayKeyOf(d))}</T>
    </View>
  );
}

/** One line of the day's time card: a track of the working day with the stretch that was worked filled in. */
function TimeCard({ employee, info, start, end, nowMin }: { employee: Employee; info: DayInfo; start: number; end: number; nowMin: number }) {
  const open = info.sessions.find((s) => s.status === "open");
  const span = Math.max(1, end - start);
  const pos = (min: number) => Math.max(0, Math.min(1, (min - start) / span));
  const state = open ? "حاضر" : info.status === "leave" ? "مرخصی" : info.sessions.length ? "خارج‌شده" : info.status === "off" ? "تعطیل" : info.status === "absent_u" || info.status === "absent_j" ? "غایب" : "نیامده";
  const lamp = open ? k.lamp : info.sessions.length ? "#ffffff" : "#ffffff55";
  return (
    <View className="min-h-[64px] flex-row items-center gap-item py-stack">
      <Avatar employee={employee} size={44} />
      <View className="flex-1 gap-inline">
        <View className="flex-row items-center justify-between gap-stack">
          <T size={17} w="bold" className="flex-1 text-kiosk-text" numberOfLines={1}>{employee.fullName}</T>
          <View className="flex-row items-center gap-inline">
            <View className="h-[8px] w-[8px] rounded-full" style={{ backgroundColor: lamp }} />
            <T size={13} w="medium" style={{ color: open ? k.lamp : k.kioskDim }}>{state}</T>
          </View>
        </View>
        <View className="h-[6px] overflow-hidden rounded-full bg-white/10" style={{ direction: "ltr" }}>
          {info.sessions.map((s) => {
            const a = pos(minutesOfDay(s.inAt));
            const b = pos(s.outAt ? minutesOfDay(s.outAt) : s.status === "open" ? nowMin : minutesOfDay(s.inAt));
            return <View key={s.id} className="absolute h-[6px] rounded-full" style={{ left: `${a * 100}%`, width: `${Math.max(1.5, (b - a) * 100)}%`, backgroundColor: s.status === "open" ? k.lamp : "#ffffffcc" }} />;
          })}
        </View>
        <T size={13} className="text-kiosk-dim" style={{ fontVariant: ["tabular-nums"] }}>
          {info.sessions.length ? `ورود ${clock(info.firstIn!)}${info.lastOut ? ` · خروج ${clock(info.lastOut)} · ${hm(info.workedMin)} ساعت` : ""}${info.lateMin ? ` · تأخیر ${hm(info.lateMin)}` : ""}` : info.status === "leave" ? "مرخصی تأییدشده" : "تردد امروز ثبت نشده است"}
        </T>
      </View>
    </View>
  );
}

export default function Kiosk() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const db = useDB();
  const face = useFace();
  const now = useNow("minute").getTime();
  // Leaving the manager panel locks it again.
  useFocusEffect(useCallback(() => setUnlocked(false), []));

  const today = dayKeyOf(now);
  const policy = policyFor(db, monthOf(today));
  const staff = db.employees.filter((e) => e.active);
  const rows = staff.map((e) => ({ e, info: dayInfo(db, e, today, now, policy) }));
  const present = rows.filter((r) => r.info.sessions.some((s) => s.status === "open")).length;
  const left = rows.filter((r) => r.info.sessions.length > 0 && !r.info.sessions.some((s) => s.status === "open")).length;
  const lateCut = policy.workStart + policy.graceMinutes;
  const absent = rows.filter((r) => r.info.planned && r.info.sessions.length === 0 && r.info.status !== "leave" && minutesOfDay(now) > lateCut).length;
  const enrolled = new Set(db.faces.map((f) => f.employeeId));
  const ready = staff.some((e) => enrolled.has(e.id));
  const recent = [...db.events].slice(-6).reverse();
  const names = new Map(db.employees.map((e) => [e.id, e.fullName]));
  const engineText = face.engine === "ready" ? "موتور تشخیص چهره آماده است" : face.engine === "loading" ? "موتور تشخیص چهره در حال آماده‌سازی…" : "موتور تشخیص چهره آماده نیست";

  return (
    <View className="flex-1 bg-kiosk">
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={[readable, { paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 24, gap: 32 }]}>
        <View className="flex-row items-center justify-between">
          <View className="flex-row items-center gap-stack">
            <Image source={require("../assets/brand.png")} style={{ width: 36, height: 36, borderRadius: 9 }} contentFit="cover" accessibilityLabel="نشان آریانا حضور" />
            <View>
              <T size={15} w="bold" className="text-kiosk-text">آریانا حضور</T>
              <T size={12} className="text-kiosk-dim">{db.settings.shopName}</T>
            </View>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="پنل مدیریت" onPress={() => router.push("/admin")} className="min-h-[44px] flex-row items-center gap-stack rounded-full bg-white/10 px-inset active:bg-white/20">
            <Icon name="lock.fill" size={16} color={k.kioskDim} />
            <T size={13} w="medium" className="text-kiosk-dim">مدیریت</T>
          </Pressable>
        </View>

        <ClockFace />

        <View className="flex-row rounded-card bg-kiosk-soft py-item">
          {[
            { label: "فعال", value: staff.length },
            { label: "حاضر", value: present, lamp: true },
            { label: "خارج‌شده", value: left },
            { label: "غایب", value: absent },
          ].map((c, i) => (
            <View key={c.label} className="flex-1 items-center" style={i ? { borderStartWidth: 1, borderStartColor: "#ffffff1f" } : undefined}>
              <T size={28} w="heavy" style={{ color: c.lamp && c.value ? k.lamp : k.kioskText, fontVariant: ["tabular-nums"] }}>{fa(c.value)}</T>
              <T size={13} className="text-kiosk-dim">{c.label}</T>
            </View>
          ))}
        </View>

        <View className="gap-stack">
          <T size={13} w="medium" className="text-kiosk-dim">کارت ساعت امروز</T>
          {rows.length === 0 ? (
            <View className="items-center gap-stack rounded-card bg-kiosk-soft px-inset py-group">
              <Icon name="person.badge.plus" size={32} color={k.kioskDim} />
              <T size={17} w="bold" className="text-center text-kiosk-text">هنوز کارمندی ثبت نشده است</T>
              <T className="text-center text-kiosk-dim">مدیر از پنل مدیریت کارکنان را اضافه و چهره آن‌ها را ثبت می‌کند.</T>
            </View>
          ) : (
            <View>
              {rows.map((r, i) => (
                <View key={r.e.id} style={i ? { borderTopWidth: 1, borderTopColor: "#ffffff14" } : undefined}>
                  <TimeCard employee={r.e} info={r.info} start={policy.workStart} end={policy.workEnd} nowMin={minutesOfDay(now)} />
                </View>
              ))}
            </View>
          )}
        </View>

        {recent.length ? (
          <View className="gap-stack">
            <T size={13} w="medium" className="text-kiosk-dim">آخرین ترددها</T>
            {recent.map((e) => (
              <View key={e.id} className="min-h-[32px] flex-row items-center gap-stack">
                <Icon name={e.type === "in" ? "arrow.down" : "arrow.up"} size={16} color={e.type === "in" ? k.lamp : k.kioskDim} />
                <T className="flex-1 text-kiosk-text" numberOfLines={1}>{`${e.type === "in" ? "ورود" : "خروج"} ${names.get(e.employeeId) ?? ""}`}</T>
                <T size={13} className="text-kiosk-dim" style={{ fontVariant: ["tabular-nums"] }}>{e.day === today ? clock(e.at) : `${dayLabel(e.day, false)} ${clock(e.at)}`}</T>
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>

      <View className="gap-stack bg-kiosk px-margin pt-item" style={{ paddingBottom: insets.bottom + 16, borderTopWidth: 1, borderTopColor: "#ffffff14" }}>
        <View className="flex-row items-center justify-center gap-stack">
          <View className="h-[8px] w-[8px] rounded-full" style={{ backgroundColor: face.engine === "ready" ? k.lamp : face.engine === "error" ? "#f0b84a" : "#ffffff66" }} />
          <T size={13} className="text-kiosk-dim">{`${engineText} · دوربین ${face.camera === "error" ? "در دسترس نیست" : "هنگام ثبت تردد روشن می‌شود"}`}</T>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !ready }}
          disabled={!ready}
          onPress={() => openScanner({ mode: "punch" })}
          className="min-h-[72px] flex-row items-center justify-center gap-item rounded-hero active:opacity-85"
          style={[readable, { backgroundColor: ready ? k.lamp : "#ffffff22" }]}
        >
          <Icon name="camera.fill" size={28} color={ready ? k.kiosk : k.kioskDim} />
          <T size={22} w="heavy" style={{ color: ready ? k.kiosk : k.kioskDim }}>ثبت ورود و خروج با چهره</T>
        </Pressable>
        {!ready ? <T size={13} className="text-center text-kiosk-dim">برای فعال شدن ثبت تردد، مدیر باید چهره دست‌کم یک کارمند را ثبت کند.</T> : null}
      </View>
    </View>
  );
}
