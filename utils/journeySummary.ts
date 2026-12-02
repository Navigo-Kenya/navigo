// utils/journeySummary.ts
//
// A finished journey, frozen at the moment of arrival for the "You've arrived"
// screen (app/journey-complete.tsx). The live journey store is cleared right
// after arrival, so the screen must never read it: this snapshot is all it gets.
import type { Route, RouteSegment } from "@/services/route";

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
}

type JourneyLike = {
  fromLoc?: { name?: string | null } | null;
  toLoc?: { name?: string | null } | null;
  route?: Partial<Pick<Route, "segments" | "total_distance" | "summary">> | null;
} | null | undefined;

const STREET = new Set<RouteSegment["mode"]>(["WALK", "BICYCLE", "CAR", "MOTORBIKE"]);
const TWELVE_HOURS = 12 * 60 * 60 * 1000;

export function summarizeJourney(j: JourneyLike, startedAt: number | null, now = Date.now()): FinishedJourney | null {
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
  return {
    key: `${now}`,
    toName: j.toLoc?.name?.trim() || "your destination",
    fromName: j.fromLoc?.name?.trim() || null,
    arrivedAt: now,
    minutes: Number.isFinite(took) && took > 0 && took < TWELVE_HOURS ? Math.max(1, Math.round(took / 60000)) : null,
    distanceM: Number.isFinite(Number(j.route?.total_distance)) ? Number(j.route?.total_distance) : null,
    legs,
    fare,
    summary: j.route?.summary ?? null,
    transit: rides.length > 0,
  };
}

function normColor(c: string | null | undefined): string | null {
  if (!c) return null;
  const h = c.startsWith("#") ? c.slice(1) : c;
  return /^[0-9a-f]{6}$/i.test(h) ? `#${h}` : null;
}
