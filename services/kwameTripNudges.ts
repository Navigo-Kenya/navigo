// services/kwameTripNudges.ts
//
// Kwame speaking up first during a trip ("What Kwame knows" → During a
// trip). Passengers aren't told about road reports by voice (that's for
// whoever drives: hazardsAhead.speaksHazard), and nobody tells them their
// matatu is very late. Kwame does, once, with a question ready to ask him:
//   - a report on the road ahead of their matatu (an accident, the road
//     blocked, flooding, a jam);
//   - a long wait at the stage.
// Rare by design: at most one every 8 minutes, three a trip, never the same
// report twice. Pure, so tested; useKwameTripNudges does the rest.

export interface TripNudge {
  /** Unique per thing nudged about: never nudged twice. */
  key: string;
  text: string;
  /** What tapping it asks Kwame. */
  ask: string;
}

export interface NudgeMemory {
  said: string[];
  lastAt: number;
  count: number;
}

export const NUDGE_GAP_MS = 8 * 60_000;
export const NUDGES_PER_TRIP = 3;
/** A wait this long at the stage is worth a word. */
export const LONG_WAIT_MS = 15 * 60_000;

export function freshMemory(): NudgeMemory {
  return { said: [], lastAt: 0, count: 0 };
}

/** Modes where the rider is a passenger with someone else driving. */
const NOT_PASSENGER = new Set(["WALK", "BICYCLE", "CAR", "MOTORBIKE"]);

export function isPassengerLeg(mode: string | null | undefined): boolean {
  return !!mode && !NOT_PASSENGER.has(mode.toUpperCase());
}

function distance(m: number): string {
  if (m >= 1000) return `${(m / 1000).toFixed(1)} km`;
  return `${Math.max(100, Math.round(m / 100) * 100)} m`;
}

const HAZARD: Record<string, (d: string, vehicle: string) => Omit<TripNudge, "key">> = {
  accident: (d, v) => ({ text: `An accident was reported about ${d} ahead on your ${v}'s way. You may be held up.`, ask: "Is there a faster way from here?" }),
  road_blocked: (d, v) => ({ text: `The road is reported blocked about ${d} ahead. Your ${v} may have to go around.`, ask: "What can I do if the road is blocked?" }),
  flooded_route: (d, v) => ({ text: `Flooding is reported about ${d} ahead on your ${v}'s way.`, ask: "Is there a faster way from here?" }),
  traffic_jam: (d) => ({ text: `Heavy traffic is reported about ${d} ahead. You may arrive later than planned.`, ask: "How late will I be?" }),
};

function allowed(mem: NudgeMemory, key: string, now: number): boolean {
  return mem.count < NUDGES_PER_TRIP && now - mem.lastAt >= NUDGE_GAP_MS && !mem.said.includes(key);
}

/** A report ahead, while riding as a passenger. */
export function hazardNudge(
  hazard: { id: string; type: string; aheadM: number | null; passed: boolean } | null,
  ctx: { mode: string | null; line: string | null; now: number },
  mem: NudgeMemory,
): TripNudge | null {
  if (!hazard || hazard.passed || hazard.aheadM == null || !isPassengerLeg(ctx.mode)) return null;
  const words = HAZARD[hazard.type];
  if (!words) return null;
  const key = `hazard:${hazard.id}`;
  if (!allowed(mem, key, ctx.now)) return null;
  const vehicle = ctx.line ? `${ctx.line} matatu` : ctx.mode?.toUpperCase() === "RAIL" ? "train" : "matatu";
  return { key, ...words(distance(hazard.aheadM), vehicle) };
}

/** Waiting at the stage for a long time. */
export function waitNudge(
  ctx: { status: string; waitingSince: number | null; stopName: string | null; line: string | null; now: number },
  mem: NudgeMemory,
): TripNudge | null {
  if (ctx.status !== "WAITING_FOR_BUS" || ctx.waitingSince == null) return null;
  const waited = ctx.now - ctx.waitingSince;
  if (waited < LONG_WAIT_MS) return null;
  const key = `wait:${ctx.stopName ?? ""}:${ctx.waitingSince}`;
  if (!allowed(mem, key, ctx.now)) return null;
  const what = ctx.line ? `the ${ctx.line}` : "your matatu";
  const where = ctx.stopName ? ` at ${ctx.stopName}` : "";
  return {
    key,
    text: `Still waiting for ${what}${where}? It's been ${Math.floor(waited / 60_000)} minutes. I can look for another way.`,
    ask: "Find me another way from here",
  };
}

export function remember(mem: NudgeMemory, n: TripNudge, now: number): NudgeMemory {
  return { said: [...mem.said, n.key], lastAt: now, count: mem.count + 1 };
}
