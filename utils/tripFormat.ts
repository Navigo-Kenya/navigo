// utils/tripFormat.ts
//
// How "My trips" words a trip: the mode's name and icon, durations,
// distances, and the day headings the list is grouped by. Pure, so tested.
import type { TripMode } from "@/utils/tripTypes";

export const TRIP_MODES: { key: TripMode; label: string; icon: string }[] = [
  { key: "transit", label: "Matatu & bus", icon: "bus" },
  { key: "walk", label: "Walk", icon: "walk" },
  { key: "car", label: "Car", icon: "car" },
  { key: "motorbike", label: "Boda", icon: "motorbike" },
  { key: "bicycle", label: "Bicycle", icon: "bicycle" },
];

export function modeIcon(mode: string): string {
  return TRIP_MODES.find((m) => m.key === mode)?.icon ?? "navigate";
}

export function modeLabel(mode: string): string {
  return TRIP_MODES.find((m) => m.key === mode)?.label ?? "Trip";
}

/** 7 min, 1 h 05, 2 h */
export function formatMinutes(min: number | null | undefined): string {
  const m = Math.max(0, Math.round(min ?? 0));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${String(r).padStart(2, "0")}` : `${h} h`;
}

/** 850 m, 4.2 km, 32 km */
export function formatDistance(m: number | null | undefined): string | null {
  if (m == null || m <= 0) return null;
  if (m < 1000) return `${Math.round(m / 10) * 10} m`;
  const km = m / 1000;
  return km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** "Today", "Yesterday", "Tuesday" (this week), "3 Nov", "3 Nov 2025". */
export function dayHeading(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const days = Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days > 1 && days < 7) return DAYS[d.getDay()];
  const base = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}`;
}

/** A trip list with a heading before each new day, for a FlatList. */
export function groupByDay<T extends { started_at: string }>(
  trips: T[],
  now: Date = new Date(),
): ({ kind: "day"; key: string; title: string } | { kind: "trip"; key: string; trip: T })[] {
  const out: ({ kind: "day"; key: string; title: string } | { kind: "trip"; key: string; trip: T })[] = [];
  let last = "";
  trips.forEach((t, i) => {
    const title = dayHeading(t.started_at, now);
    if (title !== last) {
      out.push({ kind: "day", key: `day-${i}-${title}`, title });
      last = title;
    }
    out.push({ kind: "trip", key: `trip-${i}`, trip: t });
  });
  return out;
}

/** KES 1,250 */
export function formatFare(amount: number, currency = "KES"): string {
  return `${currency} ${Math.round(amount).toLocaleString("en-US")}`;
}
