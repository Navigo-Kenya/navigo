// services/storeReview.ts
//
// Asking for an App Store / Play Store review with the stores' own dialogs
// (expo-store-review: SKStoreReviewController, Play In-App Review), the only
// kind Apple allows (guideline 5.6.1) and the one people trust.
//
// When: only once someone has used Navigo for real (a few days, two journeys
// done), now and then rather than every time: half the time after a journey
// ends, rarely on opening the app. Never twice in four months. The stores add
// their own limits (iOS shows it at most three times a year) and may decide
// not to show it at all; we can't tell, and don't need to.
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "navigo:store_review_v1";
const DAY = 24 * 60 * 60 * 1000;

export const REVIEW_RULES = {
  minDaysSinceFirstUse: 3,
  minJourneys: 2,
  minOpensForAppOpen: 8,
  cooldownDays: 120,
  journeyChance: 0.5,
  appOpenChance: 0.08,
} as const;

export type ReviewMoment = "journey" | "app_open";

export interface ReviewState {
  firstSeenAt: number;
  opens: number;
  journeys: number;
  lastAskedAt: number | null;
}

/** Whether this moment is one to ask at. `roll` is a random number in [0, 1). */
export function shouldAskForReview(s: ReviewState, moment: ReviewMoment, now: number, roll: number): boolean {
  if (now - s.firstSeenAt < REVIEW_RULES.minDaysSinceFirstUse * DAY) return false;
  if (s.journeys < REVIEW_RULES.minJourneys) return false;
  if (s.lastAskedAt !== null && now - s.lastAskedAt < REVIEW_RULES.cooldownDays * DAY) return false;
  if (moment === "app_open") {
    return s.opens >= REVIEW_RULES.minOpensForAppOpen && roll < REVIEW_RULES.appOpenChance;
  }
  return roll < REVIEW_RULES.journeyChance;
}

async function read(now: number): Promise<ReviewState> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as Partial<ReviewState>;
      return {
        firstSeenAt: Number(s.firstSeenAt) || now,
        opens: Number(s.opens) || 0,
        journeys: Number(s.journeys) || 0,
        lastAskedAt: s.lastAskedAt ? Number(s.lastAskedAt) : null,
      };
    }
  } catch { /* a fresh start */ }
  return { firstSeenAt: now, opens: 0, journeys: 0, lastAskedAt: null };
}

const write = (s: ReviewState) => AsyncStorage.setItem(KEY, JSON.stringify(s)).catch(() => {});

/**
 * The native module, if this build has it. Required lazily: importing
 * expo-store-review in a build made before it was added throws.
 */
function storeReview(): { isAvailableAsync(): Promise<boolean>; requestReview(): Promise<void> } | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("expo-store-review");
  } catch {
    return null;
  }
}

/** Counts an app open (call once per launch). */
export async function noteAppOpen(now = Date.now()): Promise<void> {
  const s = await read(now);
  await write({ ...s, opens: s.opens + 1 });
}

/**
 * A moment that might be right: after a journey (counts it), or a quiet moment
 * after opening the app. Shows the store's dialog when the rules say so.
 * Never throws; resolves true when the dialog was requested.
 */
export async function maybeAskForReview(moment: ReviewMoment, now = Date.now(), roll = Math.random()): Promise<boolean> {
  try {
    const s = await read(now);
    if (moment === "journey") s.journeys += 1;
    const ask = shouldAskForReview(s, moment, now, roll);
    if (!ask) { await write(s); return false; }

    const sr = storeReview();
    if (!sr || !(await sr.isAvailableAsync().catch(() => false))) { await write(s); return false; }
    s.lastAskedAt = now;
    await write(s);
    await sr.requestReview();
    return true;
  } catch {
    return false;
  }
}
