import { useEffect, useState } from "react";

import { ENROLL_POSES, enrollCheck, poseReached, type Pose } from "@/lib/face/enroll";
import { euclidean, matchFace } from "@/lib/face/match";
import { FACE_MODEL, capture, closeScanner, onFrame, startCamera, stopCamera } from "@/lib/face/service";
import { enrollFace, loadEnrolled } from "@/lib/repo";
import { getDB } from "@/lib/store";
import { impact as hapticImpact, success as hapticSuccess, tick as hapticTick } from "@/lib/haptics";
import { fa } from "@/lib/time";

import { CameraStage, Notice } from "./ScannerOverlay";
import { HINTS } from "./prompts";

const LABELS: Record<Pose, string> = { front: "مستقیم به دوربین نگاه کنید", side: "سر را کمی به یک طرف بچرخانید", other: "حالا سر را کمی به طرف دیگر بچرخانید" };
const TOTAL = ENROLL_POSES.length;
/** Samples of one person stay this close to the first one; anything farther is another face or a bad frame. */
const SAME_PERSON = 0.62;
const MAX_REJECTS = 5;
const MAX_MISSES = 4;

type Stage = { kind: "scan"; prompt: string; tone: "idle" | "good" | "warn"; step: number; busy: boolean } | { kind: "done" } | { kind: "fail"; title: string; body: string; retry: boolean };

/** Takes a few good samples of one employee's face and stores only their numeric templates, encrypted. */
export function EnrollFlow({ employeeId }: { employeeId: string }) {
  const employee = getDB().employees.find((e) => e.id === employeeId);
  const [stage, setStage] = useState<Stage>({ kind: "scan", prompt: HINTS.none, tone: "idle", step: 0, busy: false });
  const [round, setRound] = useState(0);

  useEffect(() => {
    const cfg = getDB().settings.face;
    const samples: number[][] = [];
    let photo: string | undefined;
    let baseYaw = 0;
    let side = 0;
    let steady = 0;
    let busy = false;
    let alive = true;
    let pauseUntil = 0;
    let stepSince = 0;
    let rejects = 0;
    let misses = 0;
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

    const take = async (forced: boolean) => {
      busy = true;
      show("در حال ثبت نمونه…", "good", true);
      const index = samples.length;
      const pose = ENROLL_POSES[index];
      const r = await capture(index === 0);
      if (!alive) return;
      if (!r.ok) {
        // No single clear face in the captured frame, or the phone took too long to answer.
        if (++misses >= MAX_MISSES) return fail("نمونه‌گیری انجام نشد", "چهره به‌روشنی دیده نشد. فقط یک نفر، در نور مناسب و نزدیک‌تر به دوربین، دوباره تلاش کنید.");
      } else if (index === 0) {
        const others = (await loadEnrolled()).filter((e) => e.employeeId !== employeeId);
        const m = matchFace(r.d, others, cfg.matchThreshold, 0);
        if (m.employeeId) {
          const name = getDB().employees.find((e) => e.id === m.employeeId)?.fullName ?? "کارمند دیگر";
          return fail("این چهره قبلاً ثبت شده است", `این چهره با الگوی «${name}» مطابقت دارد و برای کارمند دیگری قابل ثبت نیست.`, false);
        }
        photo = r.thumb;
        baseYaw = r.frame.yaw;
        samples.push(r.d);
      } else if (!forced && !poseReached(pose, r.frame.yaw - baseYaw, side, false)) {
        // The head moved between the prompt and the capture: wait for the pose again.
      } else if (euclidean(r.d, samples[0]) <= SAME_PERSON) {
        if (pose === "side") side = Math.sign(r.frame.yaw - baseYaw) || 1;
        samples.push(r.d);
      } else if (++rejects >= MAX_REJECTS) {
        return fail("نمونه‌ها یکسان نبودند", "چهره در نمونه‌ها به اندازه کافی شبیه نبود. در نور یکنواخت و بدون ماسک یا عینک آفتابی دوباره تلاش کنید.");
      }
      if (samples.length > index) {
        misses = 0;
        stepSince = 0;
        hapticTick();
        pauseUntil = Date.now() + 200;
      }
      steady = 0;
      busy = false;
      if (samples.length >= TOTAL) {
        stopCamera();
        try {
          await enrollFace(employeeId, samples, photo, FACE_MODEL);
          hapticSuccess();
          if (alive) setStage({ kind: "done" });
        } catch {
          fail("ثبت انجام نشد", "ذخیره الگوی چهره با خطا روبه‌رو شد. دوباره تلاش کنید.");
        }
      } else if (alive) show(LABELS[ENROLL_POSES[samples.length]], "idle");
    };

    const off = onFrame((f) => {
      if (!alive || busy || samples.length >= TOTAL || f.ts < pauseUntil) return;
      const index = samples.length;
      const pose = ENROLL_POSES[index];
      if (f.n !== 1) {
        steady = 0;
        return show(f.n > 1 ? HINTS.multi : index > 0 && pose !== "front" ? "کمتر بچرخانید تا چهره دیده شود" : HINTS.none, f.n > 1 ? "warn" : "idle");
      }
      if (!stepSince) stepSince = f.ts;
      const c = enrollCheck(pose, index, f, baseYaw, side, f.ts - stepSince, cfg);
      if (!c.take) {
        steady = 0;
        return c.hint === "pose" ? show(LABELS[pose], "idle") : show(HINTS[c.hint], "warn");
      }
      steady += 1;
      show(LABELS[pose], "good");
      if (steady >= 2 || c.forced) take(c.forced);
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
  return <CameraStage title={`ثبت چهره ${employee?.fullName ?? ""}`} prompt={stage.prompt} tone={stage.tone} steps={TOTAL} step={stage.step} busy={stage.busy} detail={`نمونه ${fa(Math.min(stage.step + 1, TOTAL))} از ${fa(TOTAL)} · در نور مناسب و بدون ماسک یا عینک آفتابی`} />;
}
