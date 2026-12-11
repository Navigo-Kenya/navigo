import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import {
  ALL_PROACTIVE_ON,
  ALL_SOURCES_ON,
  getAccountKwameSettings,
  saveAccountKwameSettings,
  type KwameProactive,
  type KwameProactiveKey,
  type KwameSourceKey,
  type KwameSources,
} from "@/services/kwame";

const SETTINGS_KEY = "navigo:kwame_settings";

export interface KwameSettings {
  /** One of GET /kwame/voices ("kwame", "amani", "marcus"…); null: Kwame's own. Saved on the account too. */
  voice:              string | null;
  /** Play Kwame's spoken answer to a voice message as soon as it comes. Saved on the account too. */
  autoplayVoice:      boolean;
  /** Voice mode: talking while Kwame speaks stops him. */
  bargeIn:            boolean;
  /** Kwame's button on every screen (the dock). */
  dock:               boolean;
  /** What Kwame may use ("What Kwame knows"). Saved on the account, which the server enforces; the phone also keeps its position and calendar to itself when they're off. */
  sources:            KwameSources;
  /** When Kwame may speak up first ("What Kwame knows"). Saved on the account; the server enforces briefing and commute, the app the trip nudges. */
  proactive:          KwameProactive;
  /** The old Google voice name, sent until a voice of ours is chosen. */
  voiceName:          string;
  speakingRate:       number;
  pitch:              number;
  languageCode:       string;
  responseStyle:      "casual" | "professional" | "brief";
  autoListen:         boolean;
  silenceThresholdDb: number;
  silenceHoldMs:      number;
}

const DEFAULTS: KwameSettings = {
  voice:              null,
  autoplayVoice:      false,
  bargeIn:            true,
  dock:               true,
  sources:            ALL_SOURCES_ON,
  proactive:          ALL_PROACTIVE_ON,
  voiceName:          "en-US-Neural2-D",
  speakingRate:       1.05,
  pitch:              0.0,
  languageCode:       "en-US",
  responseStyle:      "casual",
  autoListen:         true,
  silenceThresholdDb: -35,
  // Auto-submit after this much sustained user silence (clamped 2000-3000 ms
  // by the adaptive VAD in kwame.tsx).
  silenceHoldMs:      2500,
};

interface KwameSettingsStore {
  settings: KwameSettings;
  loaded:   boolean;
  load(): Promise<void>;
  /** Signed in: the account's voice and autoplay win (they follow the rider to another phone). */
  syncFromAccount(): Promise<void>;
  set<K extends keyof KwameSettings>(key: K, value: KwameSettings[K]): Promise<void>;
  /** Switches one source on or off, here and on the account. */
  setSource(key: KwameSourceKey, on: boolean): Promise<void>;
  /** Switches one kind of first word from Kwame on or off, here and on the account. */
  setProactive(key: KwameProactiveKey, on: boolean): Promise<void>;
}

export const useKwameSettingsStore = create<KwameSettingsStore>((set, get) => ({
  settings: DEFAULTS,
  loaded:   false,

  async load() {
    if (get().loaded) return;
    try {
      const raw   = await AsyncStorage.getItem(SETTINGS_KEY);
      const saved = raw ? (JSON.parse(raw) as Partial<KwameSettings>) : {};
      set({ settings: { ...DEFAULTS, ...saved, sources: { ...ALL_SOURCES_ON, ...(saved.sources ?? {}) }, proactive: { ...ALL_PROACTIVE_ON, ...(saved.proactive ?? {}) } }, loaded: true });
    } catch {
      set({ loaded: true });
    }
  },

  async syncFromAccount() {
    try {
      const account = await getAccountKwameSettings();
      if (!account) return;
      const next = { ...get().settings, voice: account.voice ?? get().settings.voice, autoplayVoice: account.autoplay, sources: account.sources, proactive: account.proactive };
      set({ settings: next });
      await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch {}
  },

  async set(key, value) {
    const next = { ...get().settings, [key]: value };
    set({ settings: next });
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    if (key === "voice") saveAccountKwameSettings({ voice: value as string | null }).catch(() => {});
    if (key === "autoplayVoice") saveAccountKwameSettings({ autoplay: value as boolean }).catch(() => {});
  },

  async setSource(key, on) {
    const next = { ...get().settings, sources: { ...get().settings.sources, [key]: on } };
    set({ settings: next });
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    await saveAccountKwameSettings({ sources: { [key]: on } });
  },

  async setProactive(key, on) {
    const next = { ...get().settings, proactive: { ...get().settings.proactive, [key]: on } };
    set({ settings: next });
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    await saveAccountKwameSettings({ proactive: { [key]: on } });
  },
}));
