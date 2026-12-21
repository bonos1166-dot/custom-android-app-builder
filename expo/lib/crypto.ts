// Encryption for face templates, the manager PIN and backups. Runs fully on the device.
import { gcm } from "@noble/ciphers/aes.js";
import { pbkdf2Async } from "@noble/hashes/pbkdf2.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { getRandomBytes } from "expo-crypto";

import { readMasterKey, writeMasterKey } from "./keystore";

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
export function toBase64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    out += B64[a >> 2] + B64[((a & 3) << 4) | ((b ?? 0) >> 4)] + (b === undefined ? "=" : B64[((b & 15) << 2) | ((c ?? 0) >> 6)]) + (c === undefined ? "=" : B64[c & 63]);
  }
  return out;
}
export function fromBase64(s: string): Uint8Array {
  const clean = s.replace(/[^A-Za-z0-9+/]/g, "");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n = (B64.indexOf(clean[i]) << 18) | (B64.indexOf(clean[i + 1]) << 12) | ((B64.indexOf(clean[i + 2]) & 63) << 6) | (B64.indexOf(clean[i + 3]) & 63);
    out[o++] = (n >> 16) & 255;
    if (i + 2 < clean.length) out[o++] = (n >> 8) & 255;
    if (i + 3 < clean.length) out[o++] = n & 255;
  }
  return out.subarray(0, o);
}
function utf8Decode(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i++];
    if (b < 0x80) s += String.fromCharCode(b);
    else if (b < 0xe0) s += String.fromCharCode(((b & 31) << 6) | (bytes[i++] & 63));
    else if (b < 0xf0) s += String.fromCharCode(((b & 15) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63));
    else {
      const cp = (((b & 7) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63)) - 0x10000;
      s += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 1023));
    }
  }
  return s;
}

export function randomId(): string {
  return Date.now().toString(36) + bytesToHex(getRandomBytes(6));
}
export function sha256Hex(text: string): string {
  return bytesToHex(sha256(utf8ToBytes(text)));
}

function seal(key: Uint8Array, plain: string): string {
  const nonce = getRandomBytes(12);
  const cipher = gcm(key, nonce).encrypt(utf8ToBytes(plain));
  const out = new Uint8Array(12 + cipher.length);
  out.set(nonce);
  out.set(cipher, 12);
  return toBase64(out);
}
function open(key: Uint8Array, sealed: string): string {
  const raw = fromBase64(sealed);
  return utf8Decode(gcm(key, raw.subarray(0, 12)).decrypt(raw.subarray(12)));
}

let master: Uint8Array | null = null;
async function masterKey(): Promise<Uint8Array> {
  if (master) return master;
  let hex = await readMasterKey();
  if (!hex) {
    hex = bytesToHex(getRandomBytes(32));
    await writeMasterKey(hex);
  }
  master = hexToBytes(hex);
  return master;
}
export async function exportMasterKey(): Promise<string> {
  return bytesToHex(await masterKey());
}
export async function importMasterKey(hex: string): Promise<void> {
  await writeMasterKey(hex);
  master = hexToBytes(hex);
}

/** Encrypts with the device key kept in the system keystore. */
export async function encryptLocal(plain: string): Promise<string> {
  return seal(await masterKey(), plain);
}
export async function decryptLocal(sealed: string): Promise<string> {
  return open(await masterKey(), sealed);
}

async function derive(secret: string, saltHex: string, rounds: number): Promise<Uint8Array> {
  return pbkdf2Async(sha256, utf8ToBytes(secret), hexToBytes(saltHex), { c: rounds, dkLen: 32, asyncTick: 20 });
}

export async function hashPin(pin: string, saltHex = bytesToHex(getRandomBytes(16))): Promise<{ hash: string; salt: string }> {
  return { hash: bytesToHex(await derive(pin, saltHex, 20000)), salt: saltHex };
}

/** A backup file body: encrypted with a key derived from the manager's backup password. */
export async function encryptWithPassword(plain: string, password: string): Promise<{ salt: string; data: string }> {
  const salt = bytesToHex(getRandomBytes(16));
  return { salt, data: seal(await derive(password, salt, 40000), plain) };
}
export async function decryptWithPassword(data: string, salt: string, password: string): Promise<string> {
  return open(await derive(password, salt, 40000), data);
}
