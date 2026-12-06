import { router } from "expo-router";
import { isTabPath, openAppPath } from "../openAppPath";

jest.mock("expo-router", () => ({ router: { push: jest.fn(), dismissTo: jest.fn() } }));

describe("openAppPath", () => {
  beforeEach(() => jest.clearAllMocks());

  it("goes back to the open tabs for a tab screen, never a second copy", () => {
    openAppPath("/(tabs)/contribution");
    expect(router.dismissTo).toHaveBeenCalledWith("/(tabs)/contribution");
    expect(router.push).not.toHaveBeenCalled();
  });

  it("pushes any other screen", () => {
    openAppPath("/(account)/leaderboard");
    openAppPath("/s/12");
    expect(router.push).toHaveBeenCalledTimes(2);
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it("knows a tab path, with or without a query", () => {
    expect(isTabPath("/(tabs)/map")).toBe(true);
    expect(isTabPath("/(tabs)?x=1")).toBe(true);
    expect(isTabPath("/(tabsy)/map")).toBe(false);
    expect(isTabPath("/route")).toBe(false);
  });
});
