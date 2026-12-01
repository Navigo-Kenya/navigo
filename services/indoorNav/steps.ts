// services/indoorNav/steps.ts
//
// A route in words, the way someone who knows the building would say it:
// "Walk 40 m to the escalator by Mr Price Home", "Take the escalator up to
// Level 2", "Walk 25 m to AA Kenya: it's on your left". Landmarks are the
// nearest named shop to where something happens, never the destination.
import type { IndoorVenue } from "@/services/venues";
import { centroid, dist, ringsOf, toXY, type LngLat, type XY } from "./geo";
import type { IndoorRoute, IndoorRouter } from "./router";

export type IndoorStepKind = "start" | "walk" | "connector" | "arrive";

export interface IndoorStep {
  id: string;
  kind: IndoorStepKind;
  levelId: string;
  text: string;
  detail?: string;
  /** Where the camera goes for this step. */
  at: LngLat;
  /** A navigo-icons name. */
  icon: string;
  meters?: number;
  /** A floor change: the floor it takes you to, and where you step off. */
  toLevelId?: string;
  toAt?: LngLat;
}

/** Riders in Kenya say "lift". */
const CONNECTOR_NAME: Record<string, string> = { elevator: "lift", escalator: "escalator", stairs: "stairs", ramp: "ramp" };
const CONNECTOR_ICON: Record<string, string> = { elevator: "elevator", escalator: "escalator-up", stairs: "stairs", ramp: "ramp" };

/** "a few metres", "35 m", "120 m": rounded the way people estimate. */
export function metresText(m: number): string {
  if (m < 8) return "a few metres";
  if (m < 100) return `${Math.round(m / 5) * 5} m`;
  return `${Math.round(m / 10) * 10} m`;
}

export function minutesText(seconds: number): string {
  const min = Math.max(1, Math.round(seconds / 60));
  return min === 1 ? "1 min" : `${min} min`;
}

interface Named {
  levelId: string;
  name: string;
  xy: XY;
  featureId: string;
}

/** Every named space (by its tenant's name first), per venue snapshot. */
const namedCache = new WeakMap<IndoorVenue, Named[]>();
function namedSpaces(venue: IndoorVenue, router: IndoorRouter): Named[] {
  const hit = namedCache.get(venue);
  if (hit) return hit;
  const tenant = new Map<string, string>();
  for (const o of venue.occupants) if (o.unit && !tenant.has(o.unit)) tenant.set(o.unit, o.name);
  const out: Named[] = [];
  for (const f of venue.features.features) {
    const p = f.properties;
    if (p.kind !== "unit") continue;
    const name = tenant.get(p.id) ?? p.name;
    if (!name) continue;
    const rings = ringsOf(router.frame, f.geometry);
    if (!rings.length) continue;
    out.push({ levelId: p.level, name, xy: centroid(rings[0]), featureId: p.id });
  }
  namedCache.set(venue, out);
  return out;
}

/** The nearest named space to a spot, within reach of the eye. */
function landmarkNear(venue: IndoorVenue, router: IndoorRouter, levelId: string, at: LngLat, not?: string, within = 22): string | null {
  const p = toXY(router.frame, at);
  let best: Named | null = null;
  let bestD = within;
  for (const n of namedSpaces(venue, router)) {
    if (n.levelId !== levelId || n.featureId === not) continue;
    const d = dist(n.xy, p);
    if (d < bestD) { bestD = d; best = n; }
  }
  return best?.name ?? null;
}

/** Left, right or ahead: the destination against the last stretch walked. */
function sideOf(router: IndoorRouter, coords: LngLat[], target: LngLat): "left" | "right" | "ahead" {
  if (coords.length < 2) return "ahead";
  const a = toXY(router.frame, coords[coords.length - 2]);
  const b = toXY(router.frame, coords[coords.length - 1]);
  const t = toXY(router.frame, target);
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const tx = t[0] - b[0], ty = t[1] - b[1];
  const len = Math.hypot(dx, dy) * Math.hypot(tx, ty);
  if (len < 1e-6) return "ahead";
  const sin = (dx * ty - dy * tx) / len;
  if (sin > 0.35) return "left";
  if (sin < -0.35) return "right";
  return "ahead";
}

export function stepsOf(
  venue: IndoorVenue,
  router: IndoorRouter,
  route: IndoorRoute,
  names: { from: string; to: string },
): IndoorStep[] {
  const levelName = (id: string) => venue.levels.find((l) => l.id === id)?.name ?? "";
  const steps: IndoorStep[] = [];
  steps.push({
    id: "start",
    kind: "start",
    levelId: route.from.levelId,
    text: `Start at ${names.from}`,
    detail: levelName(route.from.levelId),
    at: route.from.at,
    icon: "entrance",
  });

  route.legs.forEach((leg, k) => {
    const t = route.transitions[k];
    const last = leg.coords[leg.coords.length - 1] ?? route.to.at;
    if (t) {
      const what = CONNECTOR_NAME[t.kind] ?? "connector";
      const by = landmarkNear(venue, router, leg.levelId, t.at, route.to.featureId);
      if (leg.meters >= 3) {
        steps.push({
          id: `walk-${k}`,
          kind: "walk",
          levelId: leg.levelId,
          text: `Walk ${metresText(leg.meters)} to the ${what}`,
          detail: by ? `By ${by}` : undefined,
          at: leg.coords[0] ?? t.at,
          icon: "walk",
          meters: leg.meters,
        });
      }
      const up = t.toOrdinal > t.fromOrdinal;
      const floors = Math.abs(t.toOrdinal - t.fromOrdinal);
      const dir = t.kind === "elevator" ? "" : up ? " up" : " down";
      steps.push({
        id: `connector-${k}`,
        kind: "connector",
        levelId: leg.levelId,
        text: `Take the ${what}${dir} to ${levelName(t.toLevelId)}`,
        detail: floors > 1 ? `${floors} floors${t.name ? ` · ${t.name}` : ""}` : t.name ?? undefined,
        at: t.at,
        toLevelId: t.toLevelId,
        toAt: t.to,
        icon: t.kind === "escalator" && !up ? "escalator-down" : CONNECTOR_ICON[t.kind] ?? "stairs",
      });
    } else {
      const side = sideOf(router, leg.coords, route.to.at);
      steps.push({
        id: `walk-${k}`,
        kind: "walk",
        levelId: leg.levelId,
        text: route.partial
          ? `Walk ${metresText(leg.meters)} towards ${names.to}`
          : leg.meters >= 3 ? `Walk ${metresText(leg.meters)} to ${names.to}` : `${names.to} is right here`,
        detail: route.partial
          ? "The map doesn't show a way in from the corridor"
          : side === "ahead" ? "It's straight ahead" : `It's on your ${side}`,
        at: leg.coords[0] ?? last,
        icon: "walk",
        meters: leg.meters,
      });
    }
  });

  steps.push({
    id: "arrive",
    kind: "arrive",
    levelId: route.to.levelId,
    text: route.partial ? `As close to ${names.to} as the map goes` : `You've arrived at ${names.to}`,
    detail: levelName(route.to.levelId),
    at: route.to.at,
    icon: "point",
  });
  return steps;
}
