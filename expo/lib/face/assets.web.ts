import { Asset } from "expo-asset";

export type WeightName = "detector" | "landmarks" | "recognition";
const modules = {
  html: require("../../assets/face/engine.html"),
  detector: require("../../assets/face/detector.bin"),
  landmarks: require("../../assets/face/landmarks.bin"),
  recognition: require("../../assets/face/recognition.bin"),
};

export async function loadEngineHtml(): Promise<string> {
  return (await fetch(Asset.fromModule(modules.html).uri)).text();
}
export async function loadWeightsBase64(name: WeightName): Promise<string> {
  const bytes = new Uint8Array(await (await fetch(Asset.fromModule(modules[name]).uri)).arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
