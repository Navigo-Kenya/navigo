// hooks/useNavigoIndoor.ts
//
// The state of the Navigo indoor map. Going inside is always a choice:
//
//   - nearby: zoomed in close to a venue, the map offers to go in ("Go
//     inside Sarit Centre"); the street map keeps the building as it is
//     outside (its 3D model, when it has one);
//   - inside: entered (that offer, "Inside" on a sheet, a shop's
//     directions). The building becomes the map: its floors, the street
//     around it quieted, the camera at the plans' own bearing, and the way
//     through it, floor to floor.
//
// It also holds the way through: from (an entrance, a shop, a spot), to (a
// shop, a point), a profile (any way, no stairs, step-free), and the route
// and its steps, computed on the phone by the indoor router after the
// current animation frame so a tap never stutters.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { InteractionManager } from "react-native";
import { VenueService, type IndoorVenue } from "@/services/venues";
import { isRoute, routerFor, type IndoorPlace, type IndoorProfile, type IndoorRoute, type RouteFailure } from "@/services/indoorNav/router";
import { stepsOf, type IndoorStep } from "@/services/indoorNav/steps";
import { useIndoorVenue } from "@/hooks/useIndoorVenue";
import { defaultLevel, featureLabel, metersBetween, pickVenue } from "@/utils/indoor";

/** Below this zoom an entered venue lets go (you've zoomed back out to the city). */
const LEAVE_ZOOM = 14.6;

export interface NamedPlace {
  place: IndoorPlace;
  name: string;
}

export interface IndoorEntrance extends NamedPlace {
  featureId: string;
  levelId: string;
  at: [number, number];
  main: boolean;
}

export interface NavigoIndoor {
  /** The venue you're inside, or null outside. */
  venue: IndoorVenue | null;
  /** Outside, the venue the map is close to: the one it offers to go into. */
  nearby: IndoorVenue | null;
  levelId: string | null;
  setLevelId: (id: string) => void;
  inside: boolean;
  /** Enter the venue nearest a point (a sheet's "Inside"); resolves with it, or null when there's none. */
  enterAt: (lat: number, lng: number) => Promise<IndoorVenue | null>;
  /** Enter the venue nearby. */
  enter: () => void;
  exit: () => void;
  entrances: IndoorEntrance[];
  from: NamedPlace | null;
  to: NamedPlace | null;
  profile: IndoorProfile;
  setFrom: (p: NamedPlace) => void;
  setProfile: (p: IndoorProfile) => void;
  /** Directions to a space or point of the venue (from the best entrance unless a start is set). */
  directionsTo: (featureId: string) => void;
  clearDirections: () => void;
  route: IndoorRoute | null;
  failure: RouteFailure | null;
  computing: boolean;
  steps: IndoorStep[];
}

export function useNavigoIndoor(
  center: { lat: number; lng: number } | null,
  zoom: number,
  enabled: boolean,
  me: { lat: number; lng: number } | null,
): NavigoIndoor {
  const peek = useIndoorVenue(center, zoom, enabled);
  const [entered, setEntered] = useState<IndoorVenue | null>(null);
  const venue = enabled ? entered : null;
  const inside = !!venue;
  const nearby = enabled && !entered ? peek.venue : null;

  // The floor, remembered per venue.
  const [picked, setPicked] = useState<Record<string, string>>({});
  const uuid = venue?.venue.uuid ?? null;
  const own = uuid ? picked[uuid] : undefined;
  const levelId = venue ? (own && venue.levels.some((l) => l.id === own) ? own : defaultLevel(venue)) : null;
  const setLevelId = useCallback((id: string) => {
    if (uuid) setPicked((p) => (p[uuid] === id ? p : { ...p, [uuid]: id }));
  }, [uuid]);

  // Directions.
  const [from, setFromState] = useState<NamedPlace | null>(null);
  const [to, setTo] = useState<NamedPlace | null>(null);
  const [profile, setProfile] = useState<IndoorProfile>("default");
  const [result, setResult] = useState<{ key: string; route: IndoorRoute | null; failure: RouteFailure | null } | null>(null);

  const clearDirections = useCallback(() => { setTo(null); setFromState(null); setResult(null); }, []);
  const exit = useCallback(() => { setEntered(null); clearDirections(); }, [clearDirections]);

  // A new venue means new directions.
  const lastUuid = useRef(uuid);
  useEffect(() => {
    if (lastUuid.current !== uuid) { lastUuid.current = uuid; setTo(null); setFromState(null); setResult(null); }
  }, [uuid]);

  // Zoomed back out to the city: leave (only once the camera has been close, so the flight in doesn't count).
  const beenClose = useRef(false);
  useEffect(() => {
    if (!entered) { beenClose.current = false; return; }
    if (zoom >= 16) beenClose.current = true;
    else if (beenClose.current && zoom < LEAVE_ZOOM) exit();
  }, [entered, zoom, exit]);
  useEffect(() => {
    if (!enabled && entered) exit();
  }, [enabled, entered, exit]);

  const enter = useCallback(() => { if (peek.venue) setEntered(peek.venue); }, [peek.venue]);

  const enterAt = useCallback(async (lat: number, lng: number) => {
    const d = 0.004;
    const near = pickVenue(await VenueService.inView(lat - d, lng - d, lat + d, lng + d), { lat, lng }, 300);
    if (!near) return null;
    const snap = await VenueService.get(near.id, near.version);
    setEntered(snap);
    return snap;
  }, []);

  /** The venue's ways in, named the way people know them; the main ones first. */
  const entrances = useMemo<IndoorEntrance[]>(() => {
    if (!venue) return [];
    const out: IndoorEntrance[] = [];
    for (const f of venue.features.features) {
      const p = f.properties;
      if (p.kind !== "opening" || !p.category.startsWith("pedestrian") || f.geometry.type !== "LineString") continue;
      const c = f.geometry.coordinates;
      const mid = c[Math.floor(c.length / 2)] as [number, number];
      const level = venue.levels.find((l) => l.id === p.level);
      const label = p.name ?? featureLabel(venue, p);
      const name = level && venue.levels.length > 1 && !p.name ? `${label}, ${level.short_name}` : label;
      out.push({ place: { featureId: p.id }, name, featureId: p.id, levelId: p.level, at: [mid[0], mid[1]], main: p.category === "pedestrian.principal" });
    }
    return out.sort((a, b) => Number(b.main) - Number(a.main) || a.name.localeCompare(b.name));
  }, [venue]);

  /** Where to start when the rider hasn't said: the entrance nearest them, else the main one. */
  const bestStart = useCallback((): NamedPlace | null => {
    if (!venue) return null;
    if (me && entrances.length) {
      const nearest = [...entrances].sort((a, b) =>
        metersBetween(me, { lat: a.at[1], lng: a.at[0] }) - metersBetween(me, { lat: b.at[1], lng: b.at[0] }))[0];
      // Further than a short walk away, GPS isn't saying which door: use the main one.
      if (metersBetween(me, { lat: nearest.at[1], lng: nearest.at[0] }) < 400) return nearest;
    }
    if (entrances.length) return entrances[0];
    const lvl = defaultLevel(venue);
    const pt = venue.venue.display_point?.coordinates;
    return lvl && pt ? { place: { levelId: lvl, at: [pt[0], pt[1]] }, name: venue.venue.name } : null;
  }, [venue, me, entrances]);

  const directionsTo = useCallback((featureId: string) => {
    if (!venue) return;
    const f = venue.features.features.find((x) => x.properties.id === featureId);
    if (!f) return;
    const tenant = venue.occupants.find((o) => o.unit === featureId)?.name;
    setEntered((e) => e ?? venue);
    setTo({ place: { featureId }, name: tenant ?? featureLabel(venue, f.properties) });
    setFromState((cur) => cur ?? bestStart());
  }, [venue, bestStart]);

  const setFrom = useCallback((p: NamedPlace) => setFromState(p), []);

  // The route, computed after the current interactions (the sheet opening, the floor changing).
  const key = venue && from && to ? `${venue.venue.uuid}|${JSON.stringify(from.place)}|${JSON.stringify(to.place)}|${profile}` : null;
  useEffect(() => {
    if (!key || !venue || !from || !to) return;
    let live = true;
    const task = InteractionManager.runAfterInteractions(() => {
      const r = routerFor(venue).route(from.place, to.place, profile);
      if (!live) return;
      setResult(isRoute(r) ? { key, route: r, failure: null } : { key, route: null, failure: r });
    });
    return () => { live = false; task.cancel(); };
  }, [key, venue, from, to, profile]);

  const current = result && result.key === key ? result : null;
  const route = current?.route ?? null;
  const steps = useMemo(
    () => (venue && route && from && to ? stepsOf(venue, routerFor(venue), route, { from: from.name, to: to.name }) : []),
    [venue, route, from, to],
  );

  return {
    venue,
    nearby,
    levelId,
    setLevelId,
    inside,
    enterAt,
    enter,
    exit,
    entrances,
    from,
    to,
    profile,
    setFrom,
    setProfile,
    directionsTo,
    clearDirections,
    route,
    failure: current?.failure ?? null,
    computing: !!key && !current,
    steps,
  };
}
