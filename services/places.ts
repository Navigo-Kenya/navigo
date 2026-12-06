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

/** A photo or short video attached to a review (pending: yours, before the team's check). */
export interface PlaceReviewMedia {
  id: number;
  type: "photo" | "video";
  url: string;
  poster_url: string | null;
  /** Seconds, videos only. */
  duration: number | null;
  width: number | null;
  height: number | null;
  status: "approved" | "pending" | string;
}

export interface PlaceReviewItem {
  id: number;
  rating: number;
  aspects: Record<string, number>;
  tags: string[];
  text: string | null;
  user: { id: number; name: string; avatar: string | null } | null;
  created_at: string | null;
  media?: PlaceReviewMedia[];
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

export interface PlaceReviewsPage {
  data: PlaceReviewItem[];
  summary: ReviewSummary;
  aspects: string[];
  mine: { rating: number; aspects: Record<string, number>; tags: string[]; text: string | null; status?: string } | null;
}

/** A place's reviews, 20 a page (newest first), its summary and your own review. */
export async function fetchPlaceReviews(type: PlaceType, id: string, page = 1): Promise<PlaceReviewsPage> {
  return fetchApi<PlaceReviewsPage>(`/places/${type}/${encodeURIComponent(id)}/reviews`, { params: { page } });
}

export const REVIEWS_PAGE_SIZE = 20;

export async function fetchMyReview(type: PlaceType, id: string) {
  return fetchPlaceReviews(type, id, 1);
}

export async function submitPlaceReview(
  type: PlaceType,
  id: string,
  review: { rating: number; aspects?: Record<string, number>; tags?: string[]; text?: string }
): Promise<Reward & { summary: ReviewSummary; data: { id: number } }> {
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

/** What the composer attaches: a photo, or a video with its poster frame. */
export interface MediaUpload {
  uri: string;
  kind: "photo" | "video";
  mimeType?: string | null;
  fileName?: string | null;
  posterUri?: string | null;
  /** Seconds, videos only. */
  duration?: number | null;
}

export const MAX_MEDIA_PER_REVIEW = 8;
export const MAX_VIDEO_SECONDS = 30;
export const MAX_VIDEO_BYTES = 60 * 1024 * 1024;

function filePart(uri: string, fallbackName: string, mimeType?: string | null, fileName?: string | null) {
  const name = fileName || uri.split("/").pop() || fallbackName;
  const ext = (name.split(".").pop() || "").toLowerCase();
  const type = mimeType
    || (ext === "png" ? "image/png" : ext === "heic" ? "image/heic" : ext === "mov" ? "video/quicktime" : ext === "mp4" || ext === "m4v" ? "video/mp4" : "image/jpeg");
  return { uri, name, type } as any;
}

/**
 * A photo or short video of a place, attached to your review when reviewId
 * is given (videos must be). Shown once the Navigo team approves it.
 */
export async function uploadPlaceMedia(
  type: PlaceType,
  id: string,
  media: MediaUpload,
  opts: { reviewId?: number | null; caption?: string; onProgress?: (fraction: number) => void } = {}
): Promise<Reward & { data: { id: number; type: string; status: string } }> {
  const form = new FormData();
  if (media.kind === "video") {
    form.append("video", filePart(media.uri, "video.mp4", media.mimeType, media.fileName));
    if (media.posterUri) form.append("poster", filePart(media.posterUri, "poster.jpg", "image/jpeg"));
    if (media.duration != null) form.append("duration", String(Math.round(media.duration * 10) / 10));
  } else {
    form.append("photo", filePart(media.uri, "photo.jpg", media.mimeType, media.fileName));
  }
  if (opts.reviewId) form.append("review_id", String(opts.reviewId));
  if (opts.caption) form.append("caption", opts.caption);
  const res = await api.post(`/places/${type}/${encodeURIComponent(id)}/photos`, form, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: media.kind === "video" ? 180_000 : 60_000,
    onUploadProgress: (e) => {
      if (opts.onProgress && e.total) opts.onProgress(Math.min(1, e.loaded / e.total));
    },
  });
  return res.data;
}
