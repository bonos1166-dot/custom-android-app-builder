// The face scanner: one full-screen layer over the app, used to clock in and out, to enrol a face and to test recognition.
import { Camera } from "expo-camera";
import { useKeepAwake } from "expo-keep-awake";
import { StatusBar } from "expo-status-bar";
import { type ReactNode, useEffect, useState } from "react";
import { ActivityIndicator, BackHandler, Linking, Platform, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, Ellipse, Mask, Rect } from "react-native-svg";

import { Btn, Icon, T } from "@/components/kit";
import { closeScanner, startCamera, stopCamera, useFace, type ScannerRequest } from "@/lib/face/service";
import { palette } from "@/lib/theme";

import { EngineHost } from "./EngineHost";
import { EnrollFlow } from "./EnrollFlow";
import { PunchFlow } from "./PunchFlow";
import { TestFlow } from "./TestFlow";

const k = palette.light;

export function ScannerOverlay() {
  const face = useFace();
  const open = face.scanner != null;
  return (
    <View
      pointerEvents={open ? "auto" : "none"}
      // Closed, the engine stays alive in a corner pixel so the next scan starts at once.
      style={open ? [StyleSheet.absoluteFill, styles.open] : styles.closed}
    >
      <View style={StyleSheet.absoluteFill}>
        <EngineHost />
      </View>
      {face.scanner ? <ScannerBody key={JSON.stringify(face.scanner)} request={face.scanner} /> : null}
    </View>
  );
}

type Permission = "checking" | "granted" | "ask" | "denied";

function ScannerBody({ request }: { request: ScannerRequest }) {
  useKeepAwake();
  const face = useFace();
  const [permission, setPermission] = useState<Permission>(Platform.OS === "web" ? "granted" : "checking");

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      closeScanner();
      return true;
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (Platform.OS === "web") return;
    Camera.getCameraPermissionsAsync()
      .then((p) => setPermission(p.granted ? "granted" : p.canAskAgain ? "ask" : "denied"))
      .catch(() => setPermission("ask"));
  }, []);

  const ready = permission === "granted" && face.engine === "ready";
  useEffect(() => {
    if (ready) startCamera();
    return () => stopCamera();
  }, [ready]);

  if (permission === "ask" || permission === "denied") {
    return (
      <Notice
        icon="camera"
        title="دسترسی به دوربین"
        body={permission === "ask" ? "برای شناسایی چهره، دوربین جلوی گوشی لازم است. تصویر شما از گوشی خارج نمی‌شود." : "دسترسی دوربین برای این برنامه بسته است. آن را از تنظیمات گوشی فعال کنید."}
        action={
          permission === "ask"
            ? { label: "ادامه", onPress: () => Camera.requestCameraPermissionsAsync().then((p) => setPermission(p.granted ? "granted" : p.canAskAgain ? "ask" : "denied")) }
            : { label: "باز کردن تنظیمات", onPress: () => Linking.openSettings() }
        }
      />
    );
  }
  if (face.engine === "error") return <Notice icon="exclamationmark.triangle" title="موتور تشخیص چهره آماده نیست" body={face.engineError ?? "برنامه را ببندید و دوباره باز کنید."} />;
  if (face.camera === "error") {
    return <Notice icon="camera" title="دوربین در دسترس نیست" body="دوربین جلو باز نشد. دسترسی دوربین را بررسی کنید و دوباره تلاش کنید." action={{ label: "تلاش دوباره", onPress: startCamera }} />;
  }
  if (request.mode === "punch") return <PunchFlow />;
  if (request.mode === "enroll") return <EnrollFlow employeeId={request.employeeId} />;
  return <TestFlow />;
}

/** Top bar of every scanner view: what this is, and the way out. */
export function ScannerBar({ title }: { title: string }) {
  const insets = useSafeAreaInsets();
  return (
    <View className="flex-row items-center justify-between px-inset" style={{ paddingTop: insets.top + 8 }}>
      <T size={17} w="bold" className="flex-1 text-kiosk-text">{title}</T>
      <Pressable accessibilityRole="button" accessibilityLabel="بستن" onPress={closeScanner} className="h-[48px] w-[48px] items-center justify-center rounded-full bg-white/15 active:bg-white/25">
        <Icon name="xmark" size={22} color={k.kioskText} />
      </Pressable>
    </View>
  );
}

export function Notice({ icon, title, body, action, children }: { icon: Parameters<typeof Icon>[0]["name"]; title: string; body?: string; action?: { label: string; onPress: () => void }; children?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[StyleSheet.absoluteFill, styles.solid]}>
      <StatusBar style="light" />
      <ScannerBar title="" />
      <View className="flex-1 items-center justify-center gap-inset px-group">
        <Icon name={icon} size={56} color={k.kioskDim} />
        <T size={22} w="bold" className="text-center text-kiosk-text">{title}</T>
        {body ? <T size={17} className="text-center text-kiosk-dim">{body}</T> : null}
        {children}
      </View>
      <View className="gap-item px-margin" style={{ paddingBottom: insets.bottom + 20 }}>
        {action ? <LampButton label={action.label} onPress={action.onPress} /> : null}
        <Pressable accessibilityRole="button" onPress={closeScanner} className="min-h-[52px] items-center justify-center rounded-control active:bg-white/10">
          <T size={17} w="medium" className="text-kiosk-dim">بازگشت</T>
        </Pressable>
      </View>
    </View>
  );
}

/** The green "accepted" lamp of the punch clock, as the scanner's one filled button. */
export function LampButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="min-h-[56px] items-center justify-center rounded-control active:opacity-85" style={{ backgroundColor: k.lamp }}>
      <T size={17} w="bold" style={{ color: k.kiosk }}>{label}</T>
    </Pressable>
  );
}

/** Camera view with the face guide cut out of a navy scrim, and the prompt beneath it. */
export function CameraStage({ title, prompt, detail, tone, steps, step, busy, children }: { title: string; prompt: string; detail?: string; tone: "idle" | "good" | "warn"; steps?: number; step?: number; busy?: boolean; children?: ReactNode }) {
  const face = useFace();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const ow = Math.min(width * 0.7, 300);
  const oh = ow * 1.3;
  const cy = Math.max(insets.top + 80 + oh / 2, height * 0.38);
  const ring = tone === "good" ? k.lamp : tone === "warn" ? "#f0b84a" : "#ffffff";
  const cameraOn = face.camera === "on";
  return (
    <View style={StyleSheet.absoluteFill}>
      <StatusBar style="light" />
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <Mask id="hole">
            <Rect width={width} height={height} fill="#fff" />
            <Ellipse cx={width / 2} cy={cy} rx={ow / 2} ry={oh / 2} fill="#000" />
          </Mask>
        </Defs>
        <Rect width={width} height={height} fill={k.kiosk} fillOpacity={cameraOn ? 0.86 : 1} mask="url(#hole)" />
        {cameraOn ? null : <Ellipse cx={width / 2} cy={cy} rx={ow / 2} ry={oh / 2} fill={k.kioskSoft} />}
        <Ellipse cx={width / 2} cy={cy} rx={ow / 2} ry={oh / 2} fill="none" stroke={ring} strokeOpacity={tone === "idle" ? 0.5 : 1} strokeWidth={tone === "idle" ? 2 : 4} />
      </Svg>
      <ScannerBar title={title} />
      {cameraOn ? null : (
        <View className="absolute items-center justify-center gap-stack" style={{ top: cy - 40, left: 0, right: 0, height: 80 }}>
          <ActivityIndicator color={k.kioskText} />
          <T size={15} className="text-kiosk-dim">{face.engine === "loading" ? "آماده‌سازی موتور تشخیص چهره…" : "روشن کردن دوربین…"}</T>
        </View>
      )}
      <View className="absolute left-0 right-0 items-center gap-stack px-margin" style={{ top: cy + oh / 2 + 20, bottom: insets.bottom + 16 }}>
        {steps ? (
          <View className="flex-row gap-stack" accessibilityLabel={`مرحله ${(step ?? 0) + 1} از ${steps}`}>
            {Array.from({ length: steps }, (_, i) => (
              <View key={i} className="h-[6px] w-[28px] rounded-full" style={{ backgroundColor: i < (step ?? 0) ? k.lamp : i === step ? "#ffffff" : "#ffffff40" }} />
            ))}
          </View>
        ) : null}
        <View className="flex-row items-center gap-stack">
          {busy ? <ActivityIndicator color={k.kioskText} /> : null}
          <T size={22} w="bold" className="text-center text-kiosk-text" accessibilityLiveRegion="polite">{prompt}</T>
        </View>
        {detail ? <T size={15} className="text-center text-kiosk-dim">{detail}</T> : null}
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  open: { backgroundColor: k.kiosk, direction: "rtl" },
  closed: { position: "absolute", left: 0, top: 0, width: 2, height: 2, opacity: 0.01, overflow: "hidden" },
  solid: { backgroundColor: k.kiosk },
});
