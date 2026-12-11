// utils/staticMap.ts
//
// A picture of a trip (the way the rider went, start and end), for the trip
// summary and "My trips": a Mapbox Static Images URL, so a list of trips
// costs images, not live maps.
import { simplifyPath, type LatLngPair } from "@/utils/tripPath";

/** Google's encoded polyline (precision 5), which Mapbox's path overlay takes. */
export function encodePolyline(points: LatLngPair[]): string {
  let out = "";
  let pLat = 0, pLng = 0;
  const enc = (v: number) => {
    let n = v < 0 ? ~(v << 1) : v << 1;
    let s = "";
    while (n >= 0x20) {
      s += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
      n >>= 5;
    }
    return s + String.fromCharCode(n + 63);
  };
  for (const [lat, lng] of points) {
    const la = Math.round(lat * 1e5), ln = Math.round(lng * 1e5);
    out += enc(la - pLat) + enc(ln - pLng);
    pLat = la;
    pLng = ln;
  }
  return out;
}

/** Static image URLs stay well under Mapbox's 8192 characters. */
const MAX_POLYLINE_CHARS = 5_000;

export function tripMapUrl(
  path: LatLngPair[],
  opts: { width: number; height: number; dark?: boolean; color?: string; token?: string },
): string | null {
  const token = opts.token ?? process.env.EXPO_PUBLIC_MAPBOX_TOKEN;
  if (!token || path.length < 2) return null;

  let pts = path;
  let line = encodeURIComponent(encodePolyline(pts));
  for (let tol = 10; line.length > MAX_POLYLINE_CHARS && tol <= 2_000; tol *= 2) {
    pts = simplifyPath(path, tol);
    line = encodeURIComponent(encodePolyline(pts));
  }
  const color = (opts.color ?? "#FF6F00").replace("#", "");
  const [sLat, sLng] = path[0];
  const [eLat, eLng] = path[path.length - 1];
  const overlay = [
    `path-5+${color}-0.95(${line})`,
    `pin-s+16a34a(${sLng.toFixed(5)},${sLat.toFixed(5)})`,
    `pin-s+111827(${eLng.toFixed(5)},${eLat.toFixed(5)})`,
  ].join(",");
  const style = opts.dark ? "mapbox/dark-v11" : "mapbox/streets-v12";
  const w = Math.min(1280, Math.round(opts.width));
  const h = Math.min(1280, Math.round(opts.height));
  return `https://api.mapbox.com/styles/v1/${style}/static/${overlay}/auto/${w}x${h}@2x?padding=36&logo=false&access_token=${token}`;
}
