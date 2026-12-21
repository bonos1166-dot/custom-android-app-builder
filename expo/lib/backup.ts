// Encrypted backup files: the whole database plus the device key, sealed with the manager's backup password.
import * as DocumentPicker from "expo-document-picker";

import { decryptWithPassword, encryptWithPassword, exportMasterKey, importMasterKey } from "./crypto";
import { readPickedText, shareText } from "./export/share";
import { clearEnrolledCache, logBackup, UserError, verifyEventChain } from "./repo";
import { flush, getDB, replaceDB } from "./store";
import { dayKeyOf, fa } from "./time";
import { TABLES, defaultSettings, emptyDB, type DB } from "./types";

const MAGIC = "ariana-hozoor-backup";

export async function createBackup(password: string): Promise<void> {
  if (password.length < 6) throw new UserError("رمز پشتیبان باید دست‌کم ۶ نویسه باشد.");
  await flush();
  const db = getDB();
  const payload = JSON.stringify({ key: await exportMasterKey(), db });
  const sealed = await encryptWithPassword(payload, password);
  const text = JSON.stringify({ magic: MAGIC, version: 1, createdAt: Date.now(), ...sealed });
  const name = `ariana-hozoor-${dayKeyOf(Date.now())}.ahbak`;
  await shareText(name, text, "application/octet-stream");
  await logBackup("backup", text.length, `پشتیبان رمزنگاری‌شده تهیه شد (${fa(db.employees.length)} کارمند، ${fa(db.events.length)} تردد)`);
}

export type RestorePreview = { createdAt: number; employees: number; events: number; chainOk: boolean; apply: () => Promise<void> };

export async function pickBackup(password: string): Promise<RestorePreview | null> {
  const picked = await DocumentPicker.getDocumentAsync({ type: "*/*", copyToCacheDirectory: true, multiple: false });
  if (picked.canceled || !picked.assets?.[0]) return null;
  let file: { magic?: string; salt?: string; data?: string; createdAt?: number };
  try {
    file = JSON.parse(await readPickedText(picked.assets[0].uri));
  } catch {
    throw new UserError("این فایل، پشتیبان آریانا حضور نیست.");
  }
  if (file.magic !== MAGIC || !file.salt || !file.data) throw new UserError("این فایل، پشتیبان آریانا حضور نیست.");
  let parsed: { key: string; db: DB };
  try {
    parsed = JSON.parse(await decryptWithPassword(file.data, file.salt, password));
  } catch {
    throw new UserError("رمز پشتیبان نادرست است یا فایل آسیب دیده است.");
  }
  const base = emptyDB(Date.now());
  const d = defaultSettings(Date.now());
  const next: DB = { ...base };
  for (const t of TABLES) {
    if (t === "settings") next.settings = { ...d, ...parsed.db.settings, face: { ...d.face, ...(parsed.db.settings?.face ?? {}) } };
    else if (Array.isArray(parsed.db[t])) (next[t] as unknown[]) = parsed.db[t] as unknown[];
  }
  return {
    createdAt: file.createdAt ?? 0,
    employees: next.employees.length,
    events: next.events.length,
    chainOk: verifyEventChain(next).ok,
    apply: async () => {
      await importMasterKey(parsed.key);
      clearEnrolledCache();
      await replaceDB(next);
      await logBackup("restore", file.data?.length ?? 0, `اطلاعات از پشتیبان ${fa(dayKeyOf(file.createdAt ?? 0))} بازیابی شد`);
    },
  };
}
