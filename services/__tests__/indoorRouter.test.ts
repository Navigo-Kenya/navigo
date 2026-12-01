// The indoor router (services/indoorNav): a small two-floor venue for exact
// behaviour, and Sarit Centre (the real published snapshot) as a golden trace.
import sarit from "./fixtures/sarit-centre.venue.json";
import { IndoorRouter, isRoute, type IndoorRoute } from "../indoorNav/router";
import { stepsOf } from "../indoorNav/steps";
import { frameAt, insideRings, toXY, type LngLat } from "../indoorNav/geo";
import type { IndoorVenue } from "../venues";

// ── A made-up venue: two floors, 60 × 20 m, a shop on each, three ways between them. ──
const LNG0 = 36.8, LAT0 = -1.26;
const F = frameAt(LNG0, LAT0);
const m = (x: number, y: number): LngLat => [LNG0 + x / F.kx, LAT0 + y / F.ky];
const rect = (x0: number, y0: number, x1: number, y1: number) => ({
  type: "Polygon" as const,
  coordinates: [[m(x0, y0), m(x1, y0), m(x1, y1), m(x0, y1), m(x0, y0)]],
});
const pt = (x: number, y: number) => ({ type: "Point" as const, coordinates: m(x, y) });

function venue(opts: { connectors?: boolean; escalator?: "up" | "down" | "both" } = {}): IndoorVenue {
  const feature = (id: string, level: string, kind: "unit" | "opening" | "amenity", category: string, geometry: GeoJSON.Geometry, name?: string) => ({
    type: "Feature" as const, id, geometry,
    properties: { id, kind, category, level, ordinal: level === "L1" ? 1 : 0, name },
  });
  return {
    venue: {
      id: "test", uuid: "test", name: "Test Centre", category: "shoppingcenter", address: null, stop_id: null,
      display_point: pt(30, 10), outline: rect(0, 0, 60, 20), default_level: "L0",
    },
    levels: [
      { id: "L0", ordinal: 0, name: "Ground", short_name: "G", outdoor: false, height_m: 4, outline: rect(0, 0, 60, 20) },
      { id: "L1", ordinal: 1, name: "First", short_name: "1", outdoor: false, height_m: 4, outline: rect(0, 0, 60, 20) },
    ],
    features: {
      type: "FeatureCollection",
      features: [
        feature("shopA", "L0", "unit", "room", rect(10, 8, 40, 20), "Big Shop"),
        feature("shopB", "L1", "unit", "room", rect(40, 12, 55, 20), "Café One"),
        feature("door", "L0", "opening", "pedestrian.principal", { type: "LineString", coordinates: [m(0, 2), m(0, 6)] }, "West entrance"),
        feature("esc0", "L0", "amenity", "escalator", pt(50, 4)),
        feature("esc1", "L1", "amenity", "escalator", pt(50, 4)),
        feature("stairs0", "L0", "amenity", "stairs", pt(5, 15)),
        feature("stairs1", "L1", "amenity", "stairs", pt(5, 15)),
        feature("lift0", "L0", "amenity", "elevator", pt(45, 2)),
        feature("lift1", "L1", "amenity", "elevator", pt(45, 2)),
      ],
    },
    occupants: [{ id: "o1", name: "Café One", category: "cafe", unit: "shopB" }],
    connectors: opts.connectors === false ? [] : [
      { id: "esc", kind: "escalator", name: "Escalator A", direction: opts.escalator ?? "up", accessible: false, stops: [{ feature: "esc0", level: "L0", ordinal: 0 }, { feature: "esc1", level: "L1", ordinal: 1 }] },
      { id: "stairs", kind: "stairs", name: null, direction: "both", accessible: false, stops: [{ feature: "stairs0", level: "L0", ordinal: 0 }, { feature: "stairs1", level: "L1", ordinal: 1 }] },
      { id: "lift", kind: "elevator", name: null, direction: "both", accessible: true, stops: [{ feature: "lift0", level: "L0", ordinal: 0 }, { feature: "lift1", level: "L1", ordinal: 1 }] },
    ],
    colors: { room: "#E0E7FF" },
    labels: { units: { room: "Shop" }, amenities: {}, occupants: { cafe: "Café" } },
  } as unknown as IndoorVenue;
}

function route(v: IndoorVenue, from: string, to: string, profile?: "default" | "noStairs" | "stepFree"): IndoorRoute {
  const r = new IndoorRouter(v).route({ featureId: from }, { featureId: to }, profile);
  if (!isRoute(r)) throw new Error(`no route: ${r}`);
  return r;
}

/** Every point along the route's walks on a floor, sampled each 25 cm. */
function samples(r: IndoorRoute, levelId: string): [number, number][] {
  const out: [number, number][] = [];
  for (const leg of r.legs.filter((l) => l.levelId === levelId)) {
    for (let i = 1; i < leg.coords.length; i++) {
      const a = toXY(F, leg.coords[i - 1]), b = toXY(F, leg.coords[i]);
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25);
      for (let k = 0; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
  }
  return out;
}

describe("indoor router: a two-floor venue", () => {
  it("goes from the entrance up to a shop on the first floor, in one floor change", () => {
    const r = route(venue(), "door", "shopB");
    expect(r.transitions).toHaveLength(1);
    expect(r.transitions[0].fromLevelId).toBe("L0");
    expect(r.transitions[0].toLevelId).toBe("L1");
    expect(r.levels).toEqual(["L0", "L1"]);
    expect(r.meters).toBeGreaterThan(40);
    expect(r.meters).toBeLessThan(90);
  });

  it("never walks through a shop, and smooths the walk into a few straight lines", () => {
    const r = route(venue(), "door", "shopB");
    const shopA = [[[10, 8], [40, 8], [40, 20], [10, 20], [10, 8]]] as [number, number][][];
    // The shop's edge cells count as the corridor's; anything deeper than half a metre in is a wall crossed.
    const inner = [[[10.6, 8.6], [39.4, 8.6], [39.4, 19.4], [10.6, 19.4], [10.6, 8.6]]] as [number, number][][];
    expect(samples(r, "L0").some((p) => insideRings(p, inner))).toBe(false);
    expect(shopA).toBeDefined();
    for (const leg of r.legs) expect(leg.coords.length).toBeLessThanOrEqual(6);
  });

  it("takes the lift when step-free, and never the stairs without stairs", () => {
    expect(route(venue(), "door", "shopB", "stepFree").transitions[0].kind).toBe("elevator");
    expect(route(venue(), "door", "shopB", "noStairs").transitions[0].kind).not.toBe("stairs");
  });

  it("doesn't ride an up escalator down", () => {
    const r = route(venue({ escalator: "up" }), "shopB", "door", "noStairs");
    expect(r.transitions[0].kind).toBe("elevator");
    const down = route(venue({ escalator: "down" }), "shopB", "door", "noStairs");
    expect(["escalator", "elevator"]).toContain(down.transitions[0].kind);
  });

  it("says when floors aren't joined, or a place doesn't exist", () => {
    expect(new IndoorRouter(venue({ connectors: false })).route({ featureId: "door" }, { featureId: "shopB" })).toBe("no-path");
    expect(new IndoorRouter(venue()).route({ featureId: "door" }, { featureId: "nowhere" })).toBe("unknown-place");
  });

  it("starts from a spot on a floor too", () => {
    const r = new IndoorRouter(venue()).route({ levelId: "L0", at: m(55, 4) }, { featureId: "shopB" }, "default");
    expect(isRoute(r)).toBe(true);
  });

  it("describes the way in plain words", () => {
    const v = venue();
    const router = new IndoorRouter(v);
    const r = router.route({ featureId: "door" }, { featureId: "shopB" }, "stepFree");
    if (!isRoute(r)) throw new Error(r);
    const steps = stepsOf(v, router, r, { from: "West entrance", to: "Café One" });
    expect(steps[0].text).toBe("Start at West entrance");
    expect(steps.find((s) => s.kind === "connector")?.text).toBe("Take the lift to First");
    expect(steps.find((s) => s.kind === "connector")?.toLevelId).toBe("L1");
    expect(steps[steps.length - 1].text).toBe("You've arrived at Café One");
  });

  it("walks around a component that blocks the way, and through one that doesn't", () => {
    // A counter across most of the ground-floor corridor, leaving a gap by the shop's wall.
    const withCounter = (blocks?: boolean) => {
      const v = venue();
      v.features.features.push({
        type: "Feature", id: "counter", geometry: rect(20, 0, 22, 6.5),
        properties: { id: "counter", kind: "fixture", category: "counter", level: "L0", ordinal: 0, height: 1.1, ...(blocks === undefined ? {} : { blocks }) },
      } as unknown as IndoorVenue["features"]["features"][number]);
      return v;
    };
    const plain = route(venue(), "door", "shopB", "stepFree");
    const around = route(withCounter(), "door", "shopB", "stepFree");
    const inner = [[[20.5, 0.5], [21.5, 0.5], [21.5, 6], [20.5, 6], [20.5, 0.5]]] as [number, number][][];
    expect(samples(plain, "L0").some((p) => insideRings(p, inner))).toBe(true);
    expect(samples(around, "L0").some((p) => insideRings(p, inner))).toBe(false);
    expect(around.meters).toBeGreaterThan(plain.meters);
    // A rug (blocks: false) is walked over.
    expect(route(withCounter(false), "door", "shopB", "stepFree").meters).toBeCloseTo(plain.meters, 1);
  });
});

describe("indoor router: Sarit Centre (golden)", () => {
  const v = sarit as unknown as IndoorVenue;
  const router = new IndoorRouter(v);
  const entrance = v.features.features.find((f) => f.properties.category === "pedestrian.principal")!.properties.id;
  const unitOf = (name: string) => v.occupants.find((o) => o.name === name && o.unit && v.features.features.find((f) => f.properties.id === o.unit)?.properties.ordinal === 2)!.unit!;

  it("goes up the escalator from Karuna Road to AA Kenya on the second floor", () => {
    const r = router.route({ featureId: entrance }, { featureId: unitOf("AA Kenya") });
    if (!isRoute(r)) throw new Error(r);
    expect(r.transitions.map((t) => t.kind)).toEqual(["escalator"]);
    expect(r.transitions[0].toOrdinal).toBe(2);
    expect(r.meters).toBeGreaterThan(60);
    expect(r.meters).toBeLessThan(160);
    const steps = stepsOf(v, router, r, { from: "Karuna Road entrance", to: "AA Kenya" });
    expect(steps.some((s) => s.text === "Take the escalator up to Second")).toBe(true);
  });

  it("uses only lifts when step-free", () => {
    const r = router.route({ featureId: entrance }, { featureId: unitOf("AA Kenya") }, "stepFree");
    if (!isRoute(r)) throw new Error(r);
    expect(r.transitions.length).toBeGreaterThan(0);
    expect(r.transitions.every((t) => t.kind === "elevator")).toBe(true);
  });

  it("reaches the listed places from Lower Ground to the second floor, and is honest above it", () => {
    // Hotpoint Service Centre is drawn outside the floor's outline, with no corridor to it: an honest "no-path".
    let routed = 0, partial = 0, worst = 0, unreachable = 0;
    for (const o of v.occupants) {
      if (!o.unit) continue;
      const ord = v.features.features.find((f) => f.properties.id === o.unit)?.properties.ordinal ?? 0;
      const t = Date.now();
      const r = router.route({ featureId: entrance }, { featureId: o.unit });
      worst = Math.max(worst, Date.now() - t);
      if (ord <= 2) {
        if (isRoute(r)) { routed++; if (r.partial) partial++; }
        else { unreachable++; expect(r).toBe("no-path"); }
      } else {
        // No published connector reaches the office floors yet.
        expect(r).toBe("no-path");
      }
    }
    expect(routed).toBeGreaterThan(180);
    expect(unreachable).toBeLessThanOrEqual(2);
    expect(partial).toBeLessThanOrEqual(3);
    expect(worst).toBeLessThan(3000);
  });
});
