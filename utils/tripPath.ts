// utils/tripPath.ts
//
// The way the rider actually went on a trip, for the summary and "My trips".
// Recorded from the navigation fixes (hooks/useNavigation), thinned as it
// comes in, simplified before it's sent. It's location history: the server
// keeps it 90 days (api: trips:prune-paths), and the rider can forget it.

export type LatLngPair = [number, number]; // [lat, lng]

/** A fix closer than this to the last point kept adds nothing (m). */
const MIN_STEP_M = 8;
/** Fixes less accurate than this are skipped (m). */
const MAX_ACCURACY_M = 60;
/** Points kept while recording (a long day's trip at 8 m steps is far below this). */
const MAX_RAW = 40_000;
/** Points sent at most (the server takes 4000). */
export const MAX_SENT = 3_000;

const R = 6_371_000;
const rad = (d: number) => (d * Math.PI) / 180;

export function distM(a: LatLngPair, b: LatLngPair): number {
  const dLat = rad(b[0] - a[0]);
  const dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function pathLength(path: LatLngPair[]): number {
  let m = 0;
  for (let i = 1; i < path.length; i++) m += distM(path[i - 1], path[i]);
  return m;
}

/** Distance (m) from p to the segment a–b, on a local flat projection. */
function toSegmentM(p: LatLngPair, a: LatLngPair, b: LatLngPair): number {
  const kx = Math.cos(rad(p[0])) * 111_320;
  const ky = 110_540;
  const ax = (a[1] - p[1]) * kx, ay = (a[0] - p[0]) * ky;
  const bx = (b[1] - p[1]) * kx, by = (b[0] - p[0]) * ky;
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}

/** Douglas–Peucker: the fewest points that stay within toleranceM of the path. */
export function simplifyPath(path: LatLngPair[], toleranceM: number): LatLngPair[] {
  if (path.length <= 2) return path.slice();
  const keep = new Uint8Array(path.length);
  keep[0] = keep[path.length - 1] = 1;
  const stack: [number, number][] = [[0, path.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    let worst = -1, at = -1;
    for (let i = s + 1; i < e; i++) {
      const d = toSegmentM(path[i], path[s], path[e]);
      if (d > worst) { worst = d; at = i; }
    }
    if (worst > toleranceM && at > 0) {
      keep[at] = 1;
      stack.push([s, at], [at, e]);
    }
  }
  return path.filter((_, i) => keep[i] === 1);
}

/** Simplified for sending: 5 m first, coarser until it fits in MAX_SENT points. */
export function pathForSending(path: LatLngPair[], max = MAX_SENT): LatLngPair[] {
  let tol = 5;
  let out = simplifyPath(path, tol);
  while (out.length > max && tol < 500) {
    tol *= 2;
    out = simplifyPath(path, tol);
  }
  return out.map(([lat, lng]) => [Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5]);
}

/** The recorder for the trip under way (one at a time). */
let points: LatLngPair[] = [];

export const TripPath = {
  /** A new trip: forget the last one's way. */
  reset() {
    points = [];
  },
  /** A navigation fix. */
  add(lat: number, lng: number, accuracyM?: number | null) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    if (accuracyM != null && accuracyM > MAX_ACCURACY_M) return;
    const p: LatLngPair = [lat, lng];
    const last = points[points.length - 1];
    if (last && distM(last, p) < MIN_STEP_M) return;
    if (points.length >= MAX_RAW) points = simplifyPath(points, 5);
    points.push(p);
  },
  /** The way so far, as recorded. */
  peek(): LatLngPair[] {
    return points.slice();
  },
};
