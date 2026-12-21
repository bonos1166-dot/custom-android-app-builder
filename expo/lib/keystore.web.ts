// The browser has no hardware keystore; the key sits beside the data there. Phones use lib/keystore.ts.
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "ah:master_key";

export async function readMasterKey(): Promise<string | null> {
  return AsyncStorage.getItem(KEY);
}
export async function writeMasterKey(value: string): Promise<void> {
  await AsyncStorage.setItem(KEY, value);
}
