import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar, Icon, T } from "@/components/kit";
import { impact as hapticImpact, success as hapticSuccess, tick as hapticTick } from "@/lib/haptics";
import { pickChallenges, startLiveness, stepLiveness, type LiveState } from "@/lib/face/liveness";
import { euclidean, isClearMatch, matchFace } from "@/lib/face/match";
import { capture, closeScanner, onFrame, startCamera, stopCamera, type CaptureResult } from "@/lib/face/service";
import { loadEnrolled, logAttempt, recordPunch, type PunchResult } from "@/lib/repo";
import { getDB } from "@/lib/store";
import { palette } from "@/lib/theme";
import { clock, dayKeyOf, dayLabel, fa, hoursText } from "@/lib/time";

import { CameraStage, LampButton, Notice } from "./ScannerOverlay";
import { livePrompt } from "./prompts";

const k = palette.light;

type Failure = "unknown" | "liveness" | "empty" | "duplicate" | "clock" | "inactive";
type View_ = { kind: "scan"; prompt: string; tone: "idle" | "good" | "warn"; step: number; busy: boolean } | { kind: "done"; result: Extract<PunchResult, { ok: true }>; confidence: number } | { kind: "fail"; reason: Failure; waitSec?: number };

const FAIL_TEXT: Record<Failure, { title: string; body?: string }> = {
  unknown: { title: "چهره شناسایی نشد.", body: "لطفاً مقابل دوربین قرار بگیرید." },
  liveness: { title: "احراز هویت تأیید نشد.", body: "حرکت خواسته‌شده دیده نشد. در نور مناسب، روبه‌روی دوربین دوباره تلاش کنید." },
  empty: { title: "هنوز چهره‌ای ثبت نشده است.", body: "مدیر باید ابتدا چهره کارکنان را در پنل مدیریت ثبت کند." },
  duplicate: { title: "تردد شما لحظاتی پیش ثبت شده است." },
  clock: { title: "ساعت گوشی تغییر کرده است.", body: "تا بررسی مدیر، ثبت تردد امکان‌پذیر نیست." },
  inactive: { title: "این کارمند غیرفعال است.", body: "ثبت تردد امکان‌پذیر نیست." },
};

export function PunchFlow() {
  const [view, setView] = useState<View_>({ kind: "scan", prompt: "مقابل دوربین قرار بگیرید", tone: "idle", step: 0, busy: false });
  const [round, setRound] = useState(0);
  const settings = getDB().settings;
  const total = settings.face.livenessEnabled ? settings.face.challenges : 0;

  useEffect(() => {
    const cfg = getDB().settings.face;
    let live: LiveState = startLiveness(cfg.livenessEnabled ? pickChallenges(cfg.challenges) : []);
    let first: Promise<CaptureResult> | null = null;
    let finishing = false;
    // False once the face left the frame, someone else came in, or the face jumped: the still frame then no longer vouches for who moved.
    let unbroken = true;
    let lastCx = -1;
    let lastCy = -1;
    let alive = true;
    let lastFace = Date.now();
    let shown = "";
    let step = 0;

    const fail = (reason: Failure, waitSec?: number) => {
      if (!alive) return;
      stopCamera();
      hapticImpact();
      setView({ kind: "fail", reason, waitSec });
    };

    const finish = async () => {
      const enrolled = await loadEnrolled();
      if (enrolled.length === 0) return fail("empty");
      const a = await first;
      const strict = (d: number[]) => matchFace(d, enrolled, cfg.matchThreshold, cfg.margin);
      const accept = async (employeeId: string, distance: number, confidence: number) => {
        const result = await recordPunch(employeeId, { distance, confidence, liveness: live.passed });
        if (!alive) return;
        if (!result.ok) return fail(result.reason, result.waitSec);
        stopCamera();
        hapticSuccess();
        setView({ kind: "done", result, confidence });
      };
      // A clear match on the still frame, with the same face in view the whole time, needs no second look.
      const quick = a?.ok ? strict(a.d) : null;
      if (quick?.employeeId && unbroken && isClearMatch(quick, cfg.matchThreshold, cfg.margin)) return accept(quick.employeeId, quick.distance, quick.confidence);
      let b = await capture();
      if (!b.ok) b = await capture();
      if (!b.ok) {
        await logAttempt({ result: "unknown" });
        return fail("unknown");
      }
      // After a movement the head may still be a little turned, so that frame only has to be the same person, not a perfect match.
      const loose = (d: number[]) => matchFace(d, enrolled, cfg.matchThreshold + 0.08, 0);
      let ma = a?.ok ? strict(a.d) : strict(b.d);
      let other = a?.ok ? loose(b.d) : ma;
      if (a?.ok && !ma.employeeId) {
        // The still frame was a poor one: the frame after the movement may identify, with the still one as the looser check.
        ma = strict(b.d);
        other = loose(a.d);
      }
      // The same enrolled person must be in front of the camera before and after the movement check.
      const same = ma.employeeId != null && ma.employeeId === other.employeeId && (!a?.ok || euclidean(a.d, b.d) <= cfg.matchThreshold + 0.1);
      if (!same || !ma.employeeId) {
        await logAttempt({ result: "unknown", distance: ma.distance });
        return fail("unknown");
      }
      return accept(ma.employeeId, ma.distance, ma.confidence);
    };

    const off = onFrame((f) => {
      if (!alive || finishing) return;
      if (f.n > 0) lastFace = f.ts;
      // Nobody in front of the clock: go back to it instead of keeping the camera on.
      else if (f.ts - lastFace > 30_000) return closeScanner();
      const before = live.phase;
      live = stepLiveness(live, f, cfg);
      if (before === "align" && live.phase !== "align") first = capture();
      else if (first) {
        if (f.n !== 1 || (lastCx >= 0 && Math.hypot(f.cx - lastCx, f.cy - lastCy) > 0.22)) unbroken = false;
      }
      if (f.n === 1) {
        lastCx = f.cx;
        lastCy = f.cy;
      }
      if (live.phase === "failed") {
        finishing = true;
        logAttempt({ result: live.fail === "multi" ? "multi" : live.fail === "timeout" ? "timeout" : "liveness" });
        return fail("liveness");
      }
      if (live.phase === "done") {
        finishing = true;
        setView({ kind: "scan", prompt: "در حال شناسایی…", tone: "good", step: live.index, busy: true });
        finish().catch(() => fail("unknown"));
        return;
      }
      const p = livePrompt(live);
      const key = `${p.prompt}|${live.index}`;
      if (key !== shown) {
        // Each passed movement is felt, so the person knows to go on without reading.
        if (live.index > step) hapticTick();
        step = live.index;
        shown = key;
        setView({ kind: "scan", prompt: p.prompt, tone: p.tone, step: live.index, busy: false });
      }
    });
    return () => {
      alive = false;
      off();
    };
  }, [round]);

  // The clock takes its place back on its own.
  const settled = view.kind !== "scan";
  useEffect(() => {
    if (!settled) return;
    const t = setTimeout(closeScanner, (view.kind === "done" ? getDB().settings.resultSeconds : 10) * 1000);
    return () => clearTimeout(t);
  }, [settled, view.kind]);

  if (view.kind === "scan") return <CameraStage title="ثبت تردد" prompt={view.prompt} tone={view.tone} steps={total || undefined} step={view.step} busy={view.busy} />;
  if (view.kind === "fail") {
    const text = FAIL_TEXT[view.reason];
    return (
      <Notice
        icon={view.reason === "duplicate" ? "clock" : "exclamationmark.triangle"}
        title={text.title}
        body={view.reason === "duplicate" && view.waitSec ? `${fa(view.waitSec)} ثانیه دیگر دوباره می‌توانید ثبت کنید.` : text.body}
        action={view.reason === "unknown" || view.reason === "liveness" ? { label: "تلاش دوباره", onPress: () => { setView({ kind: "scan", prompt: "مقابل دوربین قرار بگیرید", tone: "idle", step: 0, busy: false }); startCamera(); setRound((r) => r + 1); } } : undefined}
      />
    );
  }
  return <Accepted result={view.result} confidence={view.confidence} />;
}

function Accepted({ result, confidence }: { result: Extract<PunchResult, { ok: true }>; confidence: number }) {
  const insets = useSafeAreaInsets();
  const isIn = result.type === "in";
  const notes = [
    result.flags.includes("off_day") ? "این روز در تقویم کاری تعطیل است؛ برای مدیر علامت‌گذاری شد." : null,
    result.flags.includes("outside_hours") ? "خارج از ساعت کاری ثبت شد؛ برای مدیر علامت‌گذاری شد." : null,
  ].filter(Boolean);
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: k.kiosk, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 20 }]} className="px-margin">
      <View className="flex-1 items-center justify-center gap-inset">
        <View className="rounded-full p-[5px]" style={{ backgroundColor: k.lamp }}>
          <Avatar employee={result.employee} size={132} />
        </View>
        <T size={28} w="heavy" className="text-center text-kiosk-text">{result.employee.fullName}</T>
        <View className="flex-row items-center gap-stack">
          <Icon name="checkmark.circle.fill" size={28} color={k.lamp} />
          <T size={22} w="bold" className="text-center" style={{ color: k.lamp }}>{isIn ? "ورود شما با موفقیت ثبت شد." : "خروج شما با موفقیت ثبت شد."}</T>
        </View>
        <View className="mt-item w-full gap-item rounded-card p-inset" style={{ backgroundColor: k.kioskSoft }}>
          <Line label={isIn ? "ساعت ورود" : "ساعت خروج"} value={clock(result.at, true)} big />
          <Line label="تاریخ" value={dayLabel(dayKeyOf(result.at))} />
          {!isIn && result.workedMin != null ? <Line label="مدت حضور" value={hoursText(result.workedMin)} /> : null}
          <Line label="سطح اطمینان شناسایی" value={`${fa(confidence)}٪`} />
        </View>
        {notes.map((n) => (
          <T key={n} size={15} className="text-center text-kiosk-dim">{n}</T>
        ))}
      </View>
      <LampButton label="بازگشت" onPress={closeScanner} />
    </View>
  );
}

function Line({ label, value, big }: { label: string; value: string; big?: boolean }) {
  return (
    <View className="flex-row items-center justify-between gap-item">
      <T size={15} className="text-kiosk-dim">{label}</T>
      <T size={big ? 28 : 17} w="bold" className="text-kiosk-text" style={{ fontVariant: ["tabular-nums"] }}>{value}</T>
    </View>
  );
}
