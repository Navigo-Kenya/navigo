// utils/tripTypes.ts
//
// A trip as the app sends it to "My trips" (services/trips), here without the
// network or storage, so the pure helpers (utils/journeySummary) can build one.
import type { LatLngPair } from "@/utils/tripPath";

export type TripMode = "transit" | "walk" | "car" | "motorbike" | "bicycle";
export type TripStatus = "arrived" | "ended";

export interface TripLeg {
  mode: string;
  line?: string | null;
  color?: string | null;
  from?: string | null;
  to?: string | null;
  minutes?: number | null;
}

/** What the app sends when a trip ends. */
export interface TripPayload {
  client_id: string;
  status: TripStatus;
  mode: TripMode;
  from: { name: string | null; lat: number | null; lng: number | null };
  to: { name: string; lat: number | null; lng: number | null };
  started_at: string;
  ended_at: string;
  planned_s: number | null;
  distance_m: number | null;
  legs: TripLeg[];
  fare: { amount: number; currency: string } | null;
  path: LatLngPair[] | null;
}

export function newTripId(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}
