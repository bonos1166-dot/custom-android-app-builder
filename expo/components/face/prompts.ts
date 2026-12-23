import type { Challenge, Hint, LiveState } from "@/lib/face/liveness";

export const HINTS: Record<Hint, string> = {
  none: "مقابل دوربین قرار بگیرید",
  multi: "فقط یک نفر مقابل دوربین باشد",
  closer: "نزدیک‌تر بیایید",
  center: "صورت خود را در وسط کادر قرار دهید",
  dark: "نور محیط کم است",
  bright: "نور بیش از حد است",
  blur: "بی‌حرکت بمانید",
  straight: "مستقیم به دوربین نگاه کنید",
  hold: "بی‌حرکت بمانید…",
};
export const CHALLENGES: Record<Challenge, string> = {
  blink: "پلک بزنید",
  left: "سر خود را به چپ بچرخانید",
  right: "سر خود را به راست بچرخانید",
  any: "پلک بزنید یا سر را کمی بچرخانید",
};

export function livePrompt(s: LiveState): { prompt: string; tone: "idle" | "good" | "warn" } {
  if (s.phase === "align") return { prompt: HINTS[s.hint], tone: s.hint === "hold" ? "good" : s.hint === "none" ? "idle" : "warn" };
  if (s.phase === "challenge") return { prompt: CHALLENGES[s.challenges[s.index]], tone: "good" };
  if (s.phase === "recenter") return { prompt: "دوباره به دوربین نگاه کنید", tone: "good" };
  return { prompt: "در حال شناسایی…", tone: "good" };
}
