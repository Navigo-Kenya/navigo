// The journey on the lock screen: what each moment reads as (services/liveActivity, activityContent).
jest.mock("navigo-live-activity", () => ({
  isLiveActivitySupported: () => false,
  liveActivityProblem: () => "not in tests",
  startNavActivity: jest.fn(async () => false),
  updateNavActivity: jest.fn(async () => false),
  stopNavActivity: jest.fn(async () => false),
}));
jest.mock("expo-notifications", () => ({ AndroidImportance: { LOW: 2 }, scheduleNotificationAsync: jest.fn(), setNotificationChannelAsync: jest.fn() }));
jest.mock("@notifee/react-native", () => { throw new Error("not in tests"); });

import { activityContent, modeSymbol, type JourneyMoment } from "../liveActivity";

const NOW = new Date(2026, 11, 2, 12, 30).getTime();
const ETA = new Date(2026, 11, 2, 12, 45);
const seg = (mode: string, extra: Record<string, unknown> = {}) =>
  ({ mode, duration: 0, distance: 0, coordinates: [], walk_steps: [], from: { name: "" }, to: { name: "" }, ...extra }) as any;

const JOURNEY = [
  seg("WALK", { to: { name: "Kencom Stage" } }),
  seg("BUS", { route_name: "46", route_color: "1f5fd1", headsign: "Westlands", from: { name: "Kencom Stage" }, to: { name: "Westlands" } }),
  seg("WALK", { to: { name: "Destination" } }),
];

const moment = (over: Partial<JourneyMoment>): JourneyMoment => ({
  phase: "walk", paused: false, arrived: false, destination: "Sarit Centre", segments: JOURNEY, leg: 0,
  stopsRemaining: null, currentStopName: null, eta: ETA, remainingDistanceM: 3000, totalDistanceM: 4000, ...over,
});

describe("the journey on the lock screen", () => {
  it("walking to the stop: where to, then the line", () => {
    const c = activityContent(moment({}), NOW);
    expect(c.phase).toBe("walk");
    expect(c.title).toBe("Walk to Kencom Stage");
    expect(c.subtitle).toMatch(/^Then line 46 · arrive 12:45/);
    expect(c.lineName).toBe("46");
    expect(c.lineColor).toBe("#1F5FD1");
    expect(c.modeSymbol).toBe("figure.walk");
    expect(c.minutesLeft).toBe(15);
    expect(c.progress).toBeCloseTo(0.25);
    expect(c.etaEpoch).toBe(Math.round(ETA.getTime() / 1000));
  });

  it("waiting: the line, which way, and where", () => {
    const c = activityContent(moment({ phase: "wait", leg: 1 }), NOW);
    expect(c.title).toBe("Wait for line 46");
    expect(c.subtitle).toBe("Towards Westlands, at Kencom Stage");
    expect(c.modeSymbol).toBe("bus.fill");
  });

  it("riding: the line, stops left, and the stop just passed", () => {
    const c = activityContent(moment({ phase: "ride", leg: 1, stopsRemaining: 4, currentStopName: "Museum Hill" }), NOW);
    expect(c.title).toBe("Line 46 to Westlands");
    expect(c.subtitle).toBe("4 stops left · passing Museum Hill");
    expect(c.stopsLeft).toBe(4);
  });

  it("one stop left: get off at the next stop", () => {
    const c = activityContent(moment({ phase: "ride", leg: 1, stopsRemaining: 1 }), NOW);
    expect(c.phase).toBe("alight");
    expect(c.title).toBe("Get off at the next stop");
    expect(c.subtitle).toBe("Westlands");
    expect(activityContent(moment({ phase: "ride", leg: 1, stopsRemaining: 0 }), NOW).title).toBe("Get off now");
  });

  it("the last walk: to the destination, how far, when", () => {
    const c = activityContent(moment({ leg: 2, remainingDistanceM: 352 }), NOW);
    expect(c.title).toBe("Walk to Sarit Centre");
    expect(c.subtitle).toMatch(/^350 m · arrive 12:45/);
    expect(c.lineName).toBe("");
  });

  it("paused and arrived", () => {
    expect(activityContent(moment({ paused: true }), NOW)).toMatchObject({ phase: "paused", title: "Trip paused", subtitle: "To Sarit Centre", isPaused: true });
    expect(activityContent(moment({ arrived: true }), NOW)).toMatchObject({ phase: "arrived", title: "You've arrived", subtitle: "Sarit Centre", progress: 1 });
  });

  it("a train without a line name, a colour it can't read, no arrival time", () => {
    const train = [seg("RAIL", { route_color: "not-a-colour", from: { name: "Nairobi Central" }, to: { name: "Syokimau" } })];
    const c = activityContent(moment({ phase: "wait", segments: train, leg: 0, eta: null }), NOW);
    expect(c.title).toBe("Wait for the train");
    expect(c.lineColor).toBe("#FF6F00");
    expect(c.modeSymbol).toBe("tram.fill");
    expect(c.minutesLeft).toBe(-1);
    expect(c.etaEpoch).toBe(0);
  });

  it("names a symbol for every mode", () => {
    expect(["WALK", "BUS", "RAIL", "FERRY", "BICYCLE", "MOTORBIKE", "CAR", "??"].map(modeSymbol))
      .toEqual(["figure.walk", "bus.fill", "tram.fill", "ferry.fill", "bicycle", "scooter", "car.fill", "location.fill"]);
  });
});
