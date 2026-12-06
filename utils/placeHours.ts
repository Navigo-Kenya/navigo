// utils/placeHours.ts
//
// A place's opening hours as a week, Monday first, from either source:
//   - ours (the console's rows: { day: mon…sun | weekdays | weekends | daily,
//     from: "08:00", to: "17:00", label? }), where a single day beats
//     weekdays/weekends, which beat daily, and a day nothing covers is closed;
//   - Google's lines ("Monday: 8:00 AM – 5:00 PM").
// Plus "open now" and when that changes ("until 5:00 PM", "opens Tue 8:00 AM"),
// from ours (Google says open now itself). Pure, tested.

export interface HoursRule {
  day: string;
  from?: string | null;
  to?: string | null;
  label?: string | null;
}

export interface DayHours {
  /** "Monday" */
  name: string;
  /** "8:00 AM – 5:00 PM", "Open 24 hours", "Closed", "By appointment". */
  text: string;
  /** Opening ranges in minutes since midnight; `to` past 1440 runs into the next day. */
  ranges: [number, number][];
}

const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Monday = 0 … Sunday = 6. */
export const todayIndex = (now: Date = new Date()) => (now.getDay() + 6) % 7;

const toMinutes = (t?: string | null): number | null => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(t ?? "").trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** 510 → "8:30 AM", 1020 → "5:00 PM", 0 or 1440 → "12:00 AM". */
export function clock12(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

function rulesFor(rules: HoursRule[], i: number): HoursRule[] {
  const exact = rules.filter((r) => r.day === DAY_KEYS[i]);
  if (exact.length) return exact;
  const group = rules.filter((r) => r.day === (i < 5 ? "weekdays" : "weekends"));
  if (group.length) return group;
  return rules.filter((r) => r.day === "daily");
}

/** Our rows → the week. Empty rows → null (no hours known). */
export function weekFromRules(rules: HoursRule[] | null | undefined): DayHours[] | null {
  if (!rules?.length) return null;
  return DAY_KEYS.map((_, i) => {
    const rs = rulesFor(rules, i);
    const ranges: [number, number][] = [];
    for (const r of rs) {
      const a = toMinutes(r.from);
      let b = toMinutes(r.to);
      if (a == null || b == null) continue;
      if (b <= a) b += 1440; // closes after midnight
      ranges.push([a, b]);
    }
    ranges.sort((x, y) => x[0] - y[0]);
    const labels = rs.map((r) => (r.label ?? "").trim()).filter(Boolean);
    let text = ranges
      .map(([a, b]) => (b - a >= 1439 ? "Open 24 hours" : `${clock12(a)} – ${clock12(b)}`))
      .join(", ");
    if (labels.length) text = text ? `${text} (${labels.join(", ")})` : labels.join(", ");
    return { name: DAY_NAMES[i], text: text || "Closed", ranges };
  });
}

/** Google's lines ("Monday: 8:00 AM – 5:00 PM", Monday first) → the week (no ranges). */
export function weekFromGoogle(lines: string[] | null | undefined): DayHours[] | null {
  if (!lines?.length) return null;
  return lines.slice(0, 7).map((line, i) => {
    const [day, ...rest] = line.split(": ");
    return { name: rest.length ? day : DAY_NAMES[i] ?? day, text: rest.length ? rest.join(": ") : line, ranges: [] };
  });
}

/** Is it open now, by our ranges? null when the week has no times (labels only, or no hours). */
export function openNow(week: DayHours[] | null, now: Date = new Date()): boolean | null {
  if (!week || !week.some((d) => d.ranges.length)) return null;
  const i = todayIndex(now);
  const t = now.getHours() * 60 + now.getMinutes();
  if (week[i].ranges.some(([a, b]) => t >= a && t < b)) return true;
  // Last night's hours running past midnight.
  const y = week[(i + 6) % 7];
  return y.ranges.some(([, b]) => b > 1440 && t < b - 1440);
}

/** "until 5:00 PM" while open, "opens 8:00 AM" / "opens Tue 8:00 AM" while closed; null without times. */
export function nextChange(week: DayHours[] | null, now: Date = new Date()): string | null {
  if (!week || !week.some((d) => d.ranges.length)) return null;
  const i = todayIndex(now);
  const t = now.getHours() * 60 + now.getMinutes();
  const current = week[i].ranges.find(([a, b]) => t >= a && t < b)
    ?? week[(i + 6) % 7].ranges.filter(([, b]) => b > 1440 && t < b - 1440).map(([a, b]) => [a - 1440, b - 1440] as [number, number])[0];
  if (current) return current[1] - current[0] >= 1439 ? "open 24 hours" : `until ${clock12(current[1])}`;
  const later = week[i].ranges.find(([a]) => a > t);
  if (later) return `opens ${clock12(later[0])}`;
  for (let k = 1; k <= 7; k++) {
    const d = (i + k) % 7;
    const first = week[d].ranges[0];
    if (first) return `opens ${k === 1 ? "tomorrow" : DAY_SHORT[d]} ${clock12(first[0])}`;
  }
  return null;
}
