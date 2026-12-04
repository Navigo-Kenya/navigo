import { walkwayWarnings } from "../WalkwayWarningsNote";
import { walkwaySticker } from "@/components/icons/reportIcons";

const w = (id: string, type = "flooded") => ({ id, type, label: "Flooded", note: null, along_m: 120, confirmations: 0 });

describe("walkwayWarnings", () => {
  it("lists each warning once, with the walk's destination", () => {
    const segs: any[] = [
      { mode: "WALK", to: { name: "Kencom" }, walkway_warnings: [w("a"), w("b", "dark")] },
      { mode: "BUS", to: { name: "Westlands" } },
      { mode: "WALK", to: { name: "Sarit Centre" }, walkway_warnings: [w("a")] },
    ];
    const list = walkwayWarnings(segs);
    expect(list.map((x) => x.id)).toEqual(["a", "b"]);
    expect(list[0].toName).toBe("Kencom");
  });

  it("is empty when nothing is reported", () => {
    expect(walkwayWarnings([{ mode: "WALK" } as any])).toEqual([]);
    expect(walkwayWarnings(undefined)).toEqual([]);
  });

  it("maps API path types to their stickers", () => {
    expect(walkwaySticker("flooded")).toBe("walk_flooded");
    expect(walkwaySticker("something_new")).toBe("walk_blocked");
  });
});
