// services/deviceId.ts
//
// A random id for this install, made once and kept. Kwame's chats belong to
// it while the rider is signed out (the api's X-Navigo-Device header); they
// move to the account the first time a signed-in request carries it.
import * as Crypto from "expo-crypto";
import { Storage } from "@/app/lib/storage";

const KEY = "navigo:device-id";
let cached: string | null = null;
let pending: Promise<string> | null = null;

export function deviceId(): Promise<string> {
  if (cached) return Promise.resolve(cached);
  pending ??= (async () => {
    try {
      const saved = await Storage.getItem(KEY);
      if (saved && /^[A-Za-z0-9-]{16,64}$/.test(saved)) return (cached = saved);
    } catch {}
    const id = Crypto.randomUUID();
    cached = id;
    Storage.setItem(KEY, id).catch(() => {});
    return id;
  })();
  return pending;
}
