// components/kwame/map/scene.ts
//
// What Kwame's map in the chat shows, from a card: the lines of the routes
// (drawn as the app draws them: walks grey and dotted, rides in the line's
// colour, the other options greyed out under the chosen one), numbered place
// pins, stops, or one spot. Also the static picture used for older messages,
// so the chat never runs more than a couple of live maps.
import { getRouteColor } from "@/utils/mapHelpers";
import type { KwameCard, KwameJourney, KwameSegment } from "@/services/kwame";

export const WALK_COLOR = "#8E8E93";
export const ORANGE = "#FF6F00";
const STREET: Record<string, string> = { CAR: "#16A34A", MOTORBIKE: "#EA580C", BICYCLE: "#0D9488" };
export const STOP_BLUE = "#2563EB";

export type LngLat = [number, number];

export interface ScenePin {
  id: string;
  /** What the pin's number or label says ("1", "A"). */
  label: string;
  coord: LngLat;
  color: string;
  name: string;
  /** The card item it stands for (place index, stop index). */
  index: number;
}

export interface SceneLeg { coords: LngLat[]; color: string; walk: boolean }

export interface Scene {
  /** The chosen journey's legs, drawn on top. */
  legs: SceneLeg[];
  /** The other journeys, greyed out underneath (tap one to choose it). */
  others: { index: number; coords: LngLat[][] }[];
  /** Small dots: the chosen journey's stops. */
  dots: { coord: LngLat; color: string }[];
  start: LngLat | null;
  end: { coord: LngLat; name: string } | null;
  pins: ScenePin[];
  bounds: { ne: LngLat; sw: LngLat } | null;
  center: LngLat;
  zoom: number;
}

export function isRide(seg: KwameSegment): boolean {
  return String(seg.mode ?? "").toUpperCase() !== "WALK";
}

export function segmentColor(seg: KwameSegment): string {
  const mode = String(seg.mode ?? "").toUpperCase();
  if (mode === "WALK") return WALK_COLOR;
  if (STREET[mode]) return STREET[mode];
  const c = String(seg.route_color ?? "").replace(/^#/, "");
  if (/^[0-9a-f]{6}$/i.test(c) && c.toLowerCase() !== "ffffff") return `#${c}`;
  return getRouteColor(String(seg.route_name ?? ""));
}

const path = (seg: KwameSegment): LngLat[] => {
  const pts = (seg.coordinates ?? []).filter((p) => Array.isArray(p) && p.length >= 2).map(([lat, lng]) => [lng, lat] as LngLat);
  if (pts.length >= 2) return pts;
  const ends = [seg.from, seg.to].filter(Boolean).map((p) => [p!.lng, p!.lat] as LngLat);
  return ends.length === 2 ? ends : [];
};

function boundsOf(points: LngLat[]): { ne: LngLat; sw: LngLat } | null {
  if (!points.length) return null;
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  // A single point (or a tiny spread) still gets a sensible box.
  const pad = 0.0025;
  if (maxX - minX < pad) { minX -= pad; maxX += pad; }
  if (maxY - minY < pad) { minY -= pad; maxY += pad; }
  return { ne: [maxX, maxY], sw: [minX, minY] };
}

export function journeyScene(journeys: KwameJourney[], chosen: number, from?: { lat: number; lng: number } | null, to?: { lat: number; lng: number; name: string } | null): Scene {
  const j = journeys[chosen] ?? journeys[0];
  const legs: SceneLeg[] = (j?.segments ?? []).map((s) => ({ coords: path(s), color: segmentColor(s), walk: !isRide(s) })).filter((l) => l.coords.length >= 2);
  const others = journeys
    .map((o, index) => ({ index, coords: (o.segments ?? []).map(path).filter((c) => c.length >= 2) }))
    .filter((o) => o.index !== chosen);
  const dots: Scene["dots"] = [];
  for (const s of j?.segments ?? []) {
    if (!isRide(s)) continue;
    const color = segmentColor(s);
    for (const st of s.stops ?? []) if (Number.isFinite(st.lat) && Number.isFinite(st.lng)) dots.push({ coord: [st.lng, st.lat], color });
  }
  const first = legs[0]?.coords[0] ?? (from ? [from.lng, from.lat] as LngLat : null);
  const lastLeg = legs[legs.length - 1];
  const endCoord = to ? ([to.lng, to.lat] as LngLat) : lastLeg ? lastLeg.coords[lastLeg.coords.length - 1] : null;
  const all = [...legs.flatMap((l) => l.coords), ...others.flatMap((o) => o.coords.flat())];
  if (first) all.push(first);
  if (endCoord) all.push(endCoord);
  const b = boundsOf(all);
  return {
    legs, others, dots,
    start: first,
    end: endCoord ? { coord: endCoord, name: to?.name ?? "" } : null,
    pins: [],
    bounds: b,
    center: b ? [(b.ne[0] + b.sw[0]) / 2, (b.ne[1] + b.sw[1]) / 2] : [36.8172, -1.2864],
    zoom: 13,
  };
}

/** Rider reports on Kwame's maps. */
export const REPORT_RED = "#E5484D";

export function pinsScene(pins: ScenePin[], around?: { lat: number; lng: number } | null, zoom = 15): Scene {
  const pts = pins.map((p) => p.coord);
  if (around && pins.length > 1) pts.push([around.lng, around.lat]);
  const b = pins.length > 1 ? boundsOf(pts) : null;
  const c: LngLat = pins.length === 1 ? pins[0].coord : b ? [(b.ne[0] + b.sw[0]) / 2, (b.ne[1] + b.sw[1]) / 2] : around ? [around.lng, around.lat] : [36.8172, -1.2864];
  return { legs: [], others: [], dots: [], start: null, end: null, pins, bounds: b, center: c, zoom };
}

/** The card's scene; null for cards without a map (lines, weather, saved places). */
export function sceneFor(card: KwameCard, chosen = 0, placeColor?: (category: string | null) => string): Scene | null {
  switch (card.type) {
    case "routes":
      return card.journeys.length ? journeyScene(card.journeys, chosen, card.from, card.to) : null;
    case "places":
      return pinsScene(card.items.map((p, i) => ({
        id: p.id, label: String(i + 1), coord: [p.lng, p.lat], color: placeColor?.(p.category) ?? ORANGE, name: p.name, index: i,
      })), card.center);
    case "stops":
      return pinsScene(card.items.map((s, i) => ({ id: `stop:${s.id}`, label: "", coord: [s.lng, s.lat], color: STOP_BLUE, name: s.name, index: i })), card.center, 16);
    case "map":
      return pinsScene(card.pins.map((p, i) => ({
        id: `pin:${i}`, label: p.kind === "report" ? "!" : "", coord: [p.lng, p.lat], color: p.kind === "report" ? REPORT_RED : ORANGE, name: p.name, index: i,
      })), card.center, card.zoom || 15);
    default:
      return null;
  }
}

// ── The static picture ───────────────────────────────────────────────────────

/** Google's polyline encoding (precision 5), lat first. */
function encode(coords: LngLat[]): string {
  let out = "";
  let pLat = 0;
  let pLng = 0;
  const enc = (v: number) => {
    let n = v < 0 ? ~(v << 1) : v << 1;
    let s = "";
    while (n >= 0x20) {
      s += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
      n >>= 5;
    }
    return s + String.fromCharCode(n + 63);
  };
  for (const [lng, lat] of coords) {
    const la = Math.round(lat * 1e5);
    const ln = Math.round(lng * 1e5);
    out += enc(la - pLat) + enc(ln - pLng);
    pLat = la;
    pLng = ln;
  }
  return out;
}

/** Keeps every nth point so a path fits in a URL (ends kept). */
function thin(coords: LngLat[], max: number): LngLat[] {
  if (coords.length <= max) return coords;
  const step = Math.ceil(coords.length / max);
  const out = coords.filter((_, i) => i % step === 0);
  const last = coords[coords.length - 1];
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

function styleId(dark: boolean): string {
  if (dark) return "mapbox/dark-v11";
  const url = process.env.EXPO_PUBLIC_MAPBOX_STYLE_URL ?? "";
  const m = /^mapbox:\/\/styles\/([^/]+\/[^/?]+)/.exec(url);
  return m ? m[1] : "mapbox/streets-v12";
}

/** A Mapbox Static Images URL for the scene (lines and pins), at w×h points. */
export function staticMapUrl(scene: Scene, w: number, h: number, dark: boolean): string | null {
  const token = process.env.EXPO_PUBLIC_MAPBOX_TOKEN;
  if (!token) return null;
  const overlays: string[] = [];
  for (const o of scene.others) for (const c of o.coords) overlays.push(`path-4+9AA3B2-0.9(${encodeURIComponent(encode(thin(c, 40)))})`);
  for (const l of scene.legs) overlays.push(`path-${l.walk ? 3 : 5}+${l.color.replace("#", "")}(${encodeURIComponent(encode(thin(l.coords, l.walk ? 20 : 60)))})`);
  if (scene.start) overlays.push(`pin-s+111827(${scene.start[0].toFixed(5)},${scene.start[1].toFixed(5)})`);
  if (scene.end) overlays.push(`pin-m+FF6F00(${scene.end.coord[0].toFixed(5)},${scene.end.coord[1].toFixed(5)})`);
  for (const p of scene.pins.slice(0, 12)) {
    const label = /^[1-9]$/.test(p.label) ? `-${p.label}` : "";
    overlays.push(`pin-m${label}+${p.color.replace("#", "")}(${p.coord[0].toFixed(5)},${p.coord[1].toFixed(5)})`);
  }
  const W = Math.min(1280, Math.round(w));
  const H = Math.min(1280, Math.round(h));
  const where = scene.bounds || overlays.length > 1 ? "auto" : `${scene.center[0].toFixed(5)},${scene.center[1].toFixed(5)},${scene.zoom}`;
  const list = overlays.length ? `${overlays.join(",")}/` : "";
  const url = `https://api.mapbox.com/styles/v1/${styleId(dark)}/static/${list}${where}/${W}x${H}@2x?${where === "auto" ? "padding=36&" : ""}access_token=${token}`;
  return url.length < 8000 ? url : `https://api.mapbox.com/styles/v1/${styleId(dark)}/static/${scene.center[0].toFixed(5)},${scene.center[1].toFixed(5)},${scene.zoom}/${W}x${H}@2x?access_token=${token}`;
}
