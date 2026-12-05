// utils/mapShortcuts.ts
//
// The chips at the front of the map's row (components/app/MapFloatingUI):
// where you're likely going next, one tap away. Home and Work (Work first in
// the morning), the stage nearest you with its walk, and your last places,
// never the same spot twice. The rest of the row is the place categories.

export interface ShortcutPoint { id?: string | number | null; name: string; lat: number; lng: number }

export interface Shortcut {
  key: string;
  kind: "home" | "work" | "stage" | "recent";
  label: string;
  /** "3 min walk" for the stage; null otherwise. */
  sub: string | null;
  point: ShortcutPoint;
}

const SAME_SPOT_M = 60;
const WALK_M_PER_MIN = 80;

function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6_371_000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const valid = (p: ShortcutPoint | null | undefined): p is ShortcutPoint =>
  !!p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && !!p.name?.trim();

export function buildShortcuts(input: {
  home?: ShortcutPoint | null;
  work?: ShortcutPoint | null;
  nearestStage?: ShortcutPoint | null;
  me?: { lat: number; lng: number } | null;
  recents?: ShortcutPoint[];
  /** 0–23, local time. */
  hour: number;
  max?: number;
}): Shortcut[] {
  const out: Shortcut[] = [];
  const taken: ShortcutPoint[] = [];
  const isTaken = (p: ShortcutPoint) =>
    taken.some((t) => (t.id != null && p.id != null && String(t.id) === String(p.id)) || metres(t, p) < SAME_SPOT_M);
  const add = (s: Shortcut) => { out.push(s); taken.push(s.point); };

  const pinned = [
    valid(input.home) ? { kind: "home" as const, label: "Home", point: input.home } : null,
    valid(input.work) ? { kind: "work" as const, label: "Work", point: input.work } : null,
  ].filter(Boolean) as { kind: "home" | "work"; label: string; point: ShortcutPoint }[];
  // Mornings lead to work, the rest of the day leads home.
  if (input.hour >= 4 && input.hour < 12) pinned.reverse();
  for (const p of pinned) add({ key: p.kind, kind: p.kind, label: p.label, sub: null, point: p.point });

  if (valid(input.nearestStage) && !isTaken(input.nearestStage)) {
    const m = input.me ? metres(input.me, input.nearestStage) : null;
    add({
      key: `stage-${input.nearestStage.id ?? input.nearestStage.name}`,
      kind: "stage",
      label: input.nearestStage.name.trim(),
      sub: m != null && m <= 2000 ? `${Math.max(1, Math.round(m / WALK_M_PER_MIN))} min walk` : null,
      point: input.nearestStage,
    });
  }

  let recents = 0;
  for (const r of input.recents ?? []) {
    if (recents >= 2) break;
    if (!valid(r) || isTaken(r)) continue;
    // Somewhere you're standing isn't somewhere to go.
    if (input.me && metres(input.me, r) < 150) continue;
    add({ key: `recent-${r.id ?? r.name}`, kind: "recent", label: r.name.trim(), sub: null, point: r });
    recents++;
  }

  return out.slice(0, input.max ?? 5);
}
