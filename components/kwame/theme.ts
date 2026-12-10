// components/kwame/theme.ts
// Kwame's colours: the app's neutrals and brand orange, light and dark.
export const ORANGE = "#FF6F00";
export const GREEN = "#16A34A";
export const RED = "#DC2626";

export function kwamePalette(dark: boolean) {
  return {
    dark,
    bg: dark ? "#0F0F0F" : "#FFFFFF",
    card: dark ? "#18181B" : "#FFFFFF",
    raised: dark ? "#1F1F22" : "#F4F4F5",
    field: dark ? "#1C1C1F" : "#F4F4F5",
    text: dark ? "#F4F4F5" : "#111827",
    sub: dark ? "#A1A1AA" : "#6B7280",
    faint: dark ? "#71717A" : "#9CA3AF",
    line: dark ? "#27272A" : "#E5E7EB",
    bubble: dark ? "#27272A" : "#F2F2F7",
    tint: dark ? "rgba(255,111,0,0.16)" : "#FFF4EB",
    shadow: dark ? "#000000" : "#0F172A",
  };
}

export type KwamePalette = ReturnType<typeof kwamePalette>;

export function distanceLabel(m: number | null | undefined): string | null {
  if (m == null || !Number.isFinite(m)) return null;
  if (m < 950) return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  return `${(m / 1000).toFixed(m < 9500 ? 1 : 0)} km`;
}

export function minutesLabel(seconds: number): string {
  const m = Math.max(1, Math.round(seconds / 60));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/** "07:42" from an ISO time or "HH:MM…" text. */
export function clockLabel(t?: string | null): string | null {
  if (!t) return null;
  const d = new Date(t);
  if (!Number.isNaN(d.getTime()) && /T/.test(t)) {
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  const m = /(\d{1,2}):(\d{2})/.exec(t);
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : null;
}
