jest.mock("../apiClient", () => ({ fetchApi: jest.fn() }));

import { fetchApi } from "../apiClient";
import { blockAuthor, reasonsFor, reportContent } from "../moderation";
import { targetKey, useModerationStore } from "@/store/moderationStore";

describe("reasonsFor", () => {
  it("offers photo reasons only for photos and profiles", () => {
    expect(reasonsFor("place_photo").map((r) => r.key)).toContain("inappropriate");
    expect(reasonsFor("user").map((r) => r.key)).toContain("inappropriate");
    expect(reasonsFor("place_review").map((r) => r.key)).not.toContain("inappropriate");
  });

  it("doesn't call a profile false, and always ends with something else", () => {
    expect(reasonsFor("user").map((r) => r.key)).not.toContain("false");
    expect(reasonsFor("transit_report").map((r) => r.key)).toContain("false");
    for (const t of ["place_review", "stop_photo", "walkway_report", "user"] as const) {
      expect(reasonsFor(t).at(-1)?.key).toBe("other");
    }
  });
});

describe("api calls", () => {
  beforeEach(() => (fetchApi as jest.Mock).mockReset());

  it("sends the report with a trimmed note, or none", async () => {
    (fetchApi as jest.Mock).mockResolvedValue({ message: "Thanks" });
    await reportContent({ type: "place_review", id: "12", noun: "review" }, "spam", "  ads everywhere  ");
    expect(fetchApi).toHaveBeenCalledWith("/moderation/reports", {
      method: "POST",
      body: { type: "place_review", id: "12", reason: "spam", details: "ads everywhere" },
    });
    await reportContent({ type: "transit_report", id: "uuid-1", noun: "report" }, "false", "   ");
    expect((fetchApi as jest.Mock).mock.calls[1][1].body.details).toBeUndefined();
  });

  it("blocks by content, not by user id", async () => {
    (fetchApi as jest.Mock).mockResolvedValue({ data: { id: 5 }, message: "Blocked." });
    const res = await blockAuthor({ type: "transit_report", id: "uuid-2" });
    expect(fetchApi).toHaveBeenCalledWith("/moderation/blocks", { method: "POST", body: { type: "transit_report", id: "uuid-2" } });
    expect(res).toEqual({ id: 5, message: "Blocked." });
  });
});

describe("moderationStore", () => {
  it("hides reported content, and on a block hides the author and bumps the version", () => {
    const st = useModerationStore.getState();
    st.hide({ type: "place_review", id: 3 });
    expect(useModerationStore.getState().hidden[targetKey({ type: "place_review", id: 3 })]).toBe(true);

    const v = useModerationStore.getState().version;
    st.blocked({ type: "user", id: "42", noun: "profile", authorName: "Wanjiru", authorId: 42 });
    const after = useModerationStore.getState();
    expect(after.blockedUserIds[42]).toBe(true);
    expect(after.hidden["user:42"]).toBe(true);
    expect(after.version).toBe(v + 1);
  });

  it("opens and closes the sheet", () => {
    useModerationStore.getState().open({ type: "stop_photo", id: "9", noun: "photo" });
    expect(useModerationStore.getState().target?.id).toBe("9");
    useModerationStore.getState().close();
    expect(useModerationStore.getState().target).toBeNull();
  });
});
