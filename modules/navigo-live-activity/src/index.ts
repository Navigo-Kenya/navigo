import { requireNativeModule } from "expo-modules-core";
import { Platform } from "react-native";

/**
 * What the journey's Live Activity shows. Matches NavigoActivityAttributes.ContentState
 * in Swift (ios/ and targets/navigo-widgets/, which must stay identical).
 * Built by services/liveActivity.ts (activityContent).
 */
export interface NavActivityState {
  /** walk | wait | ride | alight | pickup | go | paused | arrived */
  phase: string;
  /** What to do now: "Line 46 to Westlands", "Get off at the next stop". */
  title: string;
  /** The detail under it: "3 stops left · passing Museum Hill". */
  subtitle: string;
  /** The line's short name ("46"), or "" when there's none. */
  lineName: string;
  /** The line's colour, "#RRGGBB". */
  lineColor: string;
  /** An SF Symbol for the mode: "bus.fill", "figure.walk"… */
  modeSymbol: string;
  /** Arrival, in seconds since 1970 (0 when unknown): the widget counts down to it on its own. */
  etaEpoch: number;
  /** Minutes to arrival (-1 when unknown). */
  minutesLeft: number;
  /** Stops left on the ride (-1 when not riding). */
  stopsLeft: number;
  /** How far along the whole journey, 0–1. */
  progress: number;
  isPaused: boolean;
}

let mod: {
  isSupported(): boolean;
  startActivity(destination: string, initialState: NavActivityState): Promise<boolean>;
  updateActivity(state: NavActivityState): Promise<boolean>;
  endActivity(): Promise<boolean>;
} | null = null;

if (Platform.OS === "ios") {
  try {
    mod = requireNativeModule("NavigoLiveActivity");
  } catch {
    // Not in this build (Expo Go, or a build without the module).
  }
}

/** True on iOS 16.2+ with Live Activities allowed, when the native module is in the build. */
export const isLiveActivitySupported = (): boolean =>
  mod?.isSupported() ?? false;

export const startNavActivity = (
  destination: string,
  initialState: NavActivityState
): Promise<boolean> =>
  mod?.startActivity(destination, initialState) ?? Promise.resolve(false);

export const updateNavActivity = (state: NavActivityState): Promise<boolean> =>
  mod?.updateActivity(state) ?? Promise.resolve(false);

export const stopNavActivity = (): Promise<boolean> =>
  mod?.endActivity() ?? Promise.resolve(false);
