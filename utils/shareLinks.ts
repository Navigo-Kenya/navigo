// utils/shareLinks.ts
//
// The links people share from the app. They open the thing itself in
// Navigo, or send the phone to its store when the app isn't installed (the
// website handles that: navigo-website, README "Shared links"):
//
//   navigo.co.ke/s/<stop id>    a stop
//   navigo.co.ke/p/<poi id>     one of Navigo's places
//   navigo.co.ke/l/<code>       a short link: a journey, or a place we don't hold
//
// Short links come from the api (POST /links); offline, a journey or a place
// falls back to the longer /route?… link, which works the same way.
import { Share } from "react-native";
import api from "@/services/apiClient";

import { SHARE_SITE } from "./appPath";
export { SHARE_SITE };

export interface SharePoint {
  name: string;
  lat: number;
  lng: number;
}

export const stopLink = (stopId: string | number) => `${SHARE_SITE}/s/${encodeURIComponent(String(stopId))}`;
export const poiLink = (poiId: string | number) => `${SHARE_SITE}/p/${encodeURIComponent(String(poiId))}`;

/** The long form: directions from one point (optional) to another. */
export function routeLink(to: SharePoint, from?: SharePoint | null): string {
  const q = new URLSearchParams();
  if (from) {
    q.set("fLat", String(from.lat));
    q.set("fLng", String(from.lng));
    q.set("fName", from.name);
  }
  q.set("tLat", String(to.lat));
  q.set("tLng", String(to.lng));
  q.set("tName", to.name);
  return `${SHARE_SITE}/route?${q.toString()}`;
}

async function shortLink(kind: "journey" | "place", payload: object): Promise<string | null> {
  try {
    const res = await api.post("/links", { kind, payload }, { timeout: 5000 });
    return typeof res.data?.url === "string" ? res.data.url : null;
  } catch {
    return null;
  }
}

const point = (p: SharePoint): SharePoint => ({ name: p.name || "Somewhere", lat: p.lat, lng: p.lng });

/** A journey: navigo.co.ke/l/<code>, or the /route link when the api can't be reached. */
export async function journeyLink(from: SharePoint, to: SharePoint, mode?: string): Promise<string> {
  const url = await shortLink("journey", { from: point(from), to: point(to), ...(mode ? { mode } : {}) });
  return url ?? routeLink(to, from);
}

/**
 * A place: one of ours by its id (/p/123, from ids like "poi:123"), any other
 * (a search result, a spot on the map) by a short link, else directions to it.
 */
export async function placeLink(p: SharePoint & { id?: string | null; address?: string | null; category?: string | null }): Promise<string> {
  const poi = p.id?.startsWith("poi:") ? p.id.slice(4) : null;
  if (poi) return poiLink(poi);
  const url = await shortLink("place", {
    ...point(p),
    ...(p.address ? { address: p.address } : {}),
    ...(p.category ? { category: p.category } : {}),
  });
  return url ?? routeLink(p);
}

/** The share sheet with a line about it and the link (one message: apps that take a url separately show it twice). */
export async function shareLink(line: string, url: string): Promise<void> {
  await Share.share({ message: `${line}\n${url}` }).catch(() => {});
}


// Where a link goes in the app (kept import-free for notifications): utils/appPath.
export { appPathOf } from "./appPath";
