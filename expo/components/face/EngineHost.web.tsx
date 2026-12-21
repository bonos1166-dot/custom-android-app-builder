import { createElement, useEffect, useRef, useState } from "react";

import { loadEngineHtml } from "@/lib/face/assets";
import { handleEngineMessage, registerSender, setEngineError } from "@/lib/face/service";

/** The same engine page in an iframe. */
export function EngineHost() {
  const ref = useRef<HTMLIFrameElement | null>(null);
  const [html, setHtml] = useState<string | null>(null);

  useEffect(() => {
    loadEngineHtml()
      .then(setHtml)
      .catch(() => setEngineError("موتور تشخیص چهره بارگذاری نشد."));
    registerSender((m) => ref.current?.contentWindow?.postMessage(m, "*"));
    const onMessage = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow || typeof e.data !== "string") return;
      try {
        handleEngineMessage(JSON.parse(e.data));
      } catch {
        // Not an engine message.
      }
    };
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
      registerSender(null);
    };
  }, []);

  if (!html) return null;
  return createElement("iframe", {
    ref,
    srcDoc: html,
    allow: "camera",
    title: "face-engine",
    style: { position: "absolute", top: 0, left: 0, width: "100%", height: "100%", border: 0 },
  });
}
