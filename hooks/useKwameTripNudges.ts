// hooks/useKwameTripNudges.ts
//
// Kwame's word during a trip (services/kwameTripNudges): a report on the road
// ahead of the rider's matatu, or a long wait at the stage. Mounted with the
// map, which owns the trip. Shows in the dock's bubble; with the app in the
// background, as a notification too. Off when the rider switched "During a
// trip" off in What Kwame knows.
import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import * as Haptics from "expo-haptics";
import { showKwameNudge } from "@/services/notifications";
import {
  freshMemory,
  hazardNudge,
  remember,
  waitNudge,
  type NudgeMemory,
  type TripNudge,
} from "@/services/kwameTripNudges";
import { useKwameNudgeStore } from "@/store/kwameNudgeStore";
import { useKwameSettingsStore } from "@/store/kwameSettingsStore";
import { useNavStateStore } from "@/store/navStateStore";

type Hazard = { id: string; type: string; aheadM: number | null; passed: boolean } | null;

/** How often a wait is checked (only while waiting). */
const WAIT_CHECK_MS = 60_000;

export function useKwameTripNudges(hazard: Hazard): void {
  const enabled = useKwameSettingsStore((st) => st.settings.proactive.trip);
  const status = useNavStateStore((st) => st.snapshot.tripStatus);
  const mode = useNavStateStore((st) => st.snapshot.currentSegmentMode);
  const line = useNavStateStore((st) => st.snapshot.currentLine);
  const stopName = useNavStateStore((st) => st.snapshot.currentStopName);

  const memory = useRef<NudgeMemory>(freshMemory());
  const waitingSince = useRef<number | null>(null);

  const say = (n: TripNudge) => {
    const now = Date.now();
    memory.current = remember(memory.current, n, now);
    useKwameNudgeStore.getState().show(n);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    if (AppState.currentState !== "active") showKwameNudge(n.text).catch(() => {});
  };

  // A new trip starts with a clean slate; the bubble goes with the trip.
  useEffect(() => {
    if (status === "IDLE" || status === "ARRIVED") {
      memory.current = freshMemory();
      waitingSince.current = null;
      useKwameNudgeStore.getState().dismiss();
    }
    waitingSince.current = status === "WAITING_FOR_BUS" ? (waitingSince.current ?? Date.now()) : null;
  }, [status]);

  // A report ahead.
  useEffect(() => {
    if (!enabled || !hazard) return;
    const n = hazardNudge(hazard, { mode, line, now: Date.now() }, memory.current);
    if (n) say(n);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, hazard?.id, hazard?.passed, mode, line]);

  // A long wait: checked once a minute, only while waiting.
  useEffect(() => {
    if (!enabled || status !== "WAITING_FOR_BUS") return;
    const t = setInterval(() => {
      const n = waitNudge({ status, waitingSince: waitingSince.current, stopName, line, now: Date.now() }, memory.current);
      if (n) say(n);
    }, WAIT_CHECK_MS);
    return () => clearInterval(t);
  }, [enabled, status, stopName, line]);
}
