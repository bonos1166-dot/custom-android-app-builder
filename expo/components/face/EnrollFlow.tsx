import { useEffect, useState } from "react";

import { qualityHint, startLiveness, stepLiveness, type Frame, type LiveState } from "@/lib/face/liveness";
import { euclidean, matchFace } from "@/lib/face/match";
import { FACE_MODEL, capture, closeScanner, onFrame, stopCamera } from "@/lib/face/service";
import { enrollFace, loadEnrolled } from "@/lib/repo";
import { getDB } from "@/lib/store";
import { fa } from "@/lib/time";

import { CameraStage, Notice } from "./ScannerOverlay";
import { HINTS, livePrompt } from "./prompts";

type Pose = "front" | "left" | "right";
const STEPS: { pose: Pose; label: string }[] = [
  { pose: "front", label: "مستقیم به دوربین نگاه کنید" },
  { pose: "left", label: "سر را کمی به چپ بچرخانید" },
  { pose: "right", label: "سر را کمی به راست بچرخانید" },
  { pose: "front", label: "دوباره مستقیم نگاه کنید" },
  { pose: "front", label: "کمی نزدیک‌تر بیایید و مستقیم نگاه کنید" },
];

function poseOk(pose: Pose, f: Frame, base: number): boolean {
  const d = f.yaw - base;
  if (pose === "front") return Math.abs(d) < 0.05;
  return pose === "left" ? d > 0.06 && d < 0.22 : d < -0.06 && d > -0.22;
}

type Stage = { kind: "scan"; prompt: string; tone: "idle" | "good" | "warn"; step: number; busy: boolean } | { kind: "done" } | { kind: "fail"; title: string; body: string };

/** Takes several good samples of one employee's face and stores only their numeric templates, encrypted. */
export function EnrollFlow({ employeeId }: { employeeId: string }) {
  const employee = getDB().employees.find((e) => e.id === employeeId);
  const [stage, setStage] = useState<Stage>({ kind: "scan", prompt: HINTS.none, tone: "idle", step: 0, busy: false });

  useEffect(() => {
    const cfg = getDB().settings.face;
    // A blink first: the template is taken from a person, not from a picture of one.
    let live: LiveState = startLiveness(["blink"]);
    const samples: number[][] = [];
    let photo: string | undefined;
    let steady = 0;
    let busy = false;
    let alive = true;
    let pauseUntil = 0;
    let shown = "";
    const show = (prompt: string, tone: "idle" | "good" | "warn", isBusy = false) => {
      const key = `${prompt}|${samples.length}|${isBusy}`;
      if (key === shown || !alive) return;
      shown = key;
      setStage({ kind: "scan", prompt, tone, step: samples.length, busy: isBusy });
    };
    const fail = (title: string, body: string) => {
      stopCamera();
      if (alive) setStage({ kind: "fail", title, body });
    };

    const take = async () => {
      busy = true;
      show("در حال ثبت نمونه…", "good", true);
      const r = await capture(samples.length === 0);
      if (!alive) return;
      if (r.ok) {
        if (samples.length === 0) {
          const others = (await loadEnrolled()).filter((e) => e.employeeId !== employeeId);
          const m = matchFace(r.d, others, cfg.matchThreshold, 0);
          if (m.employeeId) {
            const name = getDB().employees.find((e) => e.id === m.employeeId)?.fullName ?? "کارمند دیگر";
            return fail("این چهره قبلاً ثبت شده است", `این چهره با الگوی «${name}» مطابقت دارد و برای کارمند دیگری قابل ثبت نیست.`);
          }
          photo = r.thumb;
          samples.push(r.d);
        } else if (euclidean(r.d, samples[0]) <= 0.55) samples.push(r.d);
        // A sample that does not look like the first one is dropped and taken again.
        pauseUntil = Date.now() + 700;
      }
      steady = 0;
      busy = false;
      if (samples.length >= STEPS.length) {
        stopCamera();
        try {
          await enrollFace(employeeId, samples, photo, FACE_MODEL);
          if (alive) setStage({ kind: "done" });
        } catch {
          fail("ثبت انجام نشد", "ذخیره الگوی چهره با خطا روبه‌رو شد. دوباره تلاش کنید.");
        }
      }
    };

    const off = onFrame((f) => {
      if (!alive || busy || samples.length >= STEPS.length) return;
      if (live.phase !== "done") {
        live = stepLiveness(live, f, { ...cfg, challengeSeconds: 20 });
        if (live.phase === "failed") live = startLiveness(["blink"]);
        const p = livePrompt(live);
        return show(live.phase === "done" ? STEPS[0].label : p.prompt, p.tone);
      }
      if (f.ts < pauseUntil) return;
      const hint = qualityHint(f, cfg);
      const step = STEPS[samples.length];
      if (hint !== "hold") {
        steady = 0;
        return show(HINTS[hint], hint === "none" ? "idle" : "warn");
      }
      if (!poseOk(step.pose, f, live.baseYaw) || (samples.length === 4 && f.size < cfg.minFaceSize + 0.06)) {
        steady = 0;
        return show(step.label, "idle");
      }
      steady += 1;
      show(step.label, "good");
      if (steady >= 3) take();
    });
    return () => {
      alive = false;
      off();
    };
  }, [employeeId]);

  useEffect(() => {
    if (stage.kind !== "done") return;
    const t = setTimeout(closeScanner, 3500);
    return () => clearTimeout(t);
  }, [stage.kind]);

  if (stage.kind === "done") return <Notice icon="checkmark.circle.fill" title="الگوی چهره ثبت شد" body={`${employee?.fullName ?? ""} از این پس می‌تواند با چهره خود تردد ثبت کند.`} />;
  if (stage.kind === "fail") return <Notice icon="exclamationmark.triangle" title={stage.title} body={stage.body} />;
  return <CameraStage title={`ثبت چهره ${employee?.fullName ?? ""}`} prompt={stage.prompt} tone={stage.tone} steps={STEPS.length} step={stage.step} busy={stage.busy} detail={`نمونه ${fa(Math.min(stage.step + 1, STEPS.length))} از ${fa(STEPS.length)} · در نور مناسب و بدون ماسک یا عینک آفتابی`} />;
}
