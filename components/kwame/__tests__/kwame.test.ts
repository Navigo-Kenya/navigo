// Kwame's pure pieces: the markdown it writes, and the maps drawn from its cards.
import { parseBlocks } from "../KwameMarkdown";
import { journeyScene, sceneFor, segmentColor, staticMapUrl } from "../map/scene";
import { distanceLabel, minutesLabel, clockLabel } from "../theme";
import type { KwameCard, KwameJourney } from "@/services/kwame";

describe("parseBlocks", () => {
  it("splits paragraphs, headings and lists", () => {
    const b = parseBlocks("### Best option\nTake the **46** from Kencom.\n\n- Walk 300 m\n- Board at Kencom\n1. Get off at Yaya");
    expect(b.map((x) => x.kind)).toEqual(["h", "p", "li", "li", "li"]);
    expect(b[1]).toEqual({ kind: "p", text: "Take the **46** from Kencom." });
    expect(b[4]).toMatchObject({ kind: "li", marker: "1.", text: "Get off at Yaya" });
  });

  it("joins wrapped lines of one paragraph", () => {
    expect(parseBlocks("one\ntwo")).toEqual([{ kind: "p", text: "one two" }]);
  });

  it("copes with text still streaming in", () => {
    expect(parseBlocks("Take the **4")).toEqual([{ kind: "p", text: "Take the **4" }]);
    expect(parseBlocks("")).toEqual([]);
  });
});

const journey = (color: string | null, mode = "BUS"): KwameJourney => ({
  total_duration: 1800,
  segments: [
    { mode: "WALK", coordinates: [[-1.2864, 36.8172], [-1.2870, 36.8180]] },
    { mode, route_name: "46", route_color: color, coordinates: [[-1.2870, 36.8180], [-1.2920, 36.7870]], stops: [{ lat: -1.29, lng: 36.80 }] },
  ],
});

describe("scenes", () => {
  it("colours legs as the app does", () => {
    expect(segmentColor({ mode: "WALK" })).toBe("#8E8E93");
    expect(segmentColor({ mode: "CAR" })).toBe("#16A34A");
    expect(segmentColor({ mode: "BUS", route_color: "E11D48" })).toBe("#E11D48");
    // White isn't a line colour: falls back to the route's own.
    expect(segmentColor({ mode: "BUS", route_color: "FFFFFF", route_name: "46" })).not.toBe("#FFFFFF");
  });

  it("draws the chosen journey on top and greys the others", () => {
    const sc = journeyScene([journey("E11D48"), journey("2563EB")], 1, null, { lat: -1.292, lng: 36.787, name: "Yaya" });
    expect(sc.legs).toHaveLength(2);
    expect(sc.legs[1].color).toBe("#2563EB");
    expect(sc.legs[0].walk).toBe(true);
    expect(sc.others.map((o) => o.index)).toEqual([0]);
    expect(sc.dots).toHaveLength(1);
    expect(sc.end?.name).toBe("Yaya");
    expect(sc.bounds).not.toBeNull();
  });

  it("numbers place pins and leaves cards without a map alone", () => {
    const places: KwameCard = {
      type: "places", id: "c1", query: "cafe", center: { lat: -1.26, lng: 36.80 },
      items: [1, 2].map((n) => ({
        id: `poi:${n}`, poi_id: String(n), name: `Cafe ${n}`, category: "food", kind: null, address: null,
        lat: -1.26 + n / 1000, lng: 36.80, distance_m: 100 * n, rating: null, open_now: null, hours: null, photo: null, source: "navigo" as const,
      })),
    };
    expect(sceneFor(places)?.pins.map((p) => p.label)).toEqual(["1", "2"]);
    expect(sceneFor({ type: "weather", id: "w" } as KwameCard)).toBeNull();
  });

  it("builds a static picture only with a token", () => {
    const sc = journeyScene([journey("E11D48")], 0);
    const before = process.env.EXPO_PUBLIC_MAPBOX_TOKEN;
    delete process.env.EXPO_PUBLIC_MAPBOX_TOKEN;
    expect(staticMapUrl(sc, 300, 200, false)).toBeNull();
    process.env.EXPO_PUBLIC_MAPBOX_TOKEN = "pk.test";
    const url = staticMapUrl(sc, 300, 200, true)!;
    expect(url).toContain("/styles/v1/mapbox/dark-v11/static/");
    expect(url).toContain("path-5+E11D48(");
    expect(url).toContain("/auto/300x200@2x");
    if (before === undefined) delete process.env.EXPO_PUBLIC_MAPBOX_TOKEN;
    else process.env.EXPO_PUBLIC_MAPBOX_TOKEN = before;
  });
});

describe("labels", () => {
  it("formats distances, durations and times", () => {
    expect(distanceLabel(342)).toBe("340 m");
    expect(distanceLabel(1500)).toBe("1.5 km");
    expect(distanceLabel(null)).toBeNull();
    expect(minutesLabel(1800)).toBe("30 min");
    expect(minutesLabel(5400)).toBe("1 h 30 min");
    expect(clockLabel("7:05")).toBe("07:05");
  });
});
