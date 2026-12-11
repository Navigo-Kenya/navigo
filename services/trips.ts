// services/trips.ts
//
// "My trips" (api: /user/trips): the trips a rider took with navigation on.
// A trip is sent when it ends; if that fails (offline, the server down) it
// waits in an outbox and goes with the next one, or when My trips opens. The
// app makes each trip's id (client_id), so a trip sent twice is kept once.
import AsyncStorage from "@react-native-async-storage/async-storage";
import api from "./apiClient";
import type { LatLngPair } from "@/utils/tripPath";
import type { TripLeg, TripMode, TripPayload, TripStatus } from "@/utils/tripTypes";

export { newTripId } from "@/utils/tripTypes";
export type { TripLeg, TripMode, TripPayload, TripStatus } from "@/utils/tripTypes";

/** A trip as the server returns it. */
export interface Trip {
  id: number;
  client_id: string;
  status: TripStatus;
  mode: TripMode;
  from: { name: string | null; lat: number | null; lng: number | null };
  to: { name: string; lat: number | null; lng: number | null };
  started_at: string;
  ended_at: string;
  minutes: number;
  planned_minutes: number | null;
  distance_m: number | null;
  travelled_m: number | null;
  legs: TripLeg[];
  lines: string[];
  fare: { amount: number; currency: string; confirmed: boolean } | null;
  rating: number | null;
  has_path: boolean;
  /** Only on one trip's page. */
  path?: LatLngPair[];
  path_kept_until?: string | null;
}

export interface TripFilters {
  mode?: TripMode;
  status?: TripStatus;
  line?: string;
  q?: string;
  from?: string; // YYYY-MM-DD
  to?: string;
}

export interface TripPage {
  data: Trip[];
  next_cursor: string | null;
  totals: { trips: number; minutes: number; km: number; fares: number };
}

const OUTBOX_KEY = "navigo:trips:outbox:v1";
/** Trips older than this in the outbox aren't worth sending any more. */
const OUTBOX_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

async function readOutbox(): Promise<TripPayload[]> {
  try {
    const raw = await AsyncStorage.getItem(OUTBOX_KEY);
    const list = raw ? (JSON.parse(raw) as TripPayload[]) : [];
    const cutoff = Date.now() - OUTBOX_MAX_AGE_MS;
    return Array.isArray(list) ? list.filter((t) => Date.parse(t.ended_at) > cutoff) : [];
  } catch {
    return [];
  }
}

async function writeOutbox(list: TripPayload[]): Promise<void> {
  try {
    if (list.length) await AsyncStorage.setItem(OUTBOX_KEY, JSON.stringify(list.slice(-20)));
    else await AsyncStorage.removeItem(OUTBOX_KEY);
  } catch {
    // Storage full or gone: the trip is lost, not the app.
  }
}

/** Sends in flight, by client_id: a rating waits for its trip to exist. */
const sending = new Map<string, Promise<Trip | null>>();
let flushing: Promise<void> | null = null;

async function post(t: TripPayload): Promise<Trip> {
  const res = await api.post<{ data: Trip }>("/user/trips", t);
  return res.data.data;
}

export const TripsService = {
  /** A trip just ended: send it, or keep it for later. Never throws. */
  record(t: TripPayload): Promise<Trip | null> {
    const p = (async () => {
      try {
        const trip = await post(t);
        TripsService.flush().catch(() => {});
        return trip;
      } catch {
        await writeOutbox([...(await readOutbox()).filter((x) => x.client_id !== t.client_id), t]);
        return null;
      }
    })();
    sending.set(t.client_id, p);
    return p;
  },

  /** Sends what's waiting. */
  flush(): Promise<void> {
    if (flushing) return flushing;
    flushing = (async () => {
      const waiting = await readOutbox();
      const left: TripPayload[] = [];
      for (const t of waiting) {
        try {
          await post(t);
        } catch (e: any) {
          // Refused for good (422): drop it. Anything else: try again later.
          if (e?.response?.status !== 422) left.push(t);
        }
      }
      await writeOutbox(left);
    })().finally(() => { flushing = null; });
    return flushing;
  },

  async list(filters: TripFilters = {}, cursor?: string | null): Promise<TripPage> {
    const params: Record<string, string> = {};
    for (const [k, v] of Object.entries(filters)) if (v) params[k] = String(v);
    if (cursor) params.cursor = cursor;
    const res = await api.get<TripPage>("/user/trips", { params });
    return res.data;
  },

  async get(id: number): Promise<Trip> {
    const res = await api.get<{ data: Trip }>(`/user/trips/${id}`);
    return res.data.data;
  },

  /** The rating and what was paid, for the trip just sent (waits for it). */
  async rateJustFinished(clientId: string, patch: { rating?: number | null; fare_amount?: number }): Promise<void> {
    const trip = await (sending.get(clientId) ?? Promise.resolve(null));
    if (trip) await TripsService.update(trip.id, patch);
  },

  async update(id: number, patch: { rating?: number | null; fare_amount?: number }): Promise<Trip> {
    const res = await api.patch<{ data: Trip }>(`/user/trips/${id}`, patch);
    return res.data.data;
  },

  async remove(id: number): Promise<void> {
    await api.delete(`/user/trips/${id}`);
  },

  async forgetPath(id: number): Promise<Trip> {
    const res = await api.delete<{ data: Trip }>(`/user/trips/${id}/path`);
    return res.data.data;
  },

  /** Every trip, or only the ways they went. */
  async clear(only?: "paths"): Promise<number> {
    const res = await api.delete<{ cleared: number }>("/user/trips", { data: only ? { only } : {} });
    return res.data.cleared;
  },
};
