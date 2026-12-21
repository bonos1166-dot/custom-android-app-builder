// Where the device's master key lives: the Android Keystore / iOS Keychain through expo-secure-store.
import * as SecureStore from "expo-secure-store";

const KEY = "ariana_hozoor_master_key";

export async function readMasterKey(): Promise<string | null> {
  return SecureStore.getItemAsync(KEY);
}
export async function writeMasterKey(value: string): Promise<void> {
  await SecureStore.setItemAsync(KEY, value);
}
