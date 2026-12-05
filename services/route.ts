// services/route.ts
import type { AlongLandmark, Landmark } from "@/utils/landmarks";
import type { UnifiedLocation } from "@/store/journeyStore";
import { fetchApi } from "./apiClient";

export interface WalkStep {
  instruction: string;
  note?: string | null;
  distance: number;
  duration?: number;
  lat: number;
  lng: number;
  /** Landmark at this manoeuvre ("after Java House"). */
  landmark?: Landmark | null;
}

export interface RouteStop {
  stop_id?: string | null;
  stop_code?: string | null;
  platform_code?: string | null;
  name: string;
  lat: number;
  lng: number;
}

export interface SegmentFare {
  amount: number;
  currency: string;
  confidence: "exact" | "zone";
}

export interface NextDepartureItem {
  departure_time: string;
  eta_seconds: number;
  eta_label: string;
  /** Stops the trip still serves before this one (null for headway-based trips). */
  stops_away: number | null;
  /** No occupancy feed yet: always null for now, never invented. */
  crowding: "Empty" | "Comfy" | "Busy" | null;
  headsign?: string | null;
  /** Set for headway-based trips ("every 15 min"). */
  headway_secs?: number | null;
  source?: "schedule" | "frequency";
}

export interface TrafficSegment {
  congestion: "low" | "moderate" | "heavy";
  color: string; // "#16A34A" | "#FACC15" | "#EF4444"
  coordinates: [number, number][]; // [[lat, lng], ...]
}

/** A walking-path warning riders reported on this walking leg (API WalkwayService). */
export interface WalkwayWarning {
  id: string;
  /** API type: unsafe, no_sidewalk, dark, flooded, muddy, blocked, construction, broken, stairs. */
  type: string;
  label: string;
  note: string | null;
  /** Metres from the start of the leg. */
  along_m: number;
  confirmations: number;
}

export interface RouteSegment {
  /** Walking legs only: path warnings on this leg, in walking order. */
  walkway_warnings?: WalkwayWarning[];
  mode: "WALK" | "BUS" | "BRT" | "TRAM" | "SUBWAY" | "RAIL" | "FERRY" | "BICYCLE" | "CAR" | "MOTORBIKE";
  route_type?: number | null;
  mode_badge?: string;
  duration: number;
  distance: number;
  route_id?: string | null;
  route_name?: string;
  route_long_name?: string | null;
  headsign?: string | null;
  agency_name?: string | null;
  route_color?: string | null;
  route_text_color?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  polyline?: string;
  coordinates: [number, number][];
  walk_steps: WalkStep[];
  stops?: RouteStop[];
  stop_count?: number;
  next_departures?: NextDepartureItem[];
  traffic_segments?: TrafficSegment[];
  /** Matatu / BRT leg timed with live traffic (only when the API checked it). */
  traffic?: LegTraffic | null;
  from: {
    stop_id?: string | null;
    stop_code?: string | null;
    platform_code?: string | null;
    name: string;
    lat: number;
    lng: number;
    /** Where to board ("opposite Sarit Centre"); older payloads send a string. */
    landmark?: Landmark | string | null;
  };
  to: {
    stop_id?: string | null;
    stop_code?: string | null;
    platform_code?: string | null;
    name: string;
    lat: number;
    lng: number;
    /** Where to alight ("just after Oryx Energies"). */
    landmark?: Landmark | null;
  };
  /** Landmarks passed on this transit leg, in order. */
  landmarks_along?: AlongLandmark[];
  fare?: SegmentFare | null;
}

export interface Route {
  polyline_encoding: "google";
  is_ai_derived?: boolean;
  type: "direct" | "transfer";
  category?: "bus" | "rail" | "mixed" | "walk" | "bicycle" | "car" | "motorbike";
  primary_modes?: string[];
  transfer_count?: number;
  departure_time?: string | null;
  arrival_time?: string | null;
  /** Transit: the departure with its date (ISO 8601), for "tomorrow". */
  departure_at?: string | null;
  /**
   * "next_departures": nothing left in the requested window (late at night,
   * a line that runs a few times a day), so these are the next ones found.
   */
  schedule_notice?: string | null;
  /** Client only: which "Later departures" page it came from (0 = first). */
  page?: number;
  summary: string;
  total_duration: number;
  total_walk_distance: number;
  total_distance: number;
  /** Street modes: the option(s) this route answers ("Fastest · Safest", "No tolls"). */
  route_badge?: string | null;
  route_options?: string[];
  /** Cars on the Nairobi Expressway: estimated toll for the distance on it. */
  toll?: { estimate_kes: number; distance_m: number | null } | null;
  /**
   * Car / boda: live traffic (TomTom) and incidents on this route. Transit:
   * only { source, live, delay_s }, the total of its legs' `traffic`.
   */
  traffic?: RouteTraffic | null;
  /** Boda boda: typical street fare range (negotiated, so an estimate). */
  fare?: { currency: "KES"; min: number; max: number; typical: number; estimate: true } | null;
  segments: RouteSegment[];
  safety?: { score: number; safer: boolean };
}

export interface TrafficIncident {
  source: "tomtom";
  type: "jam" | "accident" | "road_closed" | "lane_closed" | "roadworks" | "flooding" | "broken_down_vehicle" | "incident";
  description: string;
  from: string | null;
  to: string | null;
  road: string | null;
  length_m: number | null;
  delay_s: number | null;
}

export interface RouteTraffic {
  /** "tomtom" when timed live; "reports" when only community reports colour it. */
  source: "tomtom" | "reports" | null;
  live: boolean;
  level: "low" | "moderate" | "heavy" | null;
  /** Extra time compared with empty roads. */
  delay_s: number | null;
  /** Compared with a usual day at this hour (negative = quicker than usual). */
  vs_typical_s: number | null;
  free_flow_s: number | null;
  /** Up to 5, biggest delay first. */
  incidents: TrafficIncident[];
}

/**
 * A transit leg compared with a usual day at this hour. `delay_s` is the extra
 * time already added to the leg's times (0 = usual traffic); `note` is set
 * only when there is a delay: "~7 min slower than usual: stationary traffic
 * on Thika Road".
 */
export interface LegTraffic {
  source: "tomtom";
  delay_s: number;
  level: "low" | "moderate" | "heavy" | null;
  note: string | null;
  incident?: Omit<TrafficIncident, "source"> | null;
}

export type JourneyMode = "transit" | "bus" | "rail" | "walk" | "bicycle" | "car" | "motorbike";

function getLocalDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getLocalTime(): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Africa/Nairobi",
  }).formatToParts(new Date());

  const hour = parts.find((p) => p.type === "hour")?.value ?? "12";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  const ampm = (
    parts.find((p) => p.type === "dayPeriod")?.value ?? "AM"
  ).toLowerCase();

  return `${hour}:${minute}${ampm}`;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * The notice above journeys found after an empty window (schedule_notice
 * "next_departures"): "No departures at that time. These are the next ones,
 * from 5:51 AM tomorrow." Null when the journeys answer the time asked.
 * `requestedDate` is 'YYYY-MM-DD' (today when not given). Times are local to
 * the departure (the API's ISO times carry their offset).
 */
export function nextDeparturesNotice(routes: Route[], requestedDate?: string): string | null {
  if (!routes.some((r) => r.schedule_notice === "next_departures")) return null;
  const firsts = routes.map((r) => r.departure_at).filter((d): d is string => !!d).sort();
  const first = firsts[0];
  if (!first) return "No departures at that time. These are the next ones.";
  const [datePart, timePart] = first.split("T");
  const [h, m] = timePart.slice(0, 5).split(":").map(Number);
  const clock = `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  const asked = requestedDate ?? getLocalDate();
  const days = Math.round((Date.parse(`${datePart}T12:00:00Z`) - Date.parse(`${asked}T12:00:00Z`)) / 86400000);
  const when = days <= 0 ? "" : days === 1 ? " tomorrow" : ` on ${WEEKDAYS[new Date(`${datePart}T12:00:00Z`).getUTCDay()]}`;
  return `No departures at that time. These are the next ones, from ${clock}${when}.`;
}

/** Journeys of a new "Later departures" page that the list doesn't already show. */
export function appendJourneyPage(current: Route[], next: Route[], page: number): Route[] {
  const key = (r: Route) => `${r.summary}|${r.departure_at ?? r.departure_time ?? ""}`;
  const seen = new Set(current.map(key));
  return [...current, ...next.filter((r) => !seen.has(key(r))).map((r) => ({ ...r, page }))];
}

export interface JourneyPage {
  routes: Route[];
  /** The next window of departures ("Later departures"); null when none. */
  nextCursor: string | null;
}

export const RouteService = {
  async calculateJourney(
    fromLoc: UnifiedLocation,
    toLoc: UnifiedLocation,
    maxWalkMeters?: number,
    mode: JourneyMode = "transit",
    customTime?: { date?: string; time?: string; arriveBy?: boolean }
  ): Promise<Route[]> {
    const page = await RouteService.calculateJourneyPage(fromLoc, toLoc, maxWalkMeters, mode, customTime);
    return page.routes;
  },

  /**
   * One page of journeys. Pass the previous page's `nextCursor` (with the same
   * endpoints, mode and time) for the departures after it.
   */
  async calculateJourneyPage(
    fromLoc: UnifiedLocation,
    toLoc: UnifiedLocation,
    maxWalkMeters?: number,
    mode: JourneyMode = "transit",
    customTime?: { date?: string; time?: string; arriveBy?: boolean },
    pageCursor?: string | null
  ): Promise<JourneyPage> {
    const payload: Record<string, unknown> = {
      from: { lat: fromLoc.lat, lng: fromLoc.lng },
      to: { lat: toLoc.lat, lng: toLoc.lng },
      date: customTime?.date ?? getLocalDate(),
      time: customTime?.time ?? getLocalTime(),
      mode,
    };
    if (customTime?.arriveBy !== undefined) {
      payload.arrive_by = customTime.arriveBy;
    }
    if (maxWalkMeters !== undefined) payload.max_walk_distance = maxWalkMeters;
    if (pageCursor) payload.page_cursor = pageCursor;

    try {
      const data = await fetchApi<{ data: Route[]; next_page_cursor?: string | null }>("/journey/calculate", {
        method: "POST",
        body: JSON.stringify(payload),
        // Transit planning can take ~5-8 s cold (OTP + walk legs), and an
        // empty window moves forward a few pages: 15 s was too tight.
        timeout: 30000,
      });
      return { routes: data.data ?? [], nextCursor: data.next_page_cursor ?? null };
    } catch (error: any) {
      if (error?.status === 503) {
        throw new Error(
          error.message ??
            "Route planning is temporarily unavailable. Please try again in a moment."
        );
      }
      throw error;
    }
  },

  /**
   * Best time to leave for a car / boda route: its roads timed now (live) and
   * at 4 later departures, up to ~2 h ahead. Sends the route's own geometry,
   * thinned (the API reconstructs the route from it).
   */
  async getDepartureTimes(route: Route): Promise<DepartureAdvice> {
    const coords = route.segments?.[0]?.coordinates ?? [];
    const step = Math.max(1, Math.ceil(coords.length / 300));
    const thinned = coords.filter((_, i) => i % step === 0);
    const last = coords[coords.length - 1];
    if (last && thinned[thinned.length - 1] !== last) thinned.push(last);

    const res = await fetchApi<{ data: DepartureAdvice }>("/journey/departure-times", {
      method: "POST",
      body: JSON.stringify({ coordinates: thinned }),
      timeout: 15000,
    });
    return res.data;
  },
};

export interface DepartureSlot {
  label: string; // "Now", "6:45 PM"
  depart_at: string;
  arrive_label: string;
  duration_s: number;
  vs_now_s: number;
  live: boolean;
  /** 0–1: this departure's time over the slowest one checked. */
  relative: number;
}

export interface DepartureAdvice {
  /** "Leave at 6:45 PM to save 9 min", "Now is a good time to leave"… */
  advice: string;
  best_index: number;
  saves_s: number;
  slots: DepartureSlot[];
}