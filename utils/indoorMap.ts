// utils/indoorMap.ts
//
// What the Navigo indoor map draws, built once per venue snapshot:
//   - venueShape: every floor of the venue in one collection. Each feature
//     carries its `level`, so switching floors only changes the layers'
//     filters: nothing is rebuilt or sent to the map again, and the switch
//     is instant even on a mid-range phone;
//   - routeShape: an indoor route's walks, its start and end, and where it
//     changes floor ("Escalator up to Level 2"), per floor;
//   - maskShape: the world with the venue cut out, to quiet the street map
//     around the building while you're inside.
import { badgeOf } from "@/assets/icons/navigo/badges";
import type { IndoorRoute } from "@/services/indoorNav/router";
import type { IndoorVenue } from "@/services/venues";
import { iconOf, LABEL_PX, OPENING_COLORS, AMENITY_COLOR, shade } from "@/utils/indoor";

/** Spaces drawn flat (you walk on or over them); everything else rises as a room. */
const FLAT = new Set(["parking", "opentobelow", "walkway", "corridor", "lobby", "concourse", "platform", "plaza", "atrium", "openspace", "ramp"]);
/** How tall a room's walls are drawn, in metres: low enough to see over at a tilt. */
const WALL_M: Record<string, number> = { nonpublic: 3.4, foodservice: 2.8, room: 3.0 };
const UNIT_FALLBACK = "#F4F4F5";
const FLOOR = "#F4F1E8";

const CONNECTOR_SHORT: Record<string, string> = { elevator: "Lift", escalator: "Escalator", stairs: "Stairs", ramp: "Ramp" };

/** Every floor of a venue, tagged by level, coloured for the light or dark map. */
export function venueShape(venue: IndoorVenue, dark: boolean): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (const l of venue.levels) {
    if (!l.outline) continue;
    features.push({ type: "Feature", geometry: l.outline, properties: { id: `floor-${l.id}`, level: l.id, kind: "floor", color: shade(FLOOR, dark), label: "", rank: -2 } });
  }
  for (const f of venue.features.features) {
    const p = f.properties;
    if (!f.geometry) continue;
    // A space's floor finish, when set, is its colour; a component wears its own.
    const finish = p.finish?.floor ? venue.finishes?.floor[p.finish.floor]?.color : undefined;
    const color =
      p.kind === "unit" ? shade(finish ?? venue.colors[p.category] ?? UNIT_FALLBACK, dark)
        : p.kind === "opening" ? OPENING_COLORS[p.category] ?? OPENING_COLORS.pedestrian
          : p.kind === "fixture" ? shade(venue.fixtures?.[p.category]?.color ?? "#94A3B8", dark)
            : AMENITY_COLOR;
    const flat = p.kind === "unit" && FLAT.has(p.category);
    const px = LABEL_PX[p.label?.size ?? (p.anchor ? "med" : "m")] ?? LABEL_PX.m;
    const text = p.kind === "opening" ? "" : (p.label?.text ?? p.name ?? "").replace(/\|/g, "\n");
    const placed = !!p.label?.at;
    features.push({
      type: "Feature",
      id: p.id,
      geometry: f.geometry,
      properties: {
        id: p.id,
        level: p.level,
        kind: p.kind,
        category: p.category,
        color,
        // Rooms rise; a void ("open to below") and car parks stay flat.
        room: p.kind === "unit" && !flat,
        h: p.kind === "unit" && !flat ? WALL_M[p.category] ?? 3.0 : 0,
        void: p.category === "opentobelow",
        rank: { unit: 0, opening: 1, amenity: 2, fixture: 1 }[p.kind],
        // A component: from its height above the floor to its top (metres).
        base: p.kind === "fixture" ? p.elevation ?? 0 : 0,
        top: p.kind === "fixture" ? (p.elevation ?? 0) + Math.max(0.05, p.height ?? 1) : 0,
        icon: p.kind === "amenity" ? iconOf(p.category) : "",
        rotate: p.rotate ?? 0,
        label: placed ? "" : text,
        px,
        labelRotate: p.label?.rotate ?? 0,
      },
    });
    if (placed && text) {
      features.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: p.label!.at! },
        properties: { id: `label-${p.id}`, of: p.id, level: p.level, kind: "label", label: text, px, labelRotate: p.label?.rotate ?? 0, rank: 3 },
      });
    }
  }
  return { type: "FeatureCollection", features };
}

/** The whole world with the venue's outline cut out of it. */
export function maskShape(venue: IndoorVenue): GeoJSON.FeatureCollection {
  const outline = venue.venue.outline;
  const holes: number[][][] =
    outline?.type === "Polygon" ? [outline.coordinates[0]]
      : outline?.type === "MultiPolygon" ? outline.coordinates.map((p) => p[0])
        : [];
  if (!holes.length) return { type: "FeatureCollection", features: [] };
  const world = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
  return {
    type: "FeatureCollection",
    features: [{ type: "Feature", geometry: { type: "Polygon", coordinates: [world, ...holes] }, properties: {} }],
  };
}

/** An indoor route for the map: walks, ends and floor changes, each tagged with its level. */
export function routeShape(venue: IndoorVenue, route: IndoorRoute | null): GeoJSON.FeatureCollection {
  if (!route) return { type: "FeatureCollection", features: [] };
  const short = (id: string) => venue.levels.find((l) => l.id === id)?.short_name ?? "";
  const name = (id: string) => venue.levels.find((l) => l.id === id)?.name ?? "";
  const features: GeoJSON.Feature[] = [];
  route.legs.forEach((leg, k) => {
    if (leg.coords.length >= 2) {
      features.push({ type: "Feature", geometry: { type: "LineString", coordinates: leg.coords }, properties: { kind: "walk", level: leg.levelId, leg: k } });
    }
  });
  route.transitions.forEach((t, k) => {
    const up = t.toOrdinal > t.fromOrdinal;
    const what = CONNECTOR_SHORT[t.kind] ?? "Connector";
    const way = t.kind === "elevator" ? "to" : up ? "up to" : "down to";
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: t.at },
      properties: {
        kind: "change", level: t.fromLevelId, to: t.toLevelId, leg: k,
        label: `${what} ${way} ${name(t.toLevelId)}`,
        icon: badgeOf(t.kind === "escalator" ? (up ? "escalator-up" : "escalator-down") : t.kind),
      },
    });
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: t.to },
      properties: { kind: "arrival", level: t.toLevelId, to: t.fromLevelId, leg: k + 1, label: `From ${short(t.fromLevelId)}`, icon: badgeOf(t.kind) },
    });
  });
  features.push({ type: "Feature", geometry: { type: "Point", coordinates: route.from.at }, properties: { kind: "start", level: route.from.levelId } });
  features.push({ type: "Feature", geometry: { type: "Point", coordinates: route.to.at }, properties: { kind: "end", level: route.to.levelId } });
  return { type: "FeatureCollection", features };
}

/** The box around a set of [lng, lat] points (for the camera). */
export function boundsOf(points: number[][]): { ne: [number, number]; sw: [number, number] } | null {
  if (!points.length) return null;
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [x, y] of points) { if (x < w) w = x; if (y < s) s = y; if (x > e) e = x; if (y > n) n = y; }
  return { ne: [e, n], sw: [w, s] };
}
