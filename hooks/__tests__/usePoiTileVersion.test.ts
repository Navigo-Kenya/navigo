jest.mock("@/services/apiClient", () => ({ BASE_URL: "https://api.test/api/v1" }));

import { fetchPoiTileVersion, poiTileUrl } from "../usePoiTileVersion";

describe("poi tile version", () => {
  beforeEach(() => {
    (global as any).fetch = jest.fn(async () => ({ ok: true, json: async () => ({ version: 42 }) }));
  });

  it("puts the version in the tile URLs once it's known", () => {
    expect(poiTileUrl(null)).toBe("https://api.test/api/v1/tiles/pois/{z}/{x}/{y}.pbf");
    expect(poiTileUrl(42)).toBe("https://api.test/api/v1/tiles/pois/{z}/{x}/{y}.pbf?v=42");
  });

  it("reads it from the api, at most once a minute unless forced", async () => {
    expect(await fetchPoiTileVersion(true)).toBe(42);
    expect(await fetchPoiTileVersion()).toBe(42);
    expect((global as any).fetch).toHaveBeenCalledTimes(1);
    expect((global as any).fetch.mock.calls[0][0]).toBe("https://api.test/api/v1/tiles/pois/version");
  });

  it("keeps the last version when offline", async () => {
    await fetchPoiTileVersion(true);
    (global as any).fetch = jest.fn(async () => { throw new Error("offline"); });
    expect(await fetchPoiTileVersion(true)).toBe(42);
  });
});
