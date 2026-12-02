jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"));

import AsyncStorage from "@react-native-async-storage/async-storage";
import { REVIEW_RULES, maybeAskForReview, noteAppOpen, shouldAskForReview, type ReviewState } from "@/services/storeReview";

const DAY = 86_400_000;
const now = 1_700_000_000_000;
const used = (over: Partial<ReviewState> = {}): ReviewState => ({
  firstSeenAt: now - 30 * DAY, opens: 20, journeys: 5, lastAskedAt: null, ...over,
});

describe("shouldAskForReview", () => {
  it("asks after some journeys, half the time", () => {
    expect(shouldAskForReview(used(), "journey", now, 0.2)).toBe(true);
    expect(shouldAskForReview(used(), "journey", now, 0.7)).toBe(false);
  });

  it("rarely asks on opening the app", () => {
    expect(shouldAskForReview(used(), "app_open", now, REVIEW_RULES.appOpenChance - 0.01)).toBe(true);
    expect(shouldAskForReview(used(), "app_open", now, 0.5)).toBe(false);
    expect(shouldAskForReview(used({ opens: 3 }), "app_open", now, 0)).toBe(false);
  });

  it("waits until Navigo has been used for real", () => {
    expect(shouldAskForReview(used({ firstSeenAt: now - DAY }), "journey", now, 0)).toBe(false);
    expect(shouldAskForReview(used({ journeys: 1 }), "journey", now, 0)).toBe(false);
  });

  it("never asks twice in four months", () => {
    expect(shouldAskForReview(used({ lastAskedAt: now - 30 * DAY }), "journey", now, 0)).toBe(false);
    expect(shouldAskForReview(used({ lastAskedAt: now - 130 * DAY }), "journey", now, 0)).toBe(true);
  });
});

describe("maybeAskForReview", () => {
  beforeEach(() => AsyncStorage.clear());

  it("counts journeys and opens, and never throws without the native module", async () => {
    await noteAppOpen(now);
    await noteAppOpen(now);
    // The test build has no store review module: nothing is asked, nothing breaks.
    await expect(maybeAskForReview("journey", now, 0)).resolves.toBe(false);
    await expect(maybeAskForReview("journey", now, 0)).resolves.toBe(false);
    const saved = JSON.parse((await AsyncStorage.getItem("navigo:store_review_v1"))!);
    expect(saved).toMatchObject({ firstSeenAt: now, opens: 2, journeys: 2, lastAskedAt: null });
  });
});
