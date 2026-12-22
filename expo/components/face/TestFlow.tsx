import { useEffect, useState } from "react";
import { View } from "react-native";

import { T } from "@/components/kit";
import type { Frame } from "@/lib/face/liveness";
import { distanceTo } from "@/lib/face/match";
import { capture, onFrame } from "@/lib/face/service";
import { loadEnrolled } from "@/lib/repo";
import { getDB } from "@/lib/store";
import { fa } from "@/lib/time";

import { CameraStage } from "./ScannerOverlay";

type Reading = { name: string; distance: number }[];

/** Shows the raw distances to every enrolled employee, so the threshold can be calibrated on this phone. Records nothing. */
export function TestFlow() {
  const cfg = getDB().settings.face;
  const [frame, setFrame] = useState<Frame | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);

  useEffect(() => {
    let alive = true;
    let busy = false;
    let last = 0;
    const off = onFrame(async (f) => {
      if (!alive) return;
      if (f.ts - last > 300) setFrame(f);
      if (busy || f.n !== 1 || f.ts - last < 900) return;
      busy = true;
      last = f.ts;
      const r = await capture();
      if (alive && r.ok) {
        const enrolled = await loadEnrolled();
        const names = new Map(getDB().employees.map((e) => [e.id, e.fullName]));
        setReading(enrolled.map((e) => ({ name: names.get(e.employeeId) ?? "—", distance: distanceTo(r.d, e.samples) })).sort((a, b) => a.distance - b.distance));
      }
      busy = false;
    });
    return () => {
      alive = false;
      off();
    };
  }, []);

  const best = reading?.[0];
  const ok = best != null && best.distance <= cfg.matchThreshold && (reading!.length < 2 || reading![1].distance - best.distance >= cfg.margin);
  return (
    <CameraStage
      title="آزمون تشخیص چهره"
      prompt={!frame || frame.n === 0 ? "مقابل دوربین قرار بگیرید" : frame.n > 1 ? "فقط یک نفر مقابل دوربین باشد" : !reading ? "در حال اندازه‌گیری…" : reading.length === 0 ? "چهره‌ای ثبت نشده است" : ok ? `شناسایی شد: ${best.name}` : "شناسایی نشد"}
      tone={ok ? "good" : frame && frame.n === 1 ? "warn" : "idle"}
      detail={`آستانه تطبیق ${fa(cfg.matchThreshold.toFixed(2))} · فاصله کمتر یعنی شباهت بیشتر · چیزی ثبت نمی‌شود`}
    >
      <View className="mt-stack w-full gap-inline rounded-card bg-kiosk-soft p-inset">
        {(reading ?? []).slice(0, 4).map((r) => (
          <View key={r.name} className="flex-row justify-between">
            <T size={15} className="text-kiosk-text">{r.name}</T>
            <T size={15} w="bold" className="text-kiosk-text" style={{ fontVariant: ["tabular-nums"] }}>{fa(r.distance.toFixed(3))}</T>
          </View>
        ))}
        {frame && frame.n > 0 ? (
          <T size={13} className="text-kiosk-dim">{`اندازه ${fa(frame.size.toFixed(2))} · روشنایی ${fa(Math.round(frame.bright))} · وضوح ${fa(Math.round(frame.sharp))} · چشم ${fa(frame.ear.toFixed(2))} · چرخش ${fa(frame.yaw.toFixed(2))}${frame.ms ? ` · سرعت ${fa(frame.ms)} میلی‌ثانیه` : ""}`}</T>
        ) : null}
      </View>
    </CameraStage>
  );
}
