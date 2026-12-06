import { intentPath, parseMapIntent } from "../mapIntents";

describe("parseMapIntent", () => {
  it("reads geo: points, names and searches", () => {
    expect(parseMapIntent("geo:-1.2921,36.8219")).toEqual({ kind: "place", lat: -1.2921, lng: 36.8219, name: null });
    expect(parseMapIntent("geo:0,0?q=-1.2884,36.8233(KICC)")).toEqual({ kind: "place", lat: -1.2884, lng: 36.8233, name: "KICC" });
    expect(parseMapIntent("geo:-1.26,36.80?q=Sarit%20Centre")).toEqual({ kind: "place", lat: -1.26, lng: 36.8, name: "Sarit Centre" });
    expect(parseMapIntent("geo:0,0?q=Sarit+Centre")).toEqual({ kind: "search", query: "Sarit Centre", directions: false });
    expect(parseMapIntent("geo:0,0")).toBeNull();
  });

  it("reads google.navigation: as directions", () => {
    expect(parseMapIntent("google.navigation:q=-1.29,36.82&mode=w")).toEqual({ kind: "directions", lat: -1.29, lng: 36.82, name: null });
    expect(parseMapIntent("google.navigation:q=Westlands")).toEqual({ kind: "search", query: "Westlands", directions: true });
  });

  it("reads Google and Apple Maps web links", () => {
    expect(parseMapIntent("https://www.google.com/maps/dir/?api=1&destination=-1.3,36.8&origin=-1.2,36.7")).toEqual({
      kind: "directions", lat: -1.3, lng: 36.8, name: null, fromLat: -1.2, fromLng: 36.7,
    });
    expect(parseMapIntent("https://maps.google.com/?q=-1.28,36.82")).toEqual({ kind: "place", lat: -1.28, lng: 36.82, name: null });
    expect(parseMapIntent("https://maps.apple.com/?daddr=Yaya+Centre")).toEqual({ kind: "search", query: "Yaya Centre", directions: true });
  });

  it("leaves Navigo's own links alone", () => {
    expect(parseMapIntent("https://navigo.co.ke/s/123")).toBeNull();
    expect(parseMapIntent("navigo://route?tLat=1")).toBeNull();
    expect(parseMapIntent("/(tabs)/map")).toBeNull();
  });

  it("builds the app path", () => {
    expect(intentPath({ kind: "directions", lat: -1.29, lng: 36.82, name: "KICC" })).toBe("/open-location?lat=-1.29&lng=36.82&name=KICC&go=1");
    expect(intentPath({ kind: "search", query: "Sarit Centre", directions: false })).toBe("/open-location?q=Sarit+Centre");
  });
});
