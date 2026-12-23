// One face engine for the whole app: loaded once at launch, kept warm, its camera on only while someone is scanning.
import { useSyncExternalStore } from "react";

import { loadWeightsBase64, type WeightName } from "./assets";
import type { Frame } from "./liveness";

export const FACE_MODEL = "face-api-resnet34-128";

export type ScannerRequest = { mode: "punch" } | { mode: "enroll"; employeeId: string } | { mode: "test" };
export type CaptureResult = { ok: true; d: number[]; thumb?: string; frame: Frame } | { ok: false; n?: number };

type State = {
  engine: "loading" | "ready" | "error";
  backend?: string;
  engineError?: string;
  camera: "off" | "starting" | "on" | "error";
  cameraError?: string;
  scanner: ScannerRequest | null;
};

let state: State = { engine: "loading", camera: "off", scanner: null };
const listeners = new Set<() => void>();
const frameListeners = new Set<(f: Frame) => void>();
let sender: ((m: object) => void) | null = null;
const captures = new Map<number, (r: CaptureResult) => void>();
let captureId = 0;
let booting = false;

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
export function useFace(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => state,
    () => state,
  );
}
export function getFace(): State {
  return state;
}

export function registerSender(fn: ((m: object) => void) | null) {
  sender = fn;
}
export function setEngineError(message: string) {
  set({ engine: "error", engineError: message });
}

async function boot() {
  if (booting || !sender) return;
  booting = true;
  set({ engine: "loading", engineError: undefined });
  try {
    for (const name of ["detector", "landmarks", "recognition"] as WeightName[]) {
      const b64 = await loadWeightsBase64(name);
      const size = 240_000;
      for (let i = 0; i < b64.length; i += size) sender?.({ t: "w", name, b64: b64.slice(i, i + size), last: i + size >= b64.length });
    }
    sender?.({ t: "init" });
  } catch {
    set({ engine: "error", engineError: "فایل‌های مدل تشخیص چهره خوانده نشد." });
  } finally {
    booting = false;
  }
}

/** Messages posted by the engine page. */
export function handleEngineMessage(m: { t: string; [k: string]: unknown }) {
  switch (m.t) {
    case "ready":
      if (m.loaded) set({ engine: "ready" });
      else boot();
      break;
    case "loaded":
      set({ engine: "ready", backend: String(m.backend) });
      if (state.scanner) startCamera();
      break;
    case "cam":
      if (m.ok) set({ camera: "on", cameraError: undefined });
      else set({ camera: "error", cameraError: String(m.err) });
      break;
    case "f":
      frameListeners.forEach((l) => l(m as unknown as Frame));
      break;
    case "cap": {
      const resolve = captures.get(Number(m.id));
      captures.delete(Number(m.id));
      resolve?.(m as unknown as CaptureResult);
      break;
    }
    case "err":
      if (state.engine === "loading") set({ engine: "error", engineError: String(m.msg) });
      break;
  }
}

export function onFrame(listener: (f: Frame) => void): () => void {
  frameListeners.add(listener);
  return () => {
    frameListeners.delete(listener);
  };
}

/** The embedding of the single face in view right now. */
export function capture(thumb = false): Promise<CaptureResult> {
  return new Promise((resolve) => {
    const id = ++captureId;
    const timer = setTimeout(() => {
      captures.delete(id);
      resolve({ ok: false });
    }, 12000);
    captures.set(id, (r) => {
      clearTimeout(timer);
      resolve(r);
    });
    sender?.({ t: "capture", id, thumb });
  });
}

export function startCamera() {
  if (state.engine !== "ready") return;
  set({ camera: "starting", cameraError: undefined });
  sender?.({ t: "start" });
}
export function stopCamera() {
  sender?.({ t: "stop" });
  captures.forEach((r) => r({ ok: false }));
  captures.clear();
  set({ camera: "off" });
}

export function openScanner(request: ScannerRequest) {
  set({ scanner: request });
}
export function closeScanner() {
  stopCamera();
  set({ scanner: null });
}
