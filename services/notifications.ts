// services/notifications.ts
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import ApiClient from "./apiClient";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { useAuthStore } from "@/store/authStore";
import { useNotificationStore } from "@/store/notificationStore";
import { appPathOf } from "@/utils/appPath";
import { openAppPath } from "@/utils/openAppPath";
import { foregroundPresentation } from "./inAppNotifications";

// Navigation tells the in-app notifications when a trip is being guided.
export { setTripActive } from "./inAppNotifications";

const PROJECT_ID = "acc62a4b-150f-4ea6-b0f3-296dca0d6683";

// While the app is open, a notification is shown in the app's own card
// (services/inAppNotifications), not the system banner over the map.
Notifications.setNotificationHandler({
  handleNotification: foregroundPresentation,
});

export async function requestNotificationPermission(): Promise<boolean> {
  const { status: existing } = await Notifications.getPermissionsAsync();
  if (existing === "granted") return true;
  const { status } = await Notifications.requestPermissionsAsync();
  return status === "granted";
}

export async function registerPushToken(): Promise<string | null> {
  try {
    const token = await Notifications.getExpoPushTokenAsync({ projectId: PROJECT_ID });
    return token.data;
  } catch {
    return null;
  }
}

export async function syncTokenWithBackend(token: string): Promise<void> {
  await ApiClient.post("/auth/device-tokens", {
    token,
    platform: Platform.OS,
  });
}

export async function unregisterToken(token: string): Promise<void> {
  await ApiClient.delete("/auth/device-tokens", { data: { token } });
}

/**
 * At launch: if notifications are already allowed, get this phone's push
 * token and send it (when signed in). Never asks: the question comes when it
 * means something (askForNotifications), not before anyone knows the app.
 */
export async function registerIfAllowed(): Promise<boolean> {
  const { status } = await Notifications.getPermissionsAsync().catch(() => ({ status: "undetermined" as const }));
  const granted = status === "granted";
  useNotificationStore.getState().setPermissionGranted(granted);
  if (!granted) return false;
  const token = await registerPushToken();
  if (token) {
    useNotificationStore.getState().setPushToken(token);
    if (useAuthStore.getState().isAuthenticated) syncTokenWithBackend(token).catch(() => {});
  }
  return true;
}

/** Asks the phone (after our own explanation), then registers. */
export async function turnOnNotifications(): Promise<boolean> {
  const granted = await requestNotificationPermission().catch(() => false);
  if (granted) await registerIfAllowed();
  else useNotificationStore.getState().setPermissionGranted(false);
  return granted;
}

// ── Asking, at the right moment ──────────────────────────────────────────────
// The phone's own question can be asked once (iOS). So it's asked after ours,
// which says what it's for, and only at a moment that makes the case: the
// first guided trip ("when to get off"), or from the settings screen. "Not
// now" waits a fortnight; after two no's we stop asking (settings still can).

export type PrimerReason = "trip" | "settings";
const PRIMER_KEY = "navigo.notifPrimer";
const PRIMER_WAIT_MS = 14 * 86_400_000;

interface PrimerState {
  reason: PrimerReason | null;
  show: (reason: PrimerReason) => void;
  hide: () => void;
}
export const usePrimerStore = create<PrimerState>((set) => ({
  reason: null,
  show: (reason) => set({ reason }),
  hide: () => set({ reason: null }),
}));

/** Shows our explanation first, if it's a good moment and the phone can still ask. */
export async function askForNotifications(reason: PrimerReason): Promise<void> {
  const p = await Notifications.getPermissionsAsync().catch(() => null);
  if (!p || p.status === "granted" || p.canAskAgain === false) return;
  if (reason !== "settings") {
    const seen = JSON.parse((await AsyncStorage.getItem(PRIMER_KEY).catch(() => null)) ?? "null") as { at: number; no: number } | null;
    if (seen && (seen.no >= 2 || Date.now() - seen.at < PRIMER_WAIT_MS)) return;
  }
  usePrimerStore.getState().show(reason);
}

/** The explanation was answered: "Not now" counts towards the two no's. */
export async function primerAnswered(yes: boolean): Promise<void> {
  usePrimerStore.getState().hide();
  const seen = JSON.parse((await AsyncStorage.getItem(PRIMER_KEY).catch(() => null)) ?? "null") as { at: number; no: number } | null;
  await AsyncStorage.setItem(PRIMER_KEY, JSON.stringify({ at: Date.now(), no: (seen?.no ?? 0) + (yes ? 0 : 1) })).catch(() => {});
  if (yes) await turnOnNotifications();
}

// ── Unread, and taps ─────────────────────────────────────────────────────────

/** The inbox's unread count, from the server (the bell and the Profile tab show it). */
export async function refreshUnreadCount(): Promise<void> {
  if (!useAuthStore.getState().isAuthenticated) return;
  try {
    const res = await ApiClient.get<{ count: number }>("/auth/notifications/unread-count");
    useNotificationStore.getState().setUnreadCount(Number(res.data?.count ?? 0));
  } catch {
    // Offline: the count stays as it was.
  }
}

const handledTaps = new Set<string>();

/** A tapped notification: open what it's about, and tell the server a campaign was opened. */
function openFromNotification(response: Notifications.NotificationResponse): void {
  const id = response.notification.request.identifier;
  if (handledTaps.has(id)) return;
  handledTaps.add(id);
  const data = (response.notification.request.content.data ?? {}) as Record<string, unknown>;
  const broadcast = Number(data.broadcast_id);
  if (Number.isFinite(broadcast) && broadcast > 0) {
    ApiClient.post(`/auth/notifications/broadcasts/${broadcast}/opened`)
      .then(refreshUnreadCount)
      .catch(() => {});
  }
  const to = appPathOf(data.screen) ?? appPathOf(data.url);
  if (to) openAppPath(to);
}

export function setupNotificationTapHandler(): () => void {
  // Opened from a notification while the app was closed: that tap happened before we listened.
  Notifications.getLastNotificationResponseAsync()
    .then((last) => { if (last) openFromNotification(last); })
    .catch(() => {});
  const sub = Notifications.addNotificationResponseReceivedListener(openFromNotification);
  return () => sub.remove();
}

// ── The trip's alert, when the app is in the background ──────────────────────
// One notification for the whole trip, replaced as it goes ("Get off in 2
// stops" becomes "Get off at the next stop"): never a stack in the shade.
// High-importance channel + time-sensitive level: paired watches mirror it
// with vibration, which is exactly what the alight moment needs. Only the
// moments that need you are sent; turn cues stay spoken, and "wrong way" is
// never pushed (a reroute or the screen says it).

export const NAV_ALERTS_CHANNEL = "nav-alerts";
const TRIP_ALERT_ID = "navigo-trip";
let navChannelReady = false;

async function ensureNavAlertsChannel(): Promise<void> {
  if (navChannelReady || Platform.OS !== "android") { navChannelReady = true; return; }
  await Notifications.setNotificationChannelAsync(NAV_ALERTS_CHANNEL, {
    name:             "Navigation alerts",
    importance:       Notifications.AndroidImportance.HIGH,
    sound:            "default",
    vibrationPattern: [0, 250, 150, 250],
    enableVibrate:    true,
  }).catch(() => {});
  navChannelReady = true;
}

function navAlertTrigger(): Notifications.NotificationTriggerInput {
  return Platform.OS === "android"
    ? ({ channelId: NAV_ALERTS_CHANNEL } as Notifications.NotificationTriggerInput)
    : null;
}

/**
 * Shows (or replaces) the trip's notification. `urgent` breaks through
 * Focus modes on iOS: only for the moment to get off.
 */
export async function showTripAlert(title: string, body: string, urgent = false): Promise<void> {
  await ensureNavAlertsChannel();
  await Notifications.scheduleNotificationAsync({
    identifier: TRIP_ALERT_ID,
    content: {
      title,
      body,
      data: { type: "trip_alert" },
      sound: "default",
      categoryIdentifier: "nav",
      ...(urgent ? { interruptionLevel: "timeSensitive" as const } : {}),
    },
    trigger: navAlertTrigger(),
  });
}

/**
 * Kwame's word during a trip (a report ahead, a long wait), with the app in
 * the background. One at a time, replaced by the next; opening it brings the
 * rider back to the trip, where the dock's bubble asks the question.
 */
export async function showKwameNudge(body: string): Promise<void> {
  await ensureNavAlertsChannel();
  await Notifications.scheduleNotificationAsync({
    identifier: "navigo-kwame-nudge",
    content: { title: "Kwame", body, data: { type: "kwame_nudge" }, sound: "default" },
    trigger: navAlertTrigger(),
  });
}

/** Takes the trip's notification away (the trip ended, or you're back in the app). */
export async function clearTripAlert(): Promise<void> {
  await Notifications.dismissNotificationAsync(TRIP_ALERT_ID).catch(() => {});
  await Notifications.cancelScheduledNotificationAsync(TRIP_ALERT_ID).catch(() => {});
}
