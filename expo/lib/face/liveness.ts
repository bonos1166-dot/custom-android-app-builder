// The live-person check: a still face, then random movements that a photo cannot make. Pure reducer over camera frames.
import type { FaceSettings } from "../types";

/** One camera frame as the engine measures it. `yaw` is the nose's sideways offset over the face width (image coordinates, not mirrored). */
export type Frame = { n: number; size: number; cx: number; cy: number; ear: number; yaw: number; bright: number; sharp: number; ts: number; /** Time the engine spent on this frame, in ms. */ ms?: number };

/** `any` is the quick check: a blink or a small head turn to either side, whichever the person does first. */
export type Challenge = "blink" | "left" | "right" | "any";
export type Hint = "none" | "multi" | "closer" | "center" | "dark" | "bright" | "blur" | "straight" | "hold";

export type LiveState = {
  phase: "align" | "challenge" | "recenter" | "done" | "failed";
  hint: Hint;
  challenges: Challenge[];
  index: number;
  /** Frames in a row that pass the still-face checks. */
  steady: number;
  baseEar: number;
  baseYaw: number;
  earSamples: number[];
  challengeStart: number;
  eyesClosed: boolean;
  turned: number;
  lostSince: number | null;
  multiFrames: number;
  /** The head turn asked for instead when a blink cannot be seen (slow phone, glasses, narrow eyes). */
  fallback: Challenge;
  swapped: boolean;
  fail?: "timeout" | "multi" | "lost";
  passed: Challenge[];
};

export function pickChallenges(count: number, random: () => number = Math.random): Challenge[] {
  const turn: Challenge = random() < 0.5 ? "left" : "right";
  if (count <= 1) return ["any"];
  return random() < 0.5 ? ["blink", turn] : [turn, "blink"];
}

export function startLiveness(challenges: Challenge[], random: () => number = Math.random): LiveState {
  const fallback: Challenge = challenges.includes("left") ? "right" : challenges.includes("right") ? "left" : random() < 0.5 ? "left" : "right";
  return { phase: "align", hint: "none", challenges: [...challenges], fallback, swapped: false, index: 0, steady: 0, baseEar: 0, baseYaw: 0, earSamples: [], challengeStart: 0, eyesClosed: false, turned: 0, lostSince: null, multiFrames: 0, passed: [] };
}

const STEADY_FRAMES = 2;
/** A face a little off straight still starts the check: the camera is rarely exactly in front. */
export const STRAIGHT_LIMIT = 0.16;
/** How long a blink is waited for before a head turn is asked instead. */
export const BLINK_WAIT_MS = 3500;

/** A clear turn counts on the frame it is seen; a slight one must hold for two frames, so landmark jitter never passes. */
function turnSeen(frames: number, moved: number, turnDelta: number): boolean {
  return frames >= 2 || (frames >= 1 && moved >= turnDelta * 1.5);
}

export function qualityHint(f: Frame, cfg: FaceSettings): Hint {
  if (f.n === 0) return "none";
  if (f.n > 1) return "multi";
  if (f.size < cfg.minFaceSize) return "closer";
  if (Math.abs(f.cx - 0.5) > 0.27 || Math.abs(f.cy - 0.5) > 0.27) return "center";
  if (f.bright < cfg.minBrightness) return "dark";
  if (f.bright > cfg.maxBrightness) return "bright";
  if (f.sharp < cfg.minSharpness) return "blur";
  return "hold";
}


export function stepLiveness(prev: LiveState, f: Frame, cfg: FaceSettings): LiveState {
  if (prev.phase === "done" || prev.phase === "failed") return prev;
  const s: LiveState = { ...prev };
  // Two faces in view: nobody is identified while someone else is in the frame.
  if (f.n > 1) {
    s.multiFrames += 1;
    s.hint = "multi";
    s.steady = 0;
    if (s.phase !== "align" && s.multiFrames >= 3) return { ...s, phase: "failed", fail: "multi" };
    return s;
  }
  s.multiFrames = 0;
  if (f.n === 0) {
    s.steady = 0;
    s.hint = "none";
    if (s.phase !== "align") {
      s.lostSince = s.lostSince ?? f.ts;
      // The face left mid-check: the person in front may have changed, so the check starts over as a failure.
      if (f.ts - s.lostSince > 2500) return { ...s, phase: "failed", fail: "lost" };
    }
    return s;
  }
  s.lostSince = null;

  if (s.phase === "align") {
    const hint = qualityHint(f, cfg);
    if (hint !== "hold") return { ...s, hint, steady: 0, earSamples: [] };
    if (Math.abs(f.yaw) > STRAIGHT_LIMIT) return { ...s, hint: "straight", steady: 0, earSamples: [] };
    s.hint = "hold";
    s.steady += 1;
    s.earSamples = [...s.earSamples, f.ear];
    if (s.steady >= STEADY_FRAMES) {
      // Open eyes are the widest reading of the still moment.
      s.baseEar = Math.max(...s.earSamples);
      s.baseYaw = f.yaw;
      s.phase = s.challenges.length ? "challenge" : "done";
      s.challengeStart = f.ts;
      s.eyesClosed = false;
      s.turned = 0;
    }
    return s;
  }

  if (s.phase === "challenge") {
    if (f.ts - s.challengeStart > cfg.challengeSeconds * 1000) return { ...s, phase: "failed", fail: "timeout" };
    const c = s.challenges[s.index];
    let ok = false;
    let byTurn = c !== "blink";
    if (c === "any") {
      // Whichever natural movement comes first: a still picture makes neither.
      if (!s.eyesClosed && f.ear < s.baseEar * cfg.blinkRatio) s.eyesClosed = true;
      else if (s.eyesClosed && f.ear > s.baseEar * Math.min(0.95, cfg.blinkRatio + 0.08)) {
        ok = true;
        byTurn = false;
      } else if (!s.eyesClosed && f.ear > s.baseEar) s.baseEar = f.ear;
      const moved = Math.abs(f.yaw - s.baseYaw);
      s.turned = moved >= cfg.turnDelta ? s.turned + 1 : 0;
      if (turnSeen(s.turned, moved, cfg.turnDelta)) ok = true;
    } else if (c === "blink") {
      // Eyes must close and open again after the prompt; a printed face never does.
      if (!s.eyesClosed && f.ear < s.baseEar * cfg.blinkRatio) s.eyesClosed = true;
      else if (s.eyesClosed && f.ear > s.baseEar * Math.min(0.95, cfg.blinkRatio + 0.08)) ok = true;
      else if (!s.eyesClosed && f.ear > s.baseEar) s.baseEar = f.ear;
      if (!ok && !s.eyesClosed && f.ts - s.challengeStart > BLINK_WAIT_MS) {
        // No blink seen: the camera may be too slow to catch one. A head turn proves the same thing.
        s.challenges = s.challenges.map((x, i) => (i === s.index ? s.fallback : x));
        s.swapped = true;
        s.challengeStart = f.ts;
        s.turned = 0;
        return s;
      }
    } else {
      // A real nose moves sideways across the face when the head turns; a tilted flat picture keeps it centred.
      const delta = f.yaw - s.baseYaw;
      const turned = c === "left" ? delta >= cfg.turnDelta : delta <= -cfg.turnDelta;
      s.turned = turned ? s.turned + 1 : 0;
      ok = turnSeen(s.turned, Math.abs(delta), cfg.turnDelta);
    }
    if (ok) {
      s.passed = [...s.passed, c];
      s.index += 1;
      s.eyesClosed = false;
      s.turned = 0;
      s.challengeStart = f.ts;
      const next = s.challenges[s.index];
      // After a turn the head comes back before the next step; the last step goes straight to identification.
      if (!next) s.phase = "done";
      else if (byTurn) s.phase = "recenter";
    }
    return s;
  }

  // recenter
  if (f.ts - s.challengeStart > cfg.challengeSeconds * 1000) return { ...s, phase: "failed", fail: "timeout" };
  if (Math.abs(f.yaw - s.baseYaw) < 0.07) {
    s.challengeStart = f.ts;
    s.phase = s.index >= s.challenges.length ? "done" : "challenge";
  }
  return s;
}
