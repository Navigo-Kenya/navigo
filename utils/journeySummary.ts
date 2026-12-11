// utils/journeySummary.ts
//
// A finished journey, frozen at the moment of arrival for the "You've arrived"
// screen (app/journey-complete.tsx). The live journey store is cleared right
// after arrival, so the screen must never read it: this snapshot is all it gets.
import type { Route, RouteSegment } from "@/services/route";
import { journeyModeOf } from "@/services/navProfile";
import { newTripId, type TripLeg, type TripMode, type TripPayload } from "@/utils/tripTypes";
import { pathForSending, pathLength, type LatLngPair } from "@/utils/tripPath";

export interface FinishedLeg {
  mode: RouteSegment["mode"];
  /** The line's short name ("46"), for rides. */
  line: string | null;
  color: string | null;
  minutes: number;
}

export interface FinishedJourney {
  /** Unique per arrival, so one arrival opens the screen once. */
  key: string;
  toName: string;
  fromName: string | null;
  arrivedAt: number;
  /** Door to door, measured, when we know when it started (null otherwise). */
  minutes: number | null;
  distanceM: number | null;
  legs: FinishedLeg[];
  /** The whole fare we estimated, when every ride had one. */
  fare: { amount: number; currency: string } | null;
  summary: string | null;
  /** Rode something (a matatu, a train…), so there's a ride and a fare to ask about. */
  transit: boolean;
  /** Arrived, or ended by the rider before the destination. */
  status: "arrived" | "ended";
  startedAt: number | null;
  /** The journey's planned door-to-door time. */
  plannedMinutes: number | null;
  /** The way the rider went (simplified), and how long it was. */
  path: LatLngPair[];
  travelledM: number | null;
  /** For "My trips" (null: too short to keep, or never started). */
  trip: TripPayload | null;
}

type JourneyLike = {
  fromLoc?: { name?: string | null; lat?: number | null; lng?: number | null } | null;
  toLoc?: { name?: string | null; lat?: number | null; lng?: number | null } | null;
  route?: Partial<Pick<Route, "segments" | "total_distance" | "total_duration" | "summary" | "category">> | null;
} | null | undefined;

const STREET = new Set<RouteSegment["mode"]>(["WALK", "BICYCLE", "CAR", "MOTORBIKE"]);
const TWELVE_HOURS = 12 * 60 * 60 * 1000;

/** A trip worth keeping in "My trips": started, and gone somewhere. */
const MIN_TRIP_MS = 60_000;
const MIN_TRIP_M = 150;

export function summarizeJourney(
  j: JourneyLike,
  startedAt: number | null,
  now = Date.now(),
  how: { status?: "arrived" | "ended"; path?: LatLngPair[] } = {},
): FinishedJourney | null {
  if (!j) return null;
  const segs = (j.route?.segments ?? []).filter(Boolean) as RouteSegment[];

  // Legs, with back-to-back walks joined ("walk 4 min", not "walk 1, walk 3").
  const legs: FinishedLeg[] = [];
  for (const s of segs) {
    const minutes = Math.max(1, Math.round((Number(s.duration) || 0) / 60));
    const prev = legs[legs.length - 1];
    if (prev && prev.mode === "WALK" && s.mode === "WALK") { prev.minutes += minutes; continue; }
    const ride = !STREET.has(s.mode);
    legs.push({
      mode: s.mode,
      line: ride ? (s.route_name?.trim() || null) : null,
      color: ride ? normColor(s.route_color) : null,
      minutes,
    });
  }

  const rides = segs.filter((s) => !STREET.has(s.mode));
  const fared = rides.filter((s) => s.fare && Number.isFinite(Number(s.fare.amount)));
  const currency = fared[0]?.fare?.currency ?? "KES";
  const fare = rides.length > 0 && fared.length === rides.length && fared.every((s) => s.fare!.currency === currency)
    ? { amount: Math.round(fared.reduce((sum, s) => sum + Number(s.fare!.amount), 0)), currency }
    : null;

  const took = startedAt ? now - startedAt : NaN;
  const status = how.status ?? "arrived";
  const path = how.path && how.path.length >= 2 ? pathForSending(how.path) : [];
  const travelledM = path.length >= 2 ? Math.round(pathLength(path)) : null;
  const plannedS = Number(j.route?.total_duration);
  const plannedMinutes = Number.isFinite(plannedS) && plannedS > 0 ? Math.max(1, Math.round(plannedS / 60)) : null;
  const distanceM = Number.isFinite(Number(j.route?.total_distance)) ? Number(j.route?.total_distance) : null;
  const keep = !!startedAt && took >= MIN_TRIP_MS && took < TWELVE_HOURS
    && (status === "arrived" || (travelledM ?? 0) >= MIN_TRIP_M);
  const trip: TripPayload | null = keep ? {
    client_id: newTripId(),
    status,
    mode: tripModeOf(j.route),
    from: { name: j.fromLoc?.name?.trim() || null, lat: num(j.fromLoc?.lat), lng: num(j.fromLoc?.lng) },
    to: { name: j.toLoc?.name?.trim() || "Destination", lat: num(j.toLoc?.lat), lng: num(j.toLoc?.lng) },
    started_at: new Date(startedAt!).toISOString(),
    ended_at: new Date(now).toISOString(),
    planned_s: Number.isFinite(plannedS) && plannedS > 0 ? Math.round(plannedS) : null,
    distance_m: distanceM != null ? Math.round(distanceM) : null,
    legs: tripLegs(segs),
    fare,
    path: path.length >= 2 ? path : null,
  } : null;
  return {
    key: `${now}`,
    toName: j.toLoc?.name?.trim() || "your destination",
    fromName: j.fromLoc?.name?.trim() || null,
    arrivedAt: now,
    minutes: Number.isFinite(took) && took > 0 && took < TWELVE_HOURS ? Math.max(1, Math.round(took / 60000)) : null,
    distanceM,
    legs,
    fare,
    summary: j.route?.summary ?? null,
    transit: rides.length > 0,
    status,
    startedAt,
    plannedMinutes,
    path,
    travelledM,
    trip,
  };
}

const num = (v: unknown): number | null => (v != null && Number.isFinite(Number(v)) ? Number(v) : null);

function tripModeOf(route: NonNullable<JourneyLike>["route"]): TripMode {
  const m = journeyModeOf(route ? { category: route.category, segments: route.segments ?? [] } : null);
  return m === "car" || m === "motorbike" || m === "bicycle" || m === "walk" ? m : "transit";
}

/** The legs as planned, for "My trips": back-to-back walks joined. */
function tripLegs(segs: RouteSegment[]): TripLeg[] {
  const out: TripLeg[] = [];
  for (const s of segs) {
    const minutes = Math.max(1, Math.round((Number(s.duration) || 0) / 60));
    const prev = out[out.length - 1];
    if (prev && prev.mode === "WALK" && s.mode === "WALK") {
      prev.minutes = (prev.minutes ?? 0) + minutes;
      prev.to = (s as any).to?.name ?? prev.to;
      continue;
    }
    const ride = !STREET.has(s.mode);
    out.push({
      mode: String(s.mode),
      line: ride ? (s.route_name?.trim() || null) : null,
      color: ride ? normColor(s.route_color) : null,
      from: (s as any).from?.name ?? null,
      to: (s as any).to?.name ?? null,
      minutes,
    });
  }
  return out.slice(0, 20);
}

function normColor(c: string | null | undefined): string | null {
  if (!c) return null;
  const h = c.startsWith("#") ? c.slice(1) : c;
  return /^[0-9a-f]{6}$/i.test(h) ? `#${h}` : null;
}
