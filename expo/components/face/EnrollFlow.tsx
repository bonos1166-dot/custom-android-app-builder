import { useEffect, useState } from "react";

import { qualityHint, startLiveness, stepLiveness, type Frame, type LiveState } from "@/lib/face/liveness";
import { euclidean, matchFace } from "@/lib/face/match";
import { FACE_MODEL, capture, closeScanner, onFrame, startCamera, stopCamera } from "@/lib/face/service";
import { enrollFace, loadEnrolled } from "@/lib/repo";
import { getDB } from "@/lib/store";
import { impact as hapticImpact, success as hapticSuccess, tick as hapticTick } from "@/lib/haptics";
import { fa } from "@/lib/time";

import { CameraStage, Notice } from "./ScannerOverlay";
import { HINTS, livePrompt } from "./prompts";

type Pose = "front" | "side" | "other" | "near";
const STEPS: { pose: Pose; label: string }[] = [
  { pose: "front", label: "مستقیم به دوربین نگاه کنید" },
  { pose: "side", label: "سر را کمی به یک طرف بچرخانید" },
  { pose: "other", label: "حالا سر را کمی به طرف دیگر بچرخانید" },
  { pose: "front", label: "دوباره مستقیم نگاه کنید" },
  { pose: "near", label: "کمی نزدیک‌تر بیایید و مستقیم نگاه کنید" },
];
/** Samples of one person stay this close to the first one; anything farther is another face or a bad frame. */
const SAME_PERSON = 0.6;
const MAX_REJECTS = 5;

/** `side` is the direction of the first turn (+1 or −1), so the second turn is the opposite one. Turning both ways is also what shows a real head rather than a picture. */
function poseOk(pose: Pose, f: Frame, base: number, side: number, nearSize: number): boolean {
  const d = f.yaw - base;
  const turned = Math.abs(d) >= 0.05 && Math.abs(d) <= 0.32;
  if (pose === "side") return turned;
  if (pose === "other") return turned && Math.sign(d) === -side;
  return Math.abs(d) < 0.07 && (pose !== "near" || f.size >= nearSize);
}

type Stage = { kind: "scan"; prompt: string; tone: "idle" | "good" | "warn"; step: number; busy: boolean } | { kind: "done" } | { kind: "fail"; title: string; body: string; retry: boolean };

/** Takes several good samples of one employee's face and stores only their numeric templates, encrypted. */
export function EnrollFlow({ employeeId }: { employeeId: string }) {
  const employee = getDB().employees.find((e) => e.id === employeeId);
  const [stage, setStage] = useState<Stage>({ kind: "scan", prompt: HINTS.none, tone: "idle", step: 0, busy: false });
  const [round, setRound] = useState(0);

  useEffect(() => {
    const cfg = getDB().settings.face;
    // First a still, straight face: it gives the reference the turns are measured from.
    let live: LiveState = startLiveness([]);
    const samples: number[][] = [];
    let photo: string | undefined;
    let steady = 0;
    let busy = false;
    let alive = true;
    let pauseUntil = 0;
    let side = 0;
    let nearSize = 0;
    let rejects = 0;
    let shown = "";
    const show = (prompt: string, tone: "idle" | "good" | "warn", isBusy = false) => {
      const key = `${prompt}|${samples.length}|${isBusy}`;
      if (key === shown || !alive) return;
      shown = key;
      setStage({ kind: "scan", prompt, tone, step: samples.length, busy: isBusy });
    };
    const fail = (title: string, body: string, retry = true) => {
      stopCamera();
      hapticImpact();
      if (alive) setStage({ kind: "fail", title, body, retry });
    };

    const take = async () => {
      busy = true;
      show("در حال ثبت نمونه…", "good", true);
      const step = STEPS[samples.length];
      const r = await capture(samples.length === 0);
      if (!alive) return;
      // The head may have moved between the prompt and the capture: only a frame in the asked pose is kept.
      if (r.ok && poseOk(step.pose, r.frame, live.baseYaw, side, nearSize)) {
        if (samples.length === 0) {
          const others = (await loadEnrolled()).filter((e) => e.employeeId !== employeeId);
          const m = matchFace(r.d, others, cfg.matchThreshold, 0);
          if (m.employeeId) {
            const name = getDB().employees.find((e) => e.id === m.employeeId)?.fullName ?? "کارمند دیگر";
            return fail("این چهره قبلاً ثبت شده است", `این چهره با الگوی «${name}» مطابقت دارد و برای کارمند دیگری قابل ثبت نیست.`, false);
          }
          photo = r.thumb;
          nearSize = Math.min(0.75, Math.max(cfg.minFaceSize + 0.05, r.frame.size + 0.04));
          samples.push(r.d);
          hapticTick();
        } else if (euclidean(r.d, samples[0]) <= SAME_PERSON) {
          if (step.pose === "side") side = Math.sign(r.frame.yaw - live.baseYaw);
          samples.push(r.d);
          hapticTick();
        } else if (++rejects >= MAX_REJECTS) {
          return fail("نمونه‌ها یکسان نبودند", "چهره در نمونه‌ها به اندازه کافی شبیه نبود. در نور یکنواخت و بدون ماسک یا عینک آفتابی دوباره تلاش کنید.");
        }
        pauseUntil = Date.now() + 600;
      }
      steady = 0;
      busy = false;
      if (samples.length >= STEPS.length) {
        stopCamera();
        try {
          await enrollFace(employeeId, samples, photo, FACE_MODEL);
          hapticSuccess();
          if (alive) setStage({ kind: "done" });
        } catch {
          fail("ثبت انجام نشد", "ذخیره الگوی چهره با خطا روبه‌رو شد. دوباره تلاش کنید.");
        }
      }
    };

    const off = onFrame((f) => {
      if (!alive || busy || samples.length >= STEPS.length) return;
      if (live.phase !== "done") {
        live = stepLiveness(live, f, cfg);
        if (live.phase === "failed") live = startLiveness([]);
        if (live.phase !== "done") {
          const p = livePrompt(live);
          return show(p.prompt, p.tone);
        }
      }
      if (f.ts < pauseUntil) return;
      const step = STEPS[samples.length];
      const hint = qualityHint(f, cfg);
      // While the head is turned the face sits off-centre and looks smaller; only real obstacles stop a turn.
      const turning = step.pose === "side" || step.pose === "other";
      if (hint !== "hold" && !(turning && (hint === "center" || hint === "closer" || hint === "blur"))) {
        steady = 0;
        return show(hint === "none" && turning ? "کمتر بچرخانید تا چهره دیده شود" : HINTS[hint], hint === "none" ? "idle" : "warn");
      }
      if (!poseOk(step.pose, f, live.baseYaw, side, nearSize)) {
        steady = 0;
        return show(step.label, "idle");
      }
      steady += 1;
      show(step.label, "good");
      if (steady >= 2) take();
    });
    return () => {
      alive = false;
      off();
    };
  }, [employeeId, round]);

  useEffect(() => {
    if (stage.kind !== "done") return;
    const t = setTimeout(closeScanner, 3500);
    return () => clearTimeout(t);
  }, [stage.kind]);

  if (stage.kind === "done") return <Notice icon="checkmark.circle.fill" title="الگوی چهره ثبت شد" body={`${employee?.fullName ?? ""} از این پس می‌تواند با چهره خود تردد ثبت کند.`} />;
  if (stage.kind === "fail") {
    const retry = () => {
      setStage({ kind: "scan", prompt: HINTS.none, tone: "idle", step: 0, busy: false });
      startCamera();
      setRound((r) => r + 1);
    };
    return <Notice icon="exclamationmark.triangle" title={stage.title} body={stage.body} action={stage.retry ? { label: "تلاش دوباره", onPress: retry } : undefined} />;
  }
  return <CameraStage title={`ثبت چهره ${employee?.fullName ?? ""}`} prompt={stage.prompt} tone={stage.tone} steps={STEPS.length} step={stage.step} busy={stage.busy} detail={`نمونه ${fa(Math.min(stage.step + 1, STEPS.length))} از ${fa(STEPS.length)} · در نور مناسب و بدون ماسک یا عینک آفتابی`} />;
}
