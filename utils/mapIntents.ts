// utils/mapIntents.ts
//
// Location and directions links other apps hand to a maps app, read as what
// Navigo should open. Android offers Navigo for them (app.config.js intent
// filters: geo:, google.navigation:), app/+native-intent.tsx rewrites them to
// app/open-location:
//
//   geo:-1.2921,36.8219                    a point
//   geo:0,0?q=-1.2921,36.8219(KICC)        a point with its name
//   geo:0,0?q=Sarit Centre                 an address or a name: search it
//   google.navigation:q=-1.29,36.82&mode=w directions to it
//   https://www.google.com/maps/dir/?api=1&destination=…, https://maps.apple.com/?daddr=…
//
// Pure (no imports), tested.

export type MapIntent =
  | { kind: "place"; lat: number; lng: number; name: string | null }
  | { kind: "directions"; lat: number; lng: number; name: string | null; fromLat?: number; fromLng?: number }
  | { kind: "search"; query: string; directions: boolean };

const COORDS = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*(?:\((.*)\))?\s*$/;

function coords(text: string | null | undefined): { lat: number; lng: number; name: string | null } | null {
  const m = COORDS.exec(text ?? "");
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (lat === 0 && lng === 0) return null; // geo:0,0 means "no point, see q"
  return { lat, lng, name: m[3]?.trim() || null };
}

function query(raw: string): URLSearchParams {
  const i = raw.indexOf("?");
  return new URLSearchParams(i >= 0 ? raw.slice(i + 1) : "");
}

const decode = (s: string) => {
  try { return decodeURIComponent(s.replace(/\+/g, " ")); } catch { return s; }
};

/** The intent in a link, or null when it isn't a location or directions link. */
export function parseMapIntent(url: string): MapIntent | null {
  const raw = (url ?? "").trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();

  // geo:lat,lng[;u=…][?q=…]
  if (lower.startsWith("geo:")) {
    const body = raw.slice(4).split("?")[0].split(";")[0];
    const q = decode(query(raw).get("q") ?? "").trim();
    const fromQ = coords(q);
    if (fromQ) return { kind: "place", ...fromQ };
    const point = coords(body);
    if (point) return { kind: "place", lat: point.lat, lng: point.lng, name: q || null };
    return q ? { kind: "search", query: q, directions: false } : null;
  }

  // google.navigation:q=…[&mode=w|d|b|l]
  if (lower.startsWith("google.navigation:")) {
    const q = decode(new URLSearchParams(raw.slice("google.navigation:".length).replace(/^\?/, "")).get("q") ?? "").trim();
    const point = coords(q);
    if (point) return { kind: "directions", ...point };
    return q ? { kind: "search", query: q, directions: true } : null;
  }

  // Google Maps and Apple Maps web links (opened in Navigo through the share sheet, or Apple Maps' "maps:")
  const isGoogle = /^https?:\/\/(www\.)?google\.[a-z.]+\/maps|^https?:\/\/maps\.google\.[a-z.]+/i.test(raw);
  const isApple = /^https?:\/\/maps\.apple\.com|^maps:/i.test(raw);
  if (isGoogle || isApple) {
    const p = query(raw);
    const dest = decode(p.get("destination") ?? p.get("daddr") ?? "").trim();
    const origin = coords(decode(p.get("origin") ?? p.get("saddr") ?? ""));
    if (dest) {
      const point = coords(dest);
      if (point) return { kind: "directions", ...point, ...(origin ? { fromLat: origin.lat, fromLng: origin.lng } : {}) };
      return { kind: "search", query: dest, directions: true };
    }
    const q = decode(p.get("q") ?? p.get("query") ?? "").trim();
    const ll = coords(decode(p.get("ll") ?? "")) ?? coords(q);
    if (ll) return { kind: "place", lat: ll.lat, lng: ll.lng, name: ll.name ?? (coords(q) ? null : q || null) };
    if (q) return { kind: "search", query: q, directions: false };
    return null;
  }
  return null;
}

/** Where in the app an intent opens (app/open-location). */
export function intentPath(i: MapIntent): string {
  const p = new URLSearchParams();
  if (i.kind === "search") {
    p.set("q", i.query);
    if (i.directions) p.set("go", "1");
  } else {
    p.set("lat", String(i.lat));
    p.set("lng", String(i.lng));
    if (i.name) p.set("name", i.name);
    if (i.kind === "directions") {
      p.set("go", "1");
      if (i.fromLat != null && i.fromLng != null) {
        p.set("fLat", String(i.fromLat));
        p.set("fLng", String(i.fromLng));
      }
    }
  }
  return `/open-location?${p.toString()}`;
}
