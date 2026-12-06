// constants/mapLimits.ts
//
// Navigo runs in Kenya for now, so the rider's maps stay on Kenya: the camera
// can't pan beyond the country (with a margin for border towns: Busia, Malaba,
// Namanga, Lunga Lunga, Moyale) or zoom out to the whole world. Spread onto
// each user-facing <Camera>: <Camera {...KENYA_MAP_LIMITS} …/>.
// Widen KENYA_BOUNDS when Navigo opens in a new country.

/** Kenya (33.9–41.9° E, 4.7° S–5.0° N) with about a degree to spare. */
export const KENYA_BOUNDS = {
  sw: [32.8, -5.8] as [number, number],
  ne: [42.9, 6.0] as [number, number],
};

/** About the whole country on a phone screen; no further out. */
export const MAP_MIN_ZOOM = 5;

export const KENYA_MAP_LIMITS = {
  minZoomLevel: MAP_MIN_ZOOM,
  maxBounds: KENYA_BOUNDS,
};
