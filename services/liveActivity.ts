// services/liveActivity.ts
//
// The journey on the lock screen while you travel, the way ride apps do it:
// what to do now, the line you're on in its colour, how many stops are left,
// when you'll arrive, and how far along you are.
//
//   "Walk to Kencom Stage"      then line 46 · arrive 12:45
//   "Wait for line 46"          towards Westlands, at Kencom Stage
//   "Line 46 to Westlands"      3 stops left · passing Museum Hill
//   "Get off at the next stop"  Westlands
//   "You've arrived"            Sarit Centre
//
// One description of the moment (activityContent, pure and tested) shown
// four ways, the first that works:
//   1. iOS 16.1+: a Live Activity (lock screen and Dynamic Island), through
//      the navigo-live-activity module and the widget in targets/navigo-widgets:
//      the trip as a track with your vehicle riding it, and the arrival.
//   2. Android 16+: a Live Update (a chip in the status bar, the same track at
//      the top of the shade), through modules/navigo-live-update.
//   3. Older Android: an ongoing notification with a progress bar, through notifee.
//   4. Elsewhere: one expo-notifications notification, replaced in place.
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import {
  isLiveActivitySupported,
  liveActivityProblem,
  startNavActivity,
  updateNavActivity,
  stopNavActivity,
  type NavActivityState,
} from "navigo-live-activity";
import { cancelLiveUpdate, isLiveUpdateSupported, showLiveUpdate } from "@/modules/navigo-live-update/src";
import type { RouteSegment } from "@/services/route";
import type { NavPhase } from "@/services/legPhase";

// Notifee is optional: gracefully absent from a build without it.
let notifee: typeof import("@notifee/react-native").default | null = null;
let AndroidImportanceMod: any = null;
let AndroidCategoryMod: any = null;
try {
  const mod = require("@notifee/react-native");
  notifee = mod.default;
  AndroidImportanceMod = mod.AndroidImportance;
  AndroidCategoryMod = mod.AndroidCategory;
} catch { /* not installed in this build */ }

const CHANNEL_ID = "navigation-progress";
const NOTIF_ID = "nav-progress";
/** Updates closer together than this are skipped, unless what you should do has changed. */
const MIN_UPDATE_MS = 15_000;
const ORANGE = "#FF6F00";

// ── What the moment looks like ───────────────────────────────────────────────

export interface JourneyMoment {
  phase: NavPhase;
  paused: boolean;
  arrived: boolean;
  destination: string;
  segments: RouteSegment[];
  /** The leg you're on (an index into segments). */
  leg: number;
  stopsRemaining: number | null;
  /** The stop you just passed, on a ride. */
  currentStopName: string | null;
  eta: Date | null;
  remainingDistanceM: number | null;
  totalDistanceM: number | null;
}

/** What the lock screen shows (NavigoActivityAttributes.ContentState in Swift). */
export type ActivityContent = NavActivityState;

const TRANSIT = new Set(["BUS", "BRT", "TRAM", "SUBWAY", "RAIL", "FERRY"]);

/** The Navigo glyph for the mode (Android draws it on the track: modules/navigo-live-update). */
export function modeGlyph(mode: string | null | undefined): string {
  switch (mode) {
    case "WALK": return "walk";
    case "BUS": case "BRT": return "bus";
    case "TRAM": case "SUBWAY": case "RAIL": return "train";
    case "FERRY": return "boat";
    case "BICYCLE": return "bicycle";
    case "MOTORBIKE": return "motorbike";
    case "CAR": return "car";
    default: return "location";
  }
}

const WALK_GREY = "#9CA3AF";

/**
 * The trip as a track: where each leg ends along it (by distance, or time when
 * distances are missing, or evenly), in its colour, walking legs grey.
 */
export function journeyTrack(segments: RouteSegment[]): { legEnds: number[]; legColors: string[]; legWalk: boolean[] } {
  if (!segments.length) return { legEnds: [], legColors: [], legWalk: [] };
  const by = (k: "distance" | "duration") => segments.map((s) => Math.max(0, Number(s[k]) || 0));
  let sizes = by("distance");
  if (!sizes.some((v) => v > 0)) sizes = by("duration");
  if (!sizes.some((v) => v > 0)) sizes = segments.map(() => 1);
  const total = sizes.reduce((a, b) => a + b, 0);
  let acc = 0;
  const legEnds = sizes.map((v, i) => {
    acc += v;
    return i === sizes.length - 1 ? 1 : Math.round((acc / total) * 1000) / 1000;
  });
  return {
    legEnds,
    legColors: segments.map((s) => (s.mode === "WALK" ? WALK_GREY : TRANSIT.has(s.mode) ? hex(s.route_color) : ORANGE)),
    legWalk: segments.map((s) => s.mode === "WALK"),
  };
}

/** An SF Symbol for the mode (the Android notification uses the words). */
export function modeSymbol(mode: string | null | undefined): string {
  switch (mode) {
    case "WALK": return "figure.walk";
    case "BUS": case "BRT": return "bus.fill";
    case "TRAM": case "SUBWAY": case "RAIL": return "tram.fill";
    case "FERRY": return "ferry.fill";
    case "BICYCLE": return "bicycle";
    case "MOTORBIKE": return "scooter";
    case "CAR": return "car.fill";
    default: return "location.fill";
  }
}

function hex(c: string | null | undefined): string {
  const h = (c ?? "").replace(/^#/, "");
  return /^[0-9a-f]{6}$/i.test(h) ? `#${h.toUpperCase()}` : ORANGE;
}

function clock(d: Date): string {
  let h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, "0");
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${h}:${m} ${ampm}`;
}

function distance(m: number): string {
  if (m < 1000) return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  return `${(m / 1000).toFixed(1)} km`;
}

const lineOf = (s: RouteSegment | undefined) => (s?.route_name ? s.route_name : null);
const vehicle = (s: RouteSegment | undefined) =>
  (s?.mode === "RAIL" || s?.mode === "SUBWAY" || s?.mode === "TRAM" ? "train" : s?.mode === "FERRY" ? "ferry" : "bus");
const lineLabel = (s: RouteSegment | undefined) => (lineOf(s) ? `line ${lineOf(s)}` : `the ${vehicle(s)}`);
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** The moment, in words and numbers for the lock screen. Pure: the same moment always reads the same. */
export function activityContent(m: JourneyMoment, now = Date.now()): ActivityContent {
  const seg = m.segments[m.leg];
  const next = m.segments.slice(m.leg + 1).find((s) => TRANSIT.has(s.mode));
  const lastLeg = m.leg >= m.segments.length - 1;
  const etaEpoch = m.eta ? Math.round(m.eta.getTime() / 1000) : 0;
  const minutesLeft = m.eta ? Math.max(0, Math.round((m.eta.getTime() - now) / 60_000)) : -1;
  const progress = m.totalDistanceM && m.totalDistanceM > 0 && m.remainingDistanceM != null
    ? Math.max(0, Math.min(1, 1 - m.remainingDistanceM / m.totalDistanceM))
    : 0;
  const arrive = m.eta ? `arrive ${clock(m.eta)}` : "";
  const base = {
    ...journeyTrack(m.segments),
    glyph: modeGlyph(seg?.mode),
    shortText: minutesLeft >= 0 ? `${minutesLeft} min` : "",
    lineName: "",
    lineColor: ORANGE,
    modeSymbol: modeSymbol(seg?.mode),
    etaEpoch,
    minutesLeft,
    stopsLeft: -1,
    progress,
    isPaused: m.paused,
  };

  if (m.arrived) {
    return { ...base, phase: "arrived", title: "You've arrived", subtitle: m.destination, modeSymbol: "flag.checkered", glyph: "location", shortText: "Arrived", progress: 1, minutesLeft: 0 };
  }
  if (m.paused) {
    return { ...base, phase: "paused", title: "Trip paused", subtitle: `To ${m.destination}`, shortText: "Paused" };
  }

  const onTransit = seg && TRANSIT.has(seg.mode);
  if ((m.phase === "ride" || (m.phase === "go" && onTransit)) && seg) {
    const stops = m.stopsRemaining ?? -1;
    const line = { lineName: lineOf(seg) ?? "", lineColor: hex(seg.route_color), stopsLeft: stops };
    if (stops >= 0 && stops <= 1) {
      return { ...base, ...line, phase: "alight", title: stops === 0 ? "Get off now" : "Get off at the next stop", subtitle: seg.to?.name ?? m.destination, shortText: stops === 0 ? "Get off" : "Next stop" };
    }
    const passing = m.currentStopName ? ` · passing ${m.currentStopName}` : "";
    return {
      ...base, ...line, phase: "ride",
      shortText: stops > 1 ? `${stops} stops` : base.shortText,
      title: `${cap(lineLabel(seg))} to ${seg.to?.name ?? m.destination}`,
      subtitle: stops > 1 ? `${stops} stops left${passing}` : (arrive ? cap(arrive) : seg.headsign ? `Towards ${seg.headsign}` : ""),
    };
  }

  if (m.phase === "wait") {
    const ride = onTransit ? seg : next;
    return {
      ...base, phase: "wait",
      glyph: modeGlyph(ride?.mode),
      lineName: lineOf(ride) ?? "",
      lineColor: hex(ride?.route_color),
      modeSymbol: modeSymbol(ride?.mode),
      title: `Wait for ${lineLabel(ride)}`,
      subtitle: [ride?.headsign ? `towards ${ride.headsign}` : null, ride?.from?.name ? `at ${ride.from.name}` : null].filter(Boolean).map((t, i) => (i === 0 ? cap(t as string) : t)).join(", "),
    };
  }

  if (m.phase === "pickup" && seg) {
    return { ...base, phase: "pickup", title: `Meet your ${seg.mode === "CAR" ? "taxi" : "boda"}`, subtitle: seg.from?.name ? `At ${seg.from.name}` : "" };
  }

  // Walking (or your own car, boda or bike): where to, then what comes next.
  const where = lastLeg || !seg?.to?.name ? m.destination : seg.to.name;
  const verb = seg?.mode === "WALK" || !seg ? "Walk" : seg.mode === "BICYCLE" ? "Ride" : "Drive";
  const thenWhat = next && !lastLeg
    ? `Then ${lineLabel(next)}${arrive ? ` · ${arrive}` : ""}`
    : [m.remainingDistanceM != null ? distance(m.remainingDistanceM) : null, arrive || null].filter(Boolean).join(" · ");
  return {
    ...base, phase: seg?.mode === "WALK" || !seg ? "walk" : "go",
    title: `${verb} to ${where}`,
    subtitle: thenWhat ? cap(thenWhat) : "",
    lineName: next && !lastLeg ? lineOf(next) ?? "" : "",
    lineColor: next && !lastLeg ? hex(next.route_color) : ORANGE,
  };
}

// ── Showing it ───────────────────────────────────────────────────────────────

let started = false;
let channelReady = false;
let lastPushAt = 0;
let lastKey = "";
let destination = "";
let navStartTime = 0;

/** What you should be doing: when this changes, it's shown at once. */
const keyOf = (c: ActivityContent) => `${c.phase}|${c.title}|${c.stopsLeft}|${c.lineName}|${c.isPaused}`;

async function ensureChannel(): Promise<void> {
  if (channelReady || Platform.OS !== "android") { channelReady = true; return; }
  if (notifee && AndroidImportanceMod) {
    await notifee.createChannel({ id: CHANNEL_ID, name: "Trip progress", sound: "", importance: AndroidImportanceMod.LOW, vibration: false, badge: false });
  } else {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: "Trip progress",
      importance: Notifications.AndroidImportance.LOW,
      sound: null,
      vibrationPattern: [0],
      enableVibrate: false,
      showBadge: false,
    });
  }
  channelReady = true;
}

async function show(c: ActivityContent): Promise<void> {
  // 1. iOS Live Activity.
  if (Platform.OS === "ios" && isLiveActivitySupported()) {
    if (await updateNavActivity(c)) return;
  }
  const when = c.etaEpoch ? `Arrive ${clock(new Date(c.etaEpoch * 1000))}` : "";
  // 2. Android 16: a Live Update.
  if (Platform.OS === "android" && isLiveUpdateSupported()) {
    if (showLiveUpdate({
      phase: c.phase, title: c.title, subtitle: c.subtitle, destination, arrive: c.phase === "arrived" ? "" : when,
      shortText: c.shortText, glyph: c.glyph, lineColor: c.lineColor, progress: c.progress, legEnds: c.legEnds, legColors: c.legColors,
    })) return;
  }
  // 3. Older Android: an ongoing notification in the line's colour, with progress.
  if (Platform.OS === "android" && notifee && AndroidCategoryMod && AndroidImportanceMod) {
    try {
      await notifee.displayNotification({
        id: NOTIF_ID,
        title: c.lineName && (c.phase === "ride" || c.phase === "wait" || c.phase === "alight") ? `${c.title} · ${c.lineName}` : c.title,
        body: c.subtitle || `To ${destination}`,
        // Android shows it as the notification's sub-text, next to the app name: "Arrive 12:45 PM".
        subtitle: when || undefined,
        android: {
          channelId: CHANNEL_ID,
          ongoing: c.phase !== "arrived",
          onlyAlertOnce: true,
          category: AndroidCategoryMod.NAVIGATION,
          color: c.phase === "alight" ? ORANGE : c.lineColor,
          colorized: c.phase === "alight",
          smallIcon: "ic_notification",
          importance: AndroidImportanceMod.LOW,
          progress: c.phase === "arrived" ? undefined : { max: 100, current: Math.round(c.progress * 100), indeterminate: c.progress <= 0 },
          timestamp: navStartTime,
          showTimestamp: true,
          pressAction: { id: "default", launchActivity: "default" },
        },
      });
      return;
    } catch { /* fall through */ }
  }
  // 4. One notification, replaced in place.
  try {
    await Notifications.scheduleNotificationAsync({
      identifier: NOTIF_ID,
      content: {
        title: c.title,
        body: [c.subtitle, when].filter(Boolean).join("  ·  ") || `To ${destination}`,
        sound: false,
        interruptionLevel: "active" as any,
        categoryIdentifier: "nav",
        data: { type: "nav_progress", screen: "/(tabs)/map" },
      },
      trigger: Platform.OS === "android" ? ({ channelId: CHANNEL_ID } as Notifications.NotificationTriggerInput) : null,
    });
  } catch { /* notifications unavailable: navigation itself must never break */ }
}

export const LiveActivity = {
  /** The trip begins: the lock screen starts following it. */
  async start(destinationName: string, first: ActivityContent) {
    destination = destinationName || "your destination";
    started = true;
    navStartTime = Date.now();
    lastKey = keyOf(first);
    lastPushAt = Date.now();
    if (Platform.OS === "ios" && isLiveActivitySupported()) {
      if (await startNavActivity(destination, first)) return;
    }
    // On a dev build, say why the lock screen gets a plain notification instead.
    if (Platform.OS === "ios" && __DEV__) {
      console.warn(`[Live Activity] Not shown, using a notification instead: ${liveActivityProblem()}`);
    }
    await ensureChannel().catch(() => {});
    await show(first);
  },

  /** The moment moved on. Shown at once when what to do changed; otherwise at most every 15 s. */
  async update(c: ActivityContent, force = false) {
    if (!started) return;
    const key = keyOf(c);
    const now = Date.now();
    if (!force && key === lastKey && now - lastPushAt < MIN_UPDATE_MS) return;
    lastKey = key;
    lastPushAt = now;
    await show(c);
  },

  async stop() {
    if (!started) return;
    started = false;
    if (Platform.OS === "ios" && isLiveActivitySupported()) {
      if (await stopNavActivity()) return;
    }
    if (Platform.OS === "android" && isLiveUpdateSupported()) cancelLiveUpdate();
    if (Platform.OS === "android" && notifee) {
      await notifee.cancelNotification(NOTIF_ID).catch(() => {});
      return;
    }
    await Notifications.dismissNotificationAsync(NOTIF_ID).catch(() => {});
    await Notifications.cancelScheduledNotificationAsync(NOTIF_ID).catch(() => {});
  },
};
