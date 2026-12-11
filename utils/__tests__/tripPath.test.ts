import { encodePolyline, tripMapUrl } from "../staticMap";
import { TripPath, pathForSending, pathLength, simplifyPath, type LatLngPair } from "../tripPath";
import { summarizeJourney } from "../journeySummary";

/** A straight line north from Kabete, a point every 5 m. */
const line = (metres: number, step = 5): LatLngPair[] =>
  Array.from({ length: Math.floor(metres / step) + 1 }, (_, i) => [-1.256 + (i * step) / 110_540, 36.736]);

describe("the way the rider went", () => {
  beforeEach(() => TripPath.reset());

  it("keeps a point every 8 m or more, and skips poor fixes", () => {
    for (const [lat, lng] of line(100, 2)) TripPath.add(lat, lng, 10);
    TripPath.add(-1.2, 36.8, 200); // 200 m accuracy: skipped
    const kept = TripPath.peek();
    expect(kept.length).toBeGreaterThanOrEqual(11);
    expect(kept.length).toBeLessThanOrEqual(14);
    expect(pathLength(kept)).toBeGreaterThan(90);
  });

  it("simplifies a straight line to its ends, and keeps corners", () => {
    expect(simplifyPath(line(500), 5)).toHaveLength(2);
    const corner: LatLngPair[] = [...line(200), [-1.256 + 200 / 110_540, 36.737], [-1.256 + 200 / 110_540, 36.738]];
    expect(simplifyPath(corner, 5).length).toBe(3);
  });

  it("fits what's sent under the cap, rounded to ~1 m", () => {
    // A zigzag that simplification can't straighten at 5 m.
    const zig: LatLngPair[] = Array.from({ length: 9000 }, (_, i) => [-1.256 + i * 0.0001, 36.736 + (i % 2) * 0.0003]);
    const sent = pathForSending(zig, 3000);
    expect(sent.length).toBeLessThanOrEqual(3000);
    expect(sent[0][0]).toBe(-1.256);
  });
});

describe("a picture of the trip", () => {
  it("encodes polylines as Google does", () => {
    expect(encodePolyline([[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]])).toBe("_p~iF~ps|U_ulLnnqC_mqNvxq`@");
  });

  it("is a static map URL with the way, the start and the end", () => {
    const url = tripMapUrl(line(1000), { width: 340, height: 170, token: "pk.test" })!;
    expect(url).toContain("/mapbox/streets-v12/static/path-5+FF6F00-0.95(");
    expect(url).toContain("pin-s+16a34a(36.73600,-1.25600)");
    expect(url).toContain("/auto/340x170@2x?");
    expect(url.length).toBeLessThan(8192);
    expect(tripMapUrl([[-1, 36]], { width: 10, height: 10, token: "x" })).toBeNull();
  });
});

describe("a trip for My trips", () => {
  const journey = {
    fromLoc: { name: "Current Location", lat: -1.256, lng: 36.736 },
    toLoc: { name: "Sarit Centre", lat: -1.261, lng: 36.802 },
    route: {
      category: "bus" as const,
      total_distance: 11000,
      total_duration: 3300,
      summary: "118",
      segments: [
        { mode: "WALK", duration: 1080, from: { name: "Origin" }, to: { name: "Gasio" } },
        { mode: "BUS", duration: 1740, route_name: "118", route_color: "C026D3", from: { name: "Gasio" }, to: { name: "Westlands" }, fare: { amount: 70, currency: "KES" } },
        { mode: "WALK", duration: 180, from: { name: "Westlands" }, to: { name: "Destination" } },
      ] as any,
    },
  };
  const now = Date.parse("2026-12-11T06:47:00Z");

  it("is kept when the rider arrived after riding", () => {
    const f = summarizeJourney(journey, now - 55 * 60_000, now, { status: "arrived", path: line(3000) })!;
    expect(f.trip).not.toBeNull();
    expect(f.trip!.mode).toBe("transit");
    expect(f.trip!.legs.map((l) => l.line ?? l.mode)).toEqual(["WALK", "118", "WALK"]);
    expect(f.trip!.fare).toEqual({ amount: 70, currency: "KES" });
    expect(f.trip!.path!.length).toBe(2); // a straight line, simplified
    expect(f.plannedMinutes).toBe(55);
    expect(Math.round(f.travelledM! / 100)).toBe(30);
  });

  it("is not kept when it never really started", () => {
    expect(summarizeJourney(journey, null, now)!.trip).toBeNull();
    expect(summarizeJourney(journey, now - 20_000, now)!.trip).toBeNull(); // 20 s
    // Ended by hand without going anywhere.
    expect(summarizeJourney(journey, now - 5 * 60_000, now, { status: "ended", path: line(40) })!.trip).toBeNull();
  });
});
