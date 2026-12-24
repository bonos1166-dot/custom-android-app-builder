// The on-device database: one persisted table per record kind, written through on every change.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

import { setDigitMode } from "./time";
import { TABLES, defaultSettings, emptyDB, type AppSettings, type DB, type TableName } from "./types";

const PREFIX = "ah:v1:";

let db: DB = emptyDB(Date.now());
let loaded = false;
const listeners = new Set<() => void>();
let writing: Promise<void> = Promise.resolve();
let writeError: string | null = null;

export function getDB(): DB {
  return db;
}
export function isLoaded(): boolean {
  return loaded;
}
export function getWriteError(): string | null {
  return writeError;
}
function emit() {
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
export function useDB(): DB {
  return useSyncExternalStore(subscribe, getDB, getDB);
}
export function useLoaded(): boolean {
  return useSyncExternalStore(subscribe, isLoaded, isLoaded);
}

function persist(tables: readonly TableName[]): Promise<void> {
  const snapshot = db;
  const pairs = tables.map((t) => [PREFIX + t, JSON.stringify(snapshot[t])] as [string, string]);
  writing = writing
    .then(() => AsyncStorage.multiSet(pairs))
    .then(() => {
      writeError = null;
    })
    .catch(() => {
      writeError = "ذخیره اطلاعات روی دستگاه انجام نشد. فضای خالی گوشی را بررسی کنید.";
      emit();
    });
  return writing;
}

/** Fills settings saved by an older version with today's defaults. */
function upgradeSettings(saved: Partial<AppSettings>, now: number): { settings: AppSettings; migrated: boolean } {
  const d = defaultSettings(now);
  const old: Partial<AppSettings["face"]> = saved.face ?? {};
  const settings: AppSettings = { ...d, ...saved, face: { ...d.face, ...old } };
  const from = saved.schema ?? 1;
  if (from >= 4) return { settings, migrated: false };
  settings.schema = 4;
  if (from === 3) {
    // The third release waited for a slightly larger head turn: take the quicker default unless the owner changed it.
    if (old.turnDelta === 0.07) settings.face = { ...settings.face, turnDelta: d.face.turnDelta };
    return { settings, migrated: true };
  }
  if (from === 2) {
    // The second release still asked for two movements and matched tightly: take the quicker defaults, keep a threshold the owner calibrated.
    settings.face = { ...settings.face, challenges: 1, turnDelta: d.face.turnDelta, minSharpness: d.face.minSharpness, challengeSeconds: d.face.challengeSeconds, matchThreshold: old.matchThreshold === 0.5 ? d.face.matchThreshold : settings.face.matchThreshold, margin: old.margin === 0.05 ? d.face.margin : settings.face.margin };
    return { settings, migrated: true };
  }
  // The first release's movement and image-quality limits were too strict for real phones: take the new ones, keep the owner's match settings.
  settings.face = { ...d.face, matchThreshold: old.matchThreshold == null || old.matchThreshold === 0.5 ? d.face.matchThreshold : old.matchThreshold, margin: old.margin == null || old.margin === 0.05 ? d.face.margin : old.margin, livenessEnabled: old.livenessEnabled ?? d.face.livenessEnabled };
  return { settings, migrated: true };
}

export async function loadDB(): Promise<void> {
  const now = Date.now();
  const next = emptyDB(now);
  const rows = await AsyncStorage.multiGet(TABLES.map((t) => PREFIX + t));
  let fresh = true;
  let migrated = false;
  for (const [key, value] of rows) {
    if (value == null) continue;
    fresh = false;
    const table = key.slice(PREFIX.length) as TableName;
    try {
      const parsed = JSON.parse(value);
      if (table === "settings") {
        const up = upgradeSettings(parsed, now);
        next.settings = up.settings;
        migrated = up.migrated;
      } else (next[table] as unknown[]) = parsed;
    } catch {
      // A damaged table is left empty rather than stopping the clock from opening.
    }
  }
  db = next;
  setDigitMode(db.settings.digits);
  loaded = true;
  if (fresh || migrated) await persist(["settings"]);
  emit();
}

/** Applies a change to a copy of the database, then saves the named tables. Resolves once they are on disk. */
export function mutate(tables: readonly TableName[], recipe: (draft: DB) => void): Promise<void> {
  const draft: DB = { ...db };
  for (const t of tables) if (t !== "settings") (draft[t] as unknown[]) = [...(db[t] as unknown[])];
  if (tables.includes("settings")) draft.settings = { ...db.settings, face: { ...db.settings.face } };
  recipe(draft);
  db = draft;
  setDigitMode(db.settings.digits);
  emit();
  return persist(tables);
}

/** Replaces everything (restore from a backup). */
export async function replaceDB(next: DB): Promise<void> {
  db = { ...next, settings: upgradeSettings(next.settings, Date.now()).settings };
  setDigitMode(db.settings.digits);
  emit();
  await persist(TABLES);
}

export function flush(): Promise<void> {
  return writing;
}

// The manager's unlocked session lives in memory only: closing the panel or the app locks it again.
let unlocked = false;
export function isUnlocked(): boolean {
  return unlocked;
}
export function setUnlocked(value: boolean) {
  unlocked = value;
  emit();
}
export function useUnlocked(): boolean {
  return useSyncExternalStore(subscribe, isUnlocked, isUnlocked);
}
