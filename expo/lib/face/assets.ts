// Reads the bundled face engine page and model weights from the app's own files.
import { Asset } from "expo-asset";
import { File } from "expo-file-system";

export type WeightName = "detector" | "landmarks" | "recognition";
const modules = {
  html: require("../../assets/face/engine.html"),
  detector: require("../../assets/face/detector.bin"),
  landmarks: require("../../assets/face/landmarks.bin"),
  recognition: require("../../assets/face/recognition.bin"),
};

async function local(name: keyof typeof modules): Promise<File> {
  const asset = Asset.fromModule(modules[name]);
  if (!asset.localUri) await asset.downloadAsync();
  return new File(asset.localUri ?? asset.uri);
}
export async function loadEngineHtml(): Promise<string> {
  return (await local("html")).text();
}
export async function loadWeightsBase64(name: WeightName): Promise<string> {
  return (await local(name)).base64();
}
