import { useEffect, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";

import { loadEngineHtml } from "@/lib/face/assets";
import { handleEngineMessage, registerSender, setEngineError } from "@/lib/face/service";

/** The face engine page in a WebView. The page is bundled with the app and loads nothing from the network. */
export function EngineHost() {
  const ref = useRef<WebView<object>>(null);
  const [html, setHtml] = useState<string | null>(null);

  useEffect(() => {
    loadEngineHtml()
      .then(setHtml)
      .catch(() => setEngineError("موتور تشخیص چهره بارگذاری نشد."));
    registerSender((m) => ref.current?.injectJavaScript(`window.__host&&window.__host(${JSON.stringify(m)});true;`));
    return () => registerSender(null);
  }, []);

  if (!html) return null;
  return (
    <WebView<object>
      ref={ref}
      style={StyleSheet.absoluteFill}
      // A secure origin, so the page may open the camera; nothing is requested from it.
      source={{ html, baseUrl: "https://localhost/" }}
      originWhitelist={["*"]}
      javaScriptEnabled
      domStorageEnabled={false}
      cacheEnabled={false}
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      mediaCapturePermissionGrantType="grant"
      scrollEnabled={false}
      bounces={false}
      overScrollMode="never"
      setSupportMultipleWindows={false}
      onMessage={(e: WebViewMessageEvent) => {
        try {
          handleEngineMessage(JSON.parse(e.nativeEvent.data));
        } catch {
          // Not an engine message.
        }
      }}
      onRenderProcessGone={() => ref.current?.reload()}
      onContentProcessDidTerminate={() => ref.current?.reload()}
      onError={() => setEngineError("موتور تشخیص چهره اجرا نشد.")}
    />
  );
}
