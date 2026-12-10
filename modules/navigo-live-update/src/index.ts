// modules/navigo-live-update: the journey as an Android 16 Live Update (a chip
// in the status bar, the trip as a track at the top of the shade). Older
// Android keeps the notifee notification (services/liveActivity).
import { requireOptionalNativeModule } from "expo-modules-core";
import { Platform } from "react-native";

export interface LiveUpdateState {
  phase: string;
  title: string;
  subtitle: string;
  destination: string;
  /** "Arrive 12:45 PM", or "". */
  arrive: string;
  shortText: string;
  glyph: string;
  lineColor: string;
  progress: number;
  legEnds: number[];
  legColors: string[];
}

const mod = Platform.OS === "android"
  ? requireOptionalNativeModule<{ isSupported(): boolean; show(state: LiveUpdateState): boolean; cancel(): void }>("NavigoLiveUpdate")
  : null;

/** Android 16+, on a build with the module. */
export function isLiveUpdateSupported(): boolean {
  try { return !!mod?.isSupported(); } catch { return false; }
}

/** Shows or updates the journey's Live Update. False when it couldn't. */
export function showLiveUpdate(state: LiveUpdateState): boolean {
  try { return !!mod?.show(state); } catch { return false; }
}

export function cancelLiveUpdate(): void {
  try { mod?.cancel(); } catch {}
}
