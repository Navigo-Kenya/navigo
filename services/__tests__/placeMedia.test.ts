jest.mock("../apiClient", () => {
  const post = jest.fn().mockResolvedValue({ data: { data: { id: 1, type: "video", status: "pending" }, points_awarded: 0, new_badges: [] } });
  return { __esModule: true, default: { post }, fetchApi: jest.fn() };
});

import api from "../apiClient";

// React Native's FormData keeps file parts as objects; record them the same way.
class RecordingFormData {
  _parts: [string, any][] = [];
  append(name: string, value: any) {
    this._parts.push([name, value]);
  }
}
(global as any).FormData = RecordingFormData;
import { uploadPlaceMedia } from "../places";

/** The parts of the FormData the app sent, by name. */
function parts(): Record<string, any> {
  const form = (api.post as jest.Mock).mock.calls.at(-1)[1] as FormData;
  return Object.fromEntries((form as any)._parts);
}

describe("uploadPlaceMedia", () => {
  beforeEach(() => (api.post as jest.Mock).mockClear());

  it("sends a video with its poster, length and review", async () => {
    await uploadPlaceMedia("poi", "42", { uri: "file:///clip.mov", kind: "video", posterUri: "file:///frame.jpg", duration: 12.44 }, { reviewId: 7 });
    const [url, , config] = (api.post as jest.Mock).mock.calls[0];
    expect(url).toBe("/places/poi/42/photos");
    const p = parts();
    expect(p.video).toMatchObject({ uri: "file:///clip.mov", type: "video/quicktime" });
    expect(p.poster).toMatchObject({ uri: "file:///frame.jpg", type: "image/jpeg" });
    expect(p.duration).toBe("12.4");
    expect(p.review_id).toBe("7");
    expect(p.photo).toBeUndefined();
    expect(config.timeout).toBeGreaterThanOrEqual(180_000);
  });

  it("sends a photo on its own, with a caption and no review", async () => {
    await uploadPlaceMedia("poi", "42", { uri: "file:///gate.png", kind: "photo" }, { caption: "Main gate" });
    const p = parts();
    expect(p.photo).toMatchObject({ uri: "file:///gate.png", type: "image/png" });
    expect(p.caption).toBe("Main gate");
    expect(p.review_id).toBeUndefined();
    expect(p.video).toBeUndefined();
  });

  it("reports upload progress as a fraction", async () => {
    const seen: number[] = [];
    await uploadPlaceMedia("poi", "42", { uri: "file:///a.jpg", kind: "photo" }, { onProgress: (f) => seen.push(f) });
    const config = (api.post as jest.Mock).mock.calls[0][2];
    config.onUploadProgress({ loaded: 50, total: 200 });
    config.onUploadProgress({ loaded: 250, total: 200 });
    expect(seen).toEqual([0.25, 1]);
  });
});
