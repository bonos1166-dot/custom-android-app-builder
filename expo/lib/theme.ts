import { DarkTheme, DefaultTheme, type Theme } from "expo-router";
import { colorScheme, useColorScheme } from "nativewind";
import { type ColorValue, DynamicColorIOS, Platform, StyleSheet } from "react-native";

export { innerRadius, radius } from "./radius";

// Spacing steps in pt; the same names as the Tailwind spacing tokens.
export const space = { inline: 4, stack: 8, item: 12, inset: 16, margin: 20, group: 32, pause: 48, hero: 96 } as const;

// One device pixel: the width of every separator line (`border-hairline`, `h-hairline` in classes).
export const hairline = StyleSheet.hairlineWidth;

// Hex mirror of the RGB channels in global.css — change a token in both places.
// The app's idea: a wall punch clock and its time card — navy enamel, cool grey paper, the green "accepted" lamp.
export const palette = {
  light: {
    background: "#f3f5f9",
    foreground: "#0f1b3d",
    card: "#ffffff",
    cardForeground: "#0f1b3d",
    primary: "#1b2f6b",
    primaryForeground: "#ffffff",
    secondary: "#e6eaf1",
    secondaryForeground: "#0f1b3d",
    muted: "#e6eaf1",
    mutedForeground: "#525c76",
    destructive: "#b4232c",
    destructiveForeground: "#ffffff",
    border: "#dde2eb",
    input: "#e9edf3",
    accent: "#187a50",
    accentForeground: "#ffffff",
    warn: "#925e0c",
    kiosk: "#091842",
    kioskSoft: "#162a64",
    kioskText: "#ffffff",
    kioskDim: "#aebbde",
    lamp: "#4fd39a",
  },
  dark: {
    background: "#0a1020",
    foreground: "#eef2fa",
    card: "#131b31",
    cardForeground: "#eef2fa",
    primary: "#8fb0ff",
    primaryForeground: "#0a1020",
    secondary: "#1c2640",
    secondaryForeground: "#eef2fa",
    muted: "#1c2640",
    mutedForeground: "#9aa6c0",
    destructive: "#ff7878",
    destructiveForeground: "#0a1020",
    border: "#26314d",
    input: "#1c2640",
    accent: "#54c894",
    accentForeground: "#081c14",
    warn: "#f0b84a",
    kiosk: "#091842",
    kioskSoft: "#162a64",
    kioskText: "#ffffff",
    kioskDim: "#aebbde",
    lamp: "#4fd39a",
  },
} as const;

/** Vazirmatn carries every label; the weight is chosen by family name because React Native has no synthetic weights for it. */
export const font = { regular: "Vazirmatn_400Regular", medium: "Vazirmatn_500Medium", bold: "Vazirmatn_700Bold", heavy: "Vazirmatn_800ExtraBold" } as const;

export type ColorScheme = keyof typeof palette;
export type ThemeColors = { [K in keyof (typeof palette)["light"]]: string };

// NativeWind's store is what `dark:` utilities read, so hook colors and utilities cannot disagree.
export function useAppColorScheme(): ColorScheme {
  return useColorScheme().colorScheme === "dark" ? "dark" : "light";
}

export function useThemeColors(): ThemeColors {
  return palette[useAppColorScheme()];
}

/**
 * A color with a light and a dark value, for style props on every platform (`DynamicColorIOS` throws on Android).
 *
 * iOS swaps it natively when the appearance changes. Android and web return the value for the scheme at the time
 * of the call, so call it while rendering a component that re-renders on a scheme change (one using `useThemeColors`).
 */
export function dynamicColor(light: string, dark: string): ColorValue {
  if (Platform.OS === "ios") return DynamicColorIOS({ light, dark });
  return colorScheme.get() === "dark" ? dark : light;
}

function navigationTheme(scheme: ColorScheme, base: Theme): Theme {
  const colors = palette[scheme];
  return {
    ...base,
    colors: {
      primary: colors.primary,
      background: colors.background,
      card: colors.card,
      text: colors.foreground,
      border: colors.border,
      notification: colors.destructive,
    },
  };
}

export const navigationThemes: Record<ColorScheme, Theme> = {
  light: navigationTheme("light", DefaultTheme),
  dark: navigationTheme("dark", DarkTheme),
};
