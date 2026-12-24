// Compares one face embedding with the enrolled staff. Pure.
export type Enrolled = { employeeId: string; samples: number[][] };
export type MatchResult = { employeeId: string | null; distance: number; second: number; confidence: number; reason?: "far" | "ambiguous" | "empty" };

export function euclidean(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return Math.sqrt(s);
}

/** Distance to a person: the mean of their two closest samples, so one lucky sample cannot carry a match. */
export function distanceTo(desc: ArrayLike<number>, samples: number[][]): number {
  const d = samples.map((s) => euclidean(desc, s)).sort((x, y) => x - y);
  if (d.length === 0) return Infinity;
  return d.length === 1 ? d[0] : (d[0] + d[1]) / 2;
}

export function confidenceOf(distance: number, threshold: number): number {
  return Math.max(0, Math.min(100, Math.round(100 * (1 - distance / (2 * threshold)))));
}

/**
 * A match clear enough to accept from one frame: well inside the threshold and well apart from the next person.
 * Anything closer to the limits is checked again on a second frame.
 */
export function isClearMatch(m: MatchResult, threshold: number, margin: number): boolean {
  return m.employeeId != null && m.distance <= threshold - 0.05 && m.second - m.distance >= margin + 0.04;
}

export function matchFace(desc: ArrayLike<number>, enrolled: Enrolled[], threshold: number, margin: number): MatchResult {
  const ranked = enrolled.map((e) => ({ id: e.employeeId, d: distanceTo(desc, e.samples) })).sort((a, b) => a.d - b.d);
  if (ranked.length === 0) return { employeeId: null, distance: Infinity, second: Infinity, confidence: 0, reason: "empty" };
  const best = ranked[0];
  const second = ranked[1]?.d ?? Infinity;
  const confidence = confidenceOf(best.d, threshold);
  if (best.d > threshold) return { employeeId: null, distance: best.d, second, confidence, reason: "far" };
  if (second - best.d < margin) return { employeeId: null, distance: best.d, second, confidence, reason: "ambiguous" };
  return { employeeId: best.id, distance: best.d, second, confidence };
}
