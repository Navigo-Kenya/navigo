// Shared links: what each thing shares as (utils/shareLinks).
jest.mock("@/services/apiClient", () => ({ __esModule: true, default: { post: jest.fn() } }));
jest.mock("react-native", () => ({ Share: { share: jest.fn(() => Promise.resolve()) } }));

import api from "@/services/apiClient";
import { journeyLink, placeLink, poiLink, routeLink, stopLink } from "../shareLinks";

const post = api.post as jest.Mock;
const KENCOM = { name: "Kencom", lat: -1.28637, lng: 36.82552 };
const WESTLANDS = { name: "Westlands", lat: -1.26766, lng: 36.80985 };

beforeEach(() => post.mockReset());

describe("shared links", () => {
  it("names a stop and one of our places by id", () => {
    expect(stopLink("MGR_NBO")).toBe("https://navigo.co.ke/s/MGR_NBO");
    expect(poiLink(1234)).toBe("https://navigo.co.ke/p/1234");
  });

  it("shares our places by id, without asking the api", async () => {
    await expect(placeLink({ id: "poi:77", name: "Sarit Centre", lat: -1.26, lng: 36.80 })).resolves.toBe("https://navigo.co.ke/p/77");
    expect(post).not.toHaveBeenCalled();
  });

  it("shares a journey as a short link", async () => {
    post.mockResolvedValue({ data: { code: "aB3xK9p", url: "https://navigo.co.ke/l/aB3xK9p" } });
    await expect(journeyLink(KENCOM, WESTLANDS)).resolves.toBe("https://navigo.co.ke/l/aB3xK9p");
    expect(post).toHaveBeenCalledWith("/links", { kind: "journey", payload: { from: KENCOM, to: WESTLANDS } }, expect.any(Object));
  });

  it("falls back to the long link when the api can't be reached", async () => {
    post.mockRejectedValue(new Error("offline"));
    const url = await journeyLink(KENCOM, WESTLANDS);
    expect(url).toBe(routeLink(WESTLANDS, KENCOM));
    expect(url).toContain("fName=Kencom");
    expect(url).toContain("tName=Westlands");
  });

  it("shares any other place (a search result, a reported spot) as a short link", async () => {
    post.mockResolvedValue({ data: { url: "https://navigo.co.ke/l/Qw7eRt2" } });
    await expect(placeLink({ id: "ChIJabc", name: "Accident", lat: -1.3, lng: 36.8, category: "Road report" })).resolves.toBe("https://navigo.co.ke/l/Qw7eRt2");
    expect(post.mock.calls[0][1]).toEqual({ kind: "place", payload: { name: "Accident", lat: -1.3, lng: 36.8, category: "Road report" } });
  });
});

describe("where a notification's link goes in the app", () => {
  const { appPathOf } = jest.requireActual("../shareLinks") as typeof import("../shareLinks");
  it("keeps app paths, turns Navigo links into paths, refuses the rest", () => {
    expect(appPathOf("/route")).toBe("/route");
    expect(appPathOf("https://navigo.co.ke/l/aB3xK9p")).toBe("/l/aB3xK9p");
    expect(appPathOf("https://www.navigo.co.ke/s/MGR_NBO")).toBe("/s/MGR_NBO");
    expect(appPathOf("https://navigo.co.ke/route?tLat=-1.2&tName=X")).toBe("/route?tLat=-1.2&tName=X");
    expect(appPathOf("https://navigo.co.ke")).toBe("/(tabs)/map");
    expect(appPathOf("https://evil.example/l/abc")).toBeNull();
    expect(appPathOf(42)).toBeNull();
    expect(appPathOf("")).toBeNull();
  });
});
