import { summarizeJourney } from "@/utils/journeySummary";

const seg = (over: Record<string, unknown>) => ({
  mode: "WALK", duration: 120, distance: 150, coordinates: [], walk_steps: [],
  from: { name: "A", lat: 0, lng: 0 }, to: { name: "B", lat: 0, lng: 0 }, ...over,
});

const journey = (segments: unknown[], extra: Record<string, unknown> = {}) => ({
  fromLoc: { name: "Kencom" },
  toLoc: { name: "Sarit Centre" },
  route: { segments, total_distance: 7400, summary: "Walk, 46, walk", ...extra },
} as any);

describe("summarizeJourney", () => {
  const now = 1_700_000_000_000;

  it("freezes where, when and how long", () => {
    const f = summarizeJourney(journey([seg({})]), now - 34 * 60_000, now)!;
    expect(f.toName).toBe("Sarit Centre");
    expect(f.fromName).toBe("Kencom");
    expect(f.arrivedAt).toBe(now);
    expect(f.minutes).toBe(34);
    expect(f.distanceM).toBe(7400);
    expect(f.transit).toBe(false);
  });

  it("joins back-to-back walks and keeps the line on rides", () => {
    const f = summarizeJourney(journey([
      seg({ duration: 60 }), seg({ duration: 170 }),
      seg({ mode: "BUS", duration: 1080, route_name: "46", route_color: "1DC987", fare: { amount: 60, currency: "KES" } }),
      seg({ duration: 200 }),
    ]), null, now)!;
    expect(f.legs).toEqual([
      { mode: "WALK", line: null, color: null, minutes: 4 },
      { mode: "BUS", line: "46", color: "#1DC987", minutes: 18 },
      { mode: "WALK", line: null, color: null, minutes: 3 },
    ]);
    expect(f.transit).toBe(true);
    expect(f.fare).toEqual({ amount: 60, currency: "KES" });
  });

  it("adds the fares of every ride, or gives none when one is missing", () => {
    const two = [
      seg({ mode: "BUS", route_name: "46", fare: { amount: 60, currency: "KES" } }),
      seg({ mode: "BUS", route_name: "111", fare: { amount: 80, currency: "KES" } }),
    ];
    expect(summarizeJourney(journey(two), null, now)!.fare).toEqual({ amount: 140, currency: "KES" });
    const missing = [two[0], seg({ mode: "RAIL", route_name: "SGR" })];
    expect(summarizeJourney(journey(missing), null, now)!.fare).toBeNull();
  });

  it("doesn't invent a duration it can't measure", () => {
    expect(summarizeJourney(journey([seg({})]), null, now)!.minutes).toBeNull();
    // A start left over from yesterday isn't this trip's.
    expect(summarizeJourney(journey([seg({})]), now - 13 * 3600_000, now)!.minutes).toBeNull();
  });

  it("copes with nothing to summarise", () => {
    expect(summarizeJourney(null, null, now)).toBeNull();
    const bare = summarizeJourney({ toLoc: null, route: null } as any, null, now)!;
    expect(bare.toName).toBe("your destination");
    expect(bare.legs).toEqual([]);
    expect(bare.fare).toBeNull();
  });
});
