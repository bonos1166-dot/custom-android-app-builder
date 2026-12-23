// Which frames are taken as an employee's face samples. Pure, so the rules can be tested without a camera.
import type { FaceSettings } from "../types";
import { qualityHint, STRAIGHT_LIMIT, type Frame, type Hint } from "./liveness";

export type Pose = "front" | "side" | "other";
/** Two straight samples and one to each side: enough variety for daily use, short enough to finish in a few seconds. */
export const ENROLL_POSES: Pose[] = ["front", "side", "other", "front"];
/** A pose the camera cannot confirm is not waited for forever: after this long the next clear frame is taken as it is. */
export const POSE_WAIT_MS = 4500;
const TURN_MIN = 0.045;
const TURN_MAX = 0.34;

/** `delta` is the nose offset from the first straight sample; `side` is the direction of the first turn (0 before it). */
export function poseReached(pose: Pose, delta: number, side: number, first: boolean): boolean {
  if (pose === "front") return first ? true : Math.abs(delta) < 0.08;
  const turned = Math.abs(delta) >= TURN_MIN && Math.abs(delta) <= TURN_MAX;
  return pose === "side" ? turned : turned && Math.sign(delta) === -side;
}

export type EnrollCheck = { take: boolean; forced: boolean; hint: Hint | "pose" };

/**
 * Decides whether this frame is good enough to capture for the given step.
 * `waitedMs` is how long a usable face has been in view during this step.
 */
export function enrollCheck(pose: Pose, index: number, f: Frame, baseYaw: number, side: number, waitedMs: number, cfg: FaceSettings): EnrollCheck {
  const hint = qualityHint(f, cfg);
  const turning = pose !== "front";
  // While the head is turned the face sits off-centre and looks smaller; only real obstacles stop a turn.
  const blocked = hint !== "hold" && !(turning && (hint === "center" || hint === "closer" || hint === "blur"));
  if (blocked) return { take: false, forced: false, hint };
  const forced = waitedMs >= POSE_WAIT_MS;
  if (index === 0) {
    if (Math.abs(f.yaw) <= STRAIGHT_LIMIT || forced) return { take: true, forced, hint: "hold" };
    return { take: false, forced: false, hint: "straight" };
  }
  if (poseReached(pose, f.yaw - baseYaw, side, false)) return { take: true, forced: false, hint: "hold" };
  return forced ? { take: true, forced: true, hint: "hold" } : { take: false, forced: false, hint: "pose" };
}
