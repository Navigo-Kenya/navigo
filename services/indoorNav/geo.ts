// services/indoorNav/geo.ts
//
// A venue's local frame: metres east (x) and north (y) of a point near its
// middle. A building is a few hundred metres across, so a flat projection
// is exact to well under a centimetre, and every distance in the indoor
// engine is a plain Euclidean one.

export type LngLat = [number, number];
export type XY = [number, number];

export interface Frame {
  lng0: number;
  lat0: number;
  /** Metres per degree of longitude at lat0. */
  kx: number;
  /** Metres per degree of latitude. */
  ky: number;
}

export function frameAt(lng0: number, lat0: number): Frame {
  const rad = (lat0 * Math.PI) / 180;
  // WGS84 metres per degree (the series terms matter at the scale of a building only near the poles).
  const ky = 111_132.92 - 559.82 * Math.cos(2 * rad) + 1.175 * Math.cos(4 * rad);
  const kx = 111_412.84 * Math.cos(rad) - 93.5 * Math.cos(3 * rad);
  return { lng0, lat0, kx, ky };
}

export const toXY = (f: Frame, p: LngLat | number[]): XY => [(p[0] - f.lng0) * f.kx, (p[1] - f.lat0) * f.ky];
export const toLngLat = (f: Frame, p: XY): LngLat => [f.lng0 + p[0] / f.kx, f.lat0 + p[1] / f.ky];

export const dist = (a: XY, b: XY): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Every position in a geometry's coordinates, flattened. */
export function positionsOf(g: GeoJSON.Geometry | null | undefined): number[][] {
  const out: number[][] = [];
  const walk = (c: unknown): void => {
    if (!Array.isArray(c)) return;
    if (typeof c[0] === "number") out.push(c as number[]);
    else c.forEach(walk);
  };
  if (g && "coordinates" in g) walk(g.coordinates);
  return out;
}

/** A polygon's or multipolygon's rings, in the frame. */
export function ringsOf(f: Frame, g: GeoJSON.Geometry | null | undefined): XY[][] {
  if (!g) return [];
  if (g.type === "Polygon") return g.coordinates.map((r) => r.map((p) => toXY(f, p)));
  if (g.type === "MultiPolygon") return g.coordinates.flatMap((poly) => poly.map((r) => r.map((p) => toXY(f, p))));
  return [];
}

/** Even-odd point in polygon over all rings (holes included). */
export function insideRings(p: XY, rings: XY[][]): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** The middle of a shape's box: where a label or a pin goes. */
export function boxMiddle(points: XY[]): XY {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of points) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return [(x0 + x1) / 2, (y0 + y1) / 2];
}

/** The area-weighted centre of a polygon's outer ring (falls back to the box's middle). */
export function centroid(ring: XY[]): XY {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const cross = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    a += cross;
    cx += (ring[j][0] + ring[i][0]) * cross;
    cy += (ring[j][1] + ring[i][1]) * cross;
  }
  if (Math.abs(a) < 1e-9) return boxMiddle(ring);
  return [cx / (3 * a), cy / (3 * a)];
}
