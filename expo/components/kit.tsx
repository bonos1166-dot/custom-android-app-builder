// The app's own parts: Persian type, grouped rows, sheets and month/day pickers shared by every screen.
import { SymbolView } from "expo-symbols";
import type { SFSymbol } from "expo-symbols";
import { Image } from "expo-image";
import { Children, type ReactNode, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, type TextInputProps, type TextProps, View, type ViewProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useToast } from "@/components/ui/Toast";
import { readable } from "@/lib/layout";
import { UserError } from "@/lib/repo";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";
import { WEEKDAY_SHORT, addDays, addMonths, dayKeyOf, dayLabel, daysOfMonth, fa, monthLabel, monthOf, parts, weekdayOf, type DayKey, type MonthKey } from "@/lib/time";
import type { Employee } from "@/lib/types";
import { cn } from "@/lib/utils";

const SIZES = { 12: "text-[12px] leading-[18px]", 13: "text-[13px] leading-[20px]", 15: "text-[15px] leading-[24px]", 17: "text-[17px] leading-[28px]", 22: "text-[22px] leading-[34px]", 28: "text-[28px] leading-[42px]", 34: "text-[34px] leading-[52px]" } as const;
const WEIGHTS = { regular: "font-fa", medium: "font-fa-md", bold: "font-fa-bd", heavy: "font-fa-xb" } as const;

export function T({ size = 15, w = "regular", className, style, ...props }: TextProps & { size?: keyof typeof SIZES; w?: keyof typeof WEIGHTS }) {
  return <Text className={cn("text-foreground", SIZES[size], WEIGHTS[w], className)} style={[{ writingDirection: "rtl" }, style]} {...props} />;
}

export function Icon({ name, size = 22, color }: { name: SFSymbol; size?: number; color?: string }) {
  const c = useThemeColors();
  return <SymbolView {...symbolProps(name)} size={size} tintColor={color ?? c.mutedForeground} />;
}

/** Runs a manager action; a refusal is said in plain words, anything else as a generic failure. */
export function useRun() {
  const toast = useToast();
  return async (action: () => Promise<unknown>, done?: string): Promise<boolean> => {
    try {
      await action();
      if (done) toast.show({ message: done });
      return true;
    } catch (e) {
      toast.show({ message: e instanceof UserError ? e.message : "انجام نشد. دوباره تلاش کنید." });
      return false;
    }
  };
}

export function Screen({ children, footer, className }: { children: ReactNode; footer?: ReactNode; className?: string }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={{ flex: 1, direction: "rtl" }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[readable, { paddingHorizontal: 16, paddingTop: 12, paddingBottom: (footer ? 16 : insets.bottom + 32), gap: 32 }]}
      >
        <View className={cn("gap-group", className)}>{children}</View>
      </ScrollView>
      {footer ? (
        <View className="border-t-hairline border-border bg-background px-inset pt-item" style={{ paddingBottom: insets.bottom + 12 }}>
          <View style={readable}>{footer}</View>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

export function Section({ title, footer, children, action }: { title?: string; footer?: string; children: ReactNode; action?: ReactNode }) {
  const rows = Children.toArray(children).filter(Boolean);
  return (
    <View className="gap-stack">
      {title || action ? (
        <View className="min-h-[24px] flex-row items-center justify-between px-inline">
          {title ? <T size={13} w="medium" className="flex-1 text-muted-foreground">{title}</T> : <View />}
          {action}
        </View>
      ) : null}
      <View className="overflow-hidden rounded-card bg-card">
        {rows.map((row, i) => (
          <View key={i}>
            {i > 0 ? <View className="ms-inset h-hairline bg-border" /> : null}
            {row}
          </View>
        ))}
      </View>
      {footer ? <T size={13} className="px-inline text-muted-foreground">{footer}</T> : null}
    </View>
  );
}

export function Row({ title, subtitle, value, icon, onPress, chevron, tone, right, left }: { title: string; subtitle?: string; value?: string; icon?: SFSymbol; onPress?: () => void; chevron?: boolean; tone?: "danger" | "accent"; right?: ReactNode; left?: ReactNode }) {
  const c = useThemeColors();
  const body = (
    <View className="min-h-[56px] flex-row items-center gap-item px-inset py-stack">
      {left}
      {icon ? <Icon name={icon} color={tone === "danger" ? c.destructive : tone === "accent" ? c.accent : c.primary} /> : null}
      <View className="flex-1">
        <T size={15} w="medium" className={cn(tone === "danger" && "text-destructive")}>{title}</T>
        {subtitle ? <T size={13} className="text-muted-foreground">{subtitle}</T> : null}
      </View>
      {value ? <T size={15} className="text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>{value}</T> : null}
      {right}
      {chevron ?? !!onPress ? <Icon name="chevron.left" size={18} /> : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="active:bg-secondary">
      {body}
    </Pressable>
  );
}

const BTN = {
  primary: ["bg-primary active:opacity-85", "text-primary-foreground"],
  accent: ["bg-accent active:opacity-85", "text-accent-foreground"],
  tinted: ["bg-primary/10 active:bg-primary/20", "text-primary"],
  ghost: ["active:bg-secondary", "text-primary"],
  danger: ["bg-destructive/10 active:bg-destructive/20", "text-destructive"],
} as const;

export function Btn({ label, onPress, kind = "primary", disabled, loading, className, small }: { label: string; onPress: () => void; kind?: keyof typeof BTN; disabled?: boolean; loading?: boolean; className?: string; small?: boolean }) {
  const c = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading }}
      disabled={disabled || loading}
      onPress={onPress}
      className={cn("flex-row items-center justify-center gap-stack rounded-control px-inset", small ? "min-h-[44px]" : "min-h-[52px]", BTN[kind][0], disabled && "opacity-40", className)}
    >
      {loading ? <ActivityIndicator color={kind === "primary" ? c.primaryForeground : c.primary} /> : null}
      <T size={small ? 15 : 17} w="bold" className={BTN[kind][1]}>{label}</T>
    </Pressable>
  );
}

export function Field({ label, hint, error, className, ...props }: TextInputProps & { label: string; hint?: string; error?: string }) {
  const c = useThemeColors();
  return (
    <View className="gap-inline">
      <T size={13} w="medium" className="px-inline text-muted-foreground">{label}</T>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.mutedForeground}
        className={cn("min-h-[52px] rounded-control bg-input px-inset py-stack font-fa text-[17px] text-foreground", error && "border border-destructive", className)}
        style={{ textAlign: "right", writingDirection: "rtl" }}
        {...props}
      />
      {error ? <T size={13} className="px-inline text-destructive">{error}</T> : hint ? <T size={13} className="px-inline text-muted-foreground">{hint}</T> : null}
    </View>
  );
}

const TONES = { ok: ["bg-accent/15", "text-accent"], warn: ["bg-warn/15", "text-warn"], bad: ["bg-destructive/10", "text-destructive"], muted: ["bg-secondary", "text-muted-foreground"], info: ["bg-primary/10", "text-primary"] } as const;
export type Tone = keyof typeof TONES;
export function Badge({ label, tone = "muted" }: { label: string; tone?: Tone }) {
  return (
    <View className={cn("rounded-full px-item py-[2px]", TONES[tone][0])}>
      <T size={13} w="medium" className={TONES[tone][1]}>{label}</T>
    </View>
  );
}

export function Avatar({ employee, size = 44 }: { employee: Pick<Employee, "fullName" | "photo">; size?: number }) {
  const initials = employee.fullName.trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join("‌");
  if (employee.photo) {
    return <Image source={{ uri: employee.photo }} style={{ width: size, height: size, borderRadius: size / 2 }} contentFit="cover" accessibilityLabel={employee.fullName} />;
  }
  return (
    <View className="items-center justify-center bg-primary/10" style={{ width: size, height: size, borderRadius: size / 2 }}>
      <T size={size >= 64 ? 22 : 15} w="bold" className="text-primary">{initials}</T>
    </View>
  );
}

export function Choice<V extends string>({ options, value, onChange }: { options: { label: string; value: V }[]; value: V; onChange: (v: V) => void }) {
  return (
    <View className="flex-row flex-wrap gap-stack">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => onChange(o.value)} className={cn("min-h-[44px] items-center justify-center rounded-control px-inset", on ? "bg-primary" : "bg-secondary active:opacity-70")}>
            <T size={15} w={on ? "bold" : "medium"} className={on ? "text-primary-foreground" : "text-foreground"}>{o.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={{ flex: 1, direction: "rtl" }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <Pressable accessibilityLabel="بستن" onPress={onClose} className="flex-1 bg-black/40" />
        <View className="max-h-[88%] rounded-t-hero bg-background" style={{ paddingBottom: insets.bottom + 16 }}>
          <View className="flex-row items-center justify-between px-margin pb-stack pt-inset">
            <T size={17} w="bold" className="flex-1">{title}</T>
            <Pressable accessibilityRole="button" accessibilityLabel="بستن" onPress={onClose} className="h-[44px] w-[44px] items-center justify-center rounded-full active:bg-secondary">
              <Icon name="xmark" size={20} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[readable, { paddingHorizontal: 20, paddingBottom: 8, gap: 16 }]}>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function StepButton({ icon, label, onPress, disabled }: { icon: SFSymbol; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} className={cn("h-[44px] w-[44px] items-center justify-center rounded-full bg-secondary active:opacity-60", disabled && "opacity-30")}>
      <Icon name={icon} size={18} />
    </Pressable>
  );
}

export function MonthSwitcher({ month, onChange, max }: { month: MonthKey; onChange: (m: MonthKey) => void; max?: MonthKey }) {
  return (
    <View className="flex-row items-center justify-between gap-item">
      <StepButton icon="chevron.right" label="ماه قبل" onPress={() => onChange(addMonths(month, -1))} />
      <T size={17} w="bold">{monthLabel(month)}</T>
      <StepButton icon="chevron.left" label="ماه بعد" disabled={max != null && month >= max} onPress={() => onChange(addMonths(month, 1))} />
    </View>
  );
}

export function JalaliCalendar({ month, onMonth, renderDay, onDay }: { month: MonthKey; onMonth: (m: MonthKey) => void; onDay?: (d: DayKey) => void; renderDay: (d: DayKey) => { tone?: "accent" | "primary" | "bad" | "warn" | "muted"; selected?: boolean; dot?: boolean } }) {
  const days = daysOfMonth(month);
  const lead = weekdayOf(days[0]);
  const cells: (DayKey | null)[] = [...Array<null>(lead).fill(null), ...days];
  while (cells.length % 7) cells.push(null);
  const today = dayKeyOf(Date.now());
  const toneClass = { accent: "bg-accent/15", primary: "bg-primary/10", bad: "bg-destructive/10", warn: "bg-warn/15", muted: "bg-secondary" } as const;
  return (
    <View className="gap-item">
      <MonthSwitcher month={month} onChange={onMonth} />
      <View className="flex-row">
        {WEEKDAY_SHORT.map((d) => (
          <View key={d} className="flex-1 items-center">
            <T size={13} className="text-muted-foreground">{d}</T>
          </View>
        ))}
      </View>
      <View className="gap-inline">
        {Array.from({ length: cells.length / 7 }, (_, r) => (
          <View key={r} className="flex-row gap-inline">
            {cells.slice(r * 7, r * 7 + 7).map((d, i) => {
              if (!d) return <View key={i} className="min-h-[44px] flex-1" />;
              const info = renderDay(d);
              return (
                <Pressable key={d} accessibilityRole="button" accessibilityLabel={dayLabel(d)} disabled={!onDay} onPress={() => onDay?.(d)} className={cn("min-h-[44px] flex-1 items-center justify-center rounded-control active:opacity-60", info.tone && toneClass[info.tone], info.selected && "bg-primary", d === today && !info.selected && "border border-primary")}>
                  <T size={15} w={info.selected || d === today ? "bold" : "regular"} className={cn(info.selected && "text-primary-foreground")} style={{ fontVariant: ["tabular-nums"] }}>{fa(parts(d).jd)}</T>
                  {info.dot ? <View className={cn("h-[4px] w-[4px] rounded-full", info.selected ? "bg-primary-foreground" : "bg-primary")} /> : null}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

export function DaySwitcher({ day, onChange, max }: { day: DayKey; onChange: (d: DayKey) => void; max?: DayKey }) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(monthOf(day));
  return (
    <View className="flex-row items-center justify-between gap-item">
      <StepButton icon="chevron.right" label="روز قبل" onPress={() => onChange(addDays(day, -1))} />
      <Pressable accessibilityRole="button" accessibilityLabel="انتخاب تاریخ" onPress={() => { setMonth(monthOf(day)); setOpen(true); }} className="min-h-[44px] flex-1 flex-row items-center justify-center gap-stack rounded-control active:bg-secondary">
        <Icon name="calendar" size={18} />
        <T size={17} w="bold">{dayLabel(day)}</T>
      </Pressable>
      <StepButton icon="chevron.left" label="روز بعد" disabled={max != null && day >= max} onPress={() => onChange(addDays(day, 1))} />
      <Sheet visible={open} onClose={() => setOpen(false)} title="انتخاب تاریخ">
        <JalaliCalendar month={month} onMonth={setMonth} renderDay={(d) => ({ selected: d === day, tone: max != null && d > max ? "muted" : undefined })} onDay={(d) => { if (max == null || d <= max) { onChange(d); setOpen(false); } }} />
      </Sheet>
    </View>
  );
}

/** A day chosen from the Jalali calendar, as a form field. */
export function DayField({ label, day, onChange, max, min }: { label: string; day: DayKey; onChange: (d: DayKey) => void; max?: DayKey; min?: DayKey }) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(monthOf(day));
  const allowed = (d: DayKey) => (max == null || d <= max) && (min == null || d >= min);
  return (
    <View className="gap-inline">
      <T size={13} w="medium" className="px-inline text-muted-foreground">{label}</T>
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => { setMonth(monthOf(day)); setOpen(true); }} className="min-h-[52px] flex-row items-center justify-between rounded-control bg-input px-inset active:opacity-70">
        <T size={17}>{dayLabel(day)}</T>
        <Icon name="calendar" size={20} />
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)} title={label}>
        <JalaliCalendar month={month} onMonth={setMonth} renderDay={(d) => ({ selected: d === day, tone: allowed(d) ? undefined : "muted" })} onDay={(d) => { if (allowed(d)) { onChange(d); setOpen(false); } }} />
      </Sheet>
    </View>
  );
}

export function Empty({ icon, title, description, action }: { icon: SFSymbol; title: string; description?: string; action?: { label: string; onPress: () => void } }) {
  const c = useThemeColors();
  return (
    <View className="items-center gap-item px-margin py-pause">
      <Icon name={icon} size={40} color={c.primary} />
      <T size={17} w="bold" className="text-center">{title}</T>
      {description ? <T className="text-center text-muted-foreground">{description}</T> : null}
      {action ? <Btn label={action.label} onPress={action.onPress} className="mt-stack self-stretch" /> : null}
    </View>
  );
}

/** Label over a figure; used in the breakdowns so every number names itself. */
export function Figure({ label, value, tone, className }: { label: string; value: string; tone?: "accent" | "bad" | "warn"; className?: string } & ViewProps) {
  return (
    <View className={cn("min-w-[96px] flex-1 gap-[2px]", className)}>
      <T size={13} className="text-muted-foreground">{label}</T>
      <T size={22} w="bold" className={cn(tone === "accent" && "text-accent", tone === "bad" && "text-destructive", tone === "warn" && "text-warn")} style={{ fontVariant: ["tabular-nums"] }}>{value}</T>
    </View>
  );
}
