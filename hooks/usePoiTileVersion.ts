// hooks/usePoiTileVersion.ts
//
// The places' version (GET /tiles/pois/version), for the map's tile URLs
// (?v=): when places change (an import, a console edit, a new category), the
// URLs change, so the phone fetches new tiles instead of showing the copies it
// cached. Read when the map opens and again when the app comes back to the
// foreground (at most once a minute).
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { BASE_URL } from "@/services/apiClient";

const MIN_INTERVAL_MS = 60_000;
// Shared by every map on screen, and kept across remounts.
let known: number | null = null;
let checkedAt = 0;
let inflight: Promise<number | null> | null = null;
const listeners = new Set<(v: number) => void>();

export async function fetchPoiTileVersion(force = false): Promise<number | null> {
  if (!force && Date.now() - checkedAt < MIN_INTERVAL_MS) return known;
  if (inflight) return inflight;
  inflight = fetch(`${BASE_URL}/tiles/pois/version`, { headers: { Accept: "application/json" } })
    .then((r) => (r.ok ? r.json() : null))
    .then((body) => {
      checkedAt = Date.now();
      const v = typeof body?.version === "number" ? body.version : null;
      if (v != null && v !== known) {
        known = v;
        listeners.forEach((l) => l(v));
      }
      return known;
    })
    .catch(() => known) // offline: keep the URLs (and tiles) we have
    .finally(() => { inflight = null; });
  return inflight;
}

export function usePoiTileVersion(): number | null {
  const [version, setVersion] = useState<number | null>(known);
  useEffect(() => {
    listeners.add(setVersion);
    fetchPoiTileVersion();
    const sub = AppState.addEventListener("change", (st) => { if (st === "active") fetchPoiTileVersion(); });
    return () => { listeners.delete(setVersion); sub.remove(); };
  }, []);
  return version;
}

/** The tile URL template, with the version once it's known. */
export const poiTileUrl = (version: number | null) =>
  `${BASE_URL}/tiles/pois/{z}/{x}/{y}.pbf${version != null ? `?v=${version}` : ""}`;
