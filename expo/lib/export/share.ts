// Hands a generated file to Android's share sheet (save to Files, send, print).
import { File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

export async function shareBytes(name: string, bytes: Uint8Array, mime: string): Promise<void> {
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  file.write(bytes);
  await Sharing.shareAsync(file.uri, { mimeType: mime, dialogTitle: name });
}
export async function shareText(name: string, text: string, mime: string): Promise<void> {
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  file.write(text);
  await Sharing.shareAsync(file.uri, { mimeType: mime, dialogTitle: name });
}
export async function sharePdf(name: string, html: string): Promise<void> {
  const { uri } = await Print.printToFileAsync({ html });
  const made = new File(uri);
  const target = new File(Paths.cache, name);
  if (target.exists) target.delete();
  made.move(target);
  await Sharing.shareAsync(target.uri, { mimeType: "application/pdf", dialogTitle: name, UTI: "com.adobe.pdf" });
}
export async function readPickedText(uri: string): Promise<string> {
  return new File(uri).text();
}
