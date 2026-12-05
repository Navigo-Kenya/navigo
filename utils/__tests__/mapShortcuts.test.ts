import { buildShortcuts } from "@/utils/mapShortcuts";

const home = { id: 1, name: "Home", lat: -1.3, lng: 36.78 };
const work = { id: 2, name: "Work", lat: -1.2676, lng: 36.8108 };
const kencom = { id: "0412KNC", name: "Kencom/Ambassadeur", lat: -1.2853, lng: 36.8247 };
const me = { lat: -1.2864, lng: 36.8252 };

describe("buildShortcuts", () => {
  it("puts Work first in the morning and Home first after", () => {
    expect(buildShortcuts({ home, work, hour: 7 }).map((s) => s.kind)).toEqual(["work", "home"]);
    expect(buildShortcuts({ home, work, hour: 17 }).map((s) => s.kind)).toEqual(["home", "work"]);
  });

  it("adds the nearest stage with its walk", () => {
    const s = buildShortcuts({ home, nearestStage: kencom, me, hour: 17 });
    expect(s[1]).toMatchObject({ kind: "stage", label: "Kencom/Ambassadeur", sub: "2 min walk" });
  });

  it("adds up to two recent places, never the same spot twice", () => {
    const recents = [
      { id: "a", name: "Yaya Centre", lat: -1.2925, lng: 36.7876 },
      { id: "b", name: "Home again", lat: -1.30001, lng: 36.78001 }, // where Home is
      { id: "c", name: "Sarit Centre", lat: -1.2614, lng: 36.8022 },
      { id: "d", name: "Junction Mall", lat: -1.2983, lng: 36.7622 },
    ];
    const s = buildShortcuts({ home, recents, hour: 17 });
    expect(s.map((x) => x.label)).toEqual(["Home", "Yaya Centre", "Sarit Centre"]);
  });

  it("leaves out where you're standing, and what can't be placed", () => {
    const s = buildShortcuts({
      me,
      recents: [{ id: "here", name: "Kencom", lat: -1.28641, lng: 36.82521 }, { name: "", lat: 1, lng: 1 }, { name: "Nowhere", lat: NaN, lng: 36 }],
      hour: 9,
    });
    expect(s).toEqual([]);
  });

  it("shows nothing for a first run with nothing known", () => {
    expect(buildShortcuts({ hour: 12 })).toEqual([]);
  });
});
