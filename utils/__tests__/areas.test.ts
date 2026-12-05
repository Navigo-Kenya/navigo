import { AREAS, startCenter } from "@/utils/areas";

describe("areas", () => {
  const nairobi = { lat: -1.2864, lng: 36.8172 };

  it("opens the map on the chosen area, else the default", () => {
    const westlands = AREAS.find((a) => a.id === "westlands")!;
    expect(startCenter(westlands, nairobi)).toEqual({ lat: westlands.lat, lng: westlands.lng });
    expect(startCenter(null, nairobi)).toBe(nairobi);
    expect(startCenter({ lat: NaN, lng: 36.8 }, nairobi)).toBe(nairobi);
  });

  it("are in Kenya, each with a distinct id", () => {
    expect(new Set(AREAS.map((a) => a.id)).size).toBe(AREAS.length);
    for (const a of AREAS) {
      expect(a.lat).toBeGreaterThan(-4.8);
      expect(a.lat).toBeLessThan(5);
      expect(a.lng).toBeGreaterThan(33.9);
      expect(a.lng).toBeLessThan(41.9);
    }
  });
});
