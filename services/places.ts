// services/places.ts
//
// Navigo's own content about a place (a POI or a stop): details typed by its
// kind, a price list, photos and reviews; and walking-path reports. Our
// reviews are separate from Google's rating, which the app shows beside them
// with its attribution, never blended.
import { useQuery } from "@tanstack/react-query";
import api, { fetchApi } from "@/services/apiClient";

export type PlaceType = "poi" | "stop";

export interface PlaceSectionItem {
  key: string;
  label: string;
  type: string;
  value: unknown;
  display: string;
}

export interface PlaceSection {
  key: string;
  label: string;
  items: PlaceSectionItem[];
}

export interface PlaceOfferingItem {
  id: number;
  name: string;
  description: string | null;
  price: number | null;
  price_max: number | null;
  currency: string;
  unit: string | null;
  display: string | null;
}

export interface PlacePhotoItem {
  id: number | null;
  /** Direct URL (ours, or Google's when the API resolved it). */
  url: string | null;
  /** Google photo resource name, for the /pois/photo redirect. */
  name?: string;
  source: "navigo" | "community" | "google";
  caption: string | null;
  width: number | null;
  height: number | null;
  author?: string | null;
  attributions?: { name: string | null; uri: string | null }[];
}

export interface PlaceReviewItem {
  id: number;
  rating: number;
  aspects: Record<string, number>;
  tags: string[];
  text: string | null;
  user: { id: number; name: string; avatar: string | null } | null;
  created_at: string | null;
}

export interface ReviewSummary {
  count: number;
  avg: number | null;
  distribution: Record<string, number>;
  aspects: Record<string, number>;
}

/** GET /places/{type}/{id}, and `navigo` inside GET /pois/{id}. */
export interface NavigoPlace {
  kind: string | null;
  kind_label: string | null;
  is_business: boolean;
  description: string | null;
  sections: PlaceSection[];
  hours: { day: string; from?: string; to?: string; label?: string }[] | null;
  hours_display: string[] | null;
  offerings: { label: string; sections: { name: string | null; items: PlaceOfferingItem[] }[] } | null;
  photos: PlacePhotoItem[];
  photo_sources: { navigo: number; community: number; google: number };
  rating: { navigo: { avg: number; count: number } | null; google: { avg: number; count: number } | null };
  aspects: string[];
  review_summary: ReviewSummary;
  reviews: PlaceReviewItem[];
}

export interface Reward {
  points_awarded: number;
  new_badges: any[];
  streak_days?: number | null;
  quests_done?: any[];
}

export async function fetchPlace(type: PlaceType, id: string): Promise<NavigoPlace & { name: string }> {
  const res = await fetchApi<{ data: NavigoPlace & { name: string } }>(`/places/${type}/${encodeURIComponent(id)}`);
  return res.data;
}

/** Our content for a stop (POIs get theirs inline with usePoiDetails). */
export function useStopPlace(stopId: string | null) {
  return useQuery({
    queryKey: ["place", "stop", stopId],
    queryFn: () => fetchPlace("stop", stopId!),
    enabled: !!stopId,
    staleTime: 60_000,
  });
}

export async function fetchMyReview(type: PlaceType, id: string) {
  const res = await fetchApi<{ mine: { rating: number; aspects: Record<string, number>; tags: string[]; text: string | null } | null; aspects: string[] }>(
    `/places/${type}/${encodeURIComponent(id)}/reviews`
  );
  return res;
}

export async function submitPlaceReview(
  type: PlaceType,
  id: string,
  review: { rating: number; aspects?: Record<string, number>; tags?: string[]; text?: string }
): Promise<Reward & { summary: ReviewSummary }> {
  return fetchApi(`/places/${type}/${encodeURIComponent(id)}/reviews`, { method: "POST", body: review });
}

/** A rider's photo: stored, and shown once the Navigo team approves it. */
export async function uploadPlacePhoto(type: PlaceType, id: string, uri: string, caption?: string): Promise<Reward & { data: { id: number; status: string } }> {
  const form = new FormData();
  const name = uri.split("/").pop() || "photo.jpg";
  const ext = (name.split(".").pop() || "jpg").toLowerCase();
  form.append("photo", { uri, name, type: ext === "png" ? "image/png" : ext === "heic" ? "image/heic" : "image/jpeg" } as any);
  if (caption) form.append("caption", caption);
  const res = await api.post(`/places/${type}/${encodeURIComponent(id)}/photos`, form, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: 60_000,
  });
  return res.data;
}

// ── Walking paths ──────────────────────────────────────────────────────────

export interface WalkwayReport {
  id: string;
  kind: "warning" | "fix";
  type: string;
  label: string;
  note: string | null;
  status: string;
  geometry: { type: "Point"; coordinates: [number, number] } | { type: "LineString"; coordinates: [number, number][] };
  upvotes: number;
  downvotes: number;
  expires_at: string | null;
  created_at: string;
}

/** Report a walking path here (a point) or along a stretch ([lng, lat] points). */
export async function reportWalkway(
  type: string,
  coordinates: [number, number][],
  note?: string
): Promise<Reward & { data: WalkwayReport; duplicate: boolean }> {
  return fetchApi("/walkways/reports", { method: "POST", body: { type, coordinates, note } });
}

export async function voteWalkway(id: string, vote: "up" | "down"): Promise<{ data: WalkwayReport }> {
  return fetchApi(`/walkways/reports/${id}/vote`, { method: "POST", body: { vote } });
}

export async function fetchWalkways(bbox: [number, number, number, number]): Promise<WalkwayReport[]> {
  const res = await fetchApi<{ data: WalkwayReport[] }>("/walkways/reports", { params: { bbox: bbox.map((v) => v.toFixed(5)).join(",") } });
  return res.data;
}

/** "★ 4.3 · 12 reviews": Navigo's rating text, or null without reviews. */
export function ratingText(r: { avg: number; count: number } | null | undefined): string | null {
  if (!r || !r.count) return null;
  return `${r.avg.toFixed(1)} · ${r.count} review${r.count === 1 ? "" : "s"}`;
}
