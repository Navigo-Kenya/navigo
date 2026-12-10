// services/kwameVoiceActivity.ts
//
// Talking to Kwame, outside the app: what the rider sees while a voice
// session runs and they're elsewhere, with Mute and End.
//   - iOS 16.1+: a Live Activity on the lock screen and in the Dynamic Island
//     (modules/kwame-voice-activity, drawn by targets/navigo-widgets/
//     KwameVoiceLiveActivity.swift). Its buttons (iOS 17+) come back here.
//   - Android: Kwame's ongoing notification, which is also the microphone
//     foreground service that lets him keep listening with the app in the
//     background (plugins/withKwameVoiceService gives the service that type).
import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";
import { hasVoiceChatSession } from "@/modules/kwame-audio-session/src";
import type { VoicePhase } from "@/store/kwameVoiceStore";

export interface VoiceActivityState {
  /** "Listening", "Thinking", "Speaking", "Muted"… */
  status: string;
  phase: VoicePhase;
  muted: boolean;
  /** Epoch ms: the lock screen counts up from it. */
  startedAt: number;
}

export type VoiceAction = "mute" | "end";

// ── iOS ──────────────────────────────────────────────────────────────────────

interface IosModule {
  isSupported(): boolean;
  start(status: string, phase: string, muted: boolean, startedAt: number): Promise<boolean>;
  update(status: string, phase: string, muted: boolean, startedAt: number): Promise<boolean>;
  end(): Promise<boolean>;
  addListener(event: "onAction", cb: (e: { action: string }) => void): { remove(): void };
}
const ios = Platform.OS === "ios" ? requireOptionalNativeModule<IosModule>("KwameVoiceActivity") : null;

// ── Android ──────────────────────────────────────────────────────────────────

let notifee: typeof import("@notifee/react-native").default | null = null;
let NotifeeMod: typeof import("@notifee/react-native") | null = null;
try {
  NotifeeMod = require("@notifee/react-native");
  notifee = NotifeeMod!.default;
} catch { /* not in this build */ }

const CHANNEL_ID = "kwame-voice";
const NOTIF_ID = "kwame-voice";
const ORANGE = "#FF6F00";
let stopService: (() => void) | null = null;
let channelReady = false;
const listeners = new Set<(a: VoiceAction) => void>();
const emit = (a: string) => {
  if (a === "mute" || a === "end") listeners.forEach((l) => l(a));
};

if (Platform.OS === "android" && notifee && NotifeeMod) {
  const { EventType } = NotifeeMod;
  // The service lives as long as Kwame's notification: until the session ends.
  notifee.registerForegroundService(() => new Promise<void>((resolve) => { stopService = resolve; }));
  const onEvent = async ({ type, detail }: { type: number; detail: { pressAction?: { id: string } } }) => {
    if (type !== EventType.ACTION_PRESS) return;
    const id = detail.pressAction?.id ?? "";
    if (id.startsWith("kwame-")) emit(id.slice(6));
  };
  notifee.onForegroundEvent(onEvent as any);
  // With the app in the background (still running: the service keeps it), presses come here.
  notifee.onBackgroundEvent(onEvent as any);
}

async function showAndroid(st: VoiceActivityState): Promise<void> {
  if (!notifee || !NotifeeMod) return;
  const { AndroidImportance, AndroidCategory, AndroidForegroundServiceType } = NotifeeMod;
  if (!channelReady) {
    await notifee.createChannel({ id: CHANNEL_ID, name: "Talking to Kwame", importance: AndroidImportance.LOW, vibration: false, badge: false });
    channelReady = true;
  }
  await notifee.displayNotification({
    id: NOTIF_ID,
    title: "Kwame",
    body: st.status,
    android: {
      channelId: CHANNEL_ID,
      asForegroundService: true,
      foregroundServiceTypes: [AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_MICROPHONE],
      ongoing: true,
      onlyAlertOnce: true,
      category: AndroidCategory.CALL,
      smallIcon: "ic_notification",
      color: ORANGE,
      // The time since the session began, counted by Android.
      timestamp: st.startedAt,
      showTimestamp: true,
      showChronometer: true,
      pressAction: { id: "default", launchActivity: "default" },
      actions: [
        { title: st.muted ? "Unmute" : "Mute", pressAction: { id: "kwame-mute" } },
        { title: "End", pressAction: { id: "kwame-end" } },
      ],
    },
  });
}

// ── Both ─────────────────────────────────────────────────────────────────────

let iosStarted = false;
let androidOn = false;
let pending: Promise<unknown> = Promise.resolve();
/** One change at a time, in order (an update never lands before its start). */
const queue = (job: () => Promise<unknown>) => { pending = pending.then(job, job).catch(() => {}); return pending; };

export const VoiceActivity = {
  /** Whether the session can keep listening with the app in the background. */
  keepsListeningInBackground(): boolean {
    if (Platform.OS === "ios") return hasVoiceChatSession;
    return Platform.OS === "android" && !!notifee;
  },

  start(st: VoiceActivityState) {
    return queue(async () => {
      if (ios) {
        try { iosStarted = ios.isSupported() && (await ios.start(st.status, st.phase, st.muted, st.startedAt / 1000)); } catch { iosStarted = false; }
      } else if (Platform.OS === "android") {
        androidOn = true;
        await showAndroid(st).catch(() => {});
      }
    });
  },

  update(st: VoiceActivityState) {
    return queue(async () => {
      if (ios && iosStarted) await ios.update(st.status, st.phase, st.muted, st.startedAt / 1000).catch(() => {});
      else if (Platform.OS === "android" && androidOn) await showAndroid(st).catch(() => {});
    });
  },

  end() {
    return queue(async () => {
      if (ios && iosStarted) { iosStarted = false; await ios.end().catch(() => {}); }
      if (Platform.OS === "android" && notifee && androidOn) {
        androidOn = false;
        stopService?.();
        stopService = null;
        await notifee.stopForegroundService().catch(() => {});
        await notifee.cancelNotification(NOTIF_ID).catch(() => {});
      }
    });
  },

  /** Mute or End, pressed on the lock screen, in the Dynamic Island or on the notification. */
  onAction(cb: (a: VoiceAction) => void): () => void {
    listeners.add(cb);
    const sub = ios?.addListener("onAction", (e) => emit(e.action));
    return () => { listeners.delete(cb); sub?.remove(); };
  },
};
