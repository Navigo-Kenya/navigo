// services/kwameContext.ts
//
// What goes with each message to Kwame, wherever it's sent from (the chat,
// voice mode, the dock): where the rider is, the voice, the live trip and the
// calendar. What the rider switched off in "What Kwame knows" stays on the
// phone. Position and calendar are refreshed in the background (`warmUp`), so
// sending never waits for them.
import * as Location from "expo-location";
import { getUpcomingCalendarEvents } from "@/services/calendarContext";
import { useKwameSettingsStore } from "@/store/kwameSettingsStore";
import { useNavStateStore, type LiveNavSnapshot } from "@/store/navStateStore";
import type { KwameExtras } from "@/store/kwameStore";

let here: { lat: number; lng: number } | null = null;
let calendar: unknown[] | null = null;
let warmedAt = 0;
/** Position and calendar are kept this long before `warmUp` reads them again. */
const FRESH_MS = 60_000;

/** Reads the rider's position and calendar again (quietly; nothing is asked). */
export async function warmUp(force = false): Promise<void> {
  if (!force && Date.now() - warmedAt < FRESH_MS) return;
  warmedAt = Date.now();
  const { sources } = useKwameSettingsStore.getState().settings;
  const jobs: Promise<unknown>[] = [];
  if (sources.location) {
    jobs.push((async () => {
      try {
        const { status } = await Location.getForegroundPermissionsAsync();
        if (status !== "granted") return;
        const last = await Location.getLastKnownPositionAsync();
        if (last) here = { lat: last.coords.latitude, lng: last.coords.longitude };
        const now = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        here = { lat: now.coords.latitude, lng: now.coords.longitude };
      } catch {}
    })());
  }
  if (sources.calendar) {
    jobs.push(getUpcomingCalendarEvents().then((ev) => { calendar = ev.length ? ev : null; }).catch(() => {}));
  }
  await Promise.all(jobs);
}

/** A position the rider just shared ("Share my location"): exact, and fresh. */
export function setHere(lat: number, lng: number) {
  here = { lat, lng };
}

export const voiceSettingsOf = () => {
  const s = useKwameSettingsStore.getState().settings;
  return { voice: s.voice ?? undefined, voice_name: s.voiceName, speaking_rate: s.speakingRate, pitch: s.pitch, language_code: s.languageCode, response_style: s.responseStyle };
};

export const onTrip = (nav: LiveNavSnapshot) => nav.tripStatus !== "IDLE" && nav.tripStatus !== "ARRIVED";

/** The live trip, as the api's prompt reads it (KwamePrompt::navBlock). */
export function navContext(nav: LiveNavSnapshot): Record<string, unknown> | null {
  if (!onTrip(nav)) return null;
  return {
    trip_status: nav.tripStatus, destination: nav.destination, next_instruction: nav.nextInstruction,
    segment_mode: nav.currentSegmentMode, current_line: nav.currentLine, stops_remaining: nav.stopsRemaining,
    current_stop: nav.currentStopName, remaining_m: nav.remainingDistanceM,
    eta: nav.etaIso ? new Date(nav.etaIso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : null,
  };
}

/** Everything that goes with a message. */
export function kwameExtras(): KwameExtras {
  const nav = navContext(useNavStateStore.getState().snapshot);
  const { sources } = useKwameSettingsStore.getState().settings;
  const context: Record<string, unknown> = {};
  if (nav) context.nav = nav;
  if (calendar && sources.calendar) context.calendar_events = calendar;
  return {
    lat: sources.location ? here?.lat : undefined,
    lng: sources.location ? here?.lng : undefined,
    voice_settings: voiceSettingsOf(),
    context: Object.keys(context).length ? context : undefined,
  };
}
