import {
  LONG_WAIT_MS,
  NUDGE_GAP_MS,
  freshMemory,
  hazardNudge,
  isPassengerLeg,
  remember,
  waitNudge,
} from "@/services/kwameTripNudges";

const T0 = 1_800_000_000_000;
const jam = { id: "r1", type: "traffic_jam", aheadM: 640, passed: false };

describe("Kwame's trip nudges", () => {
  it("only speaks to passengers", () => {
    expect(isPassengerLeg("BUS")).toBe(true);
    expect(isPassengerLeg("RAIL")).toBe(true);
    expect(isPassengerLeg("WALK")).toBe(false);
    expect(isPassengerLeg("CAR")).toBe(false);
    expect(isPassengerLeg(null)).toBe(false);
    expect(hazardNudge(jam, { mode: "CAR", line: null, now: T0 }, freshMemory())).toBeNull();
  });

  it("words a report ahead with a question ready", () => {
    const n = hazardNudge({ ...jam, type: "accident" }, { mode: "BUS", line: "46", now: T0 }, freshMemory());
    expect(n?.key).toBe("hazard:r1");
    expect(n?.text).toBe("An accident was reported about 600 m ahead on your 46 matatu's way. You may be held up.");
    expect(n?.ask).toBe("Is there a faster way from here?");
  });

  it("ignores reports that don't matter to a passenger, and passed ones", () => {
    expect(hazardNudge({ ...jam, type: "police_check" }, { mode: "BUS", line: null, now: T0 }, freshMemory())).toBeNull();
    expect(hazardNudge({ ...jam, passed: true, aheadM: null }, { mode: "BUS", line: null, now: T0 }, freshMemory())).toBeNull();
  });

  it("never says the same thing twice, waits between nudges, and stops at three", () => {
    let mem = freshMemory();
    const first = hazardNudge(jam, { mode: "BUS", line: null, now: T0 }, mem)!;
    mem = remember(mem, first, T0);
    expect(hazardNudge(jam, { mode: "BUS", line: null, now: T0 + NUDGE_GAP_MS * 2 }, mem)).toBeNull();
    expect(hazardNudge({ ...jam, id: "r2" }, { mode: "BUS", line: null, now: T0 + 60_000 }, mem)).toBeNull();

    let t = T0;
    for (const id of ["r2", "r3"]) {
      t += NUDGE_GAP_MS;
      const n = hazardNudge({ ...jam, id }, { mode: "BUS", line: null, now: t }, mem)!;
      mem = remember(mem, n, t);
    }
    expect(mem.count).toBe(3);
    expect(hazardNudge({ ...jam, id: "r4" }, { mode: "BUS", line: null, now: t + NUDGE_GAP_MS }, mem)).toBeNull();
  });

  it("speaks up after a long wait at the stage", () => {
    const ctx = { status: "WAITING_FOR_BUS", waitingSince: T0, stopName: "Kencom", line: "111", now: T0 + LONG_WAIT_MS - 1 };
    expect(waitNudge(ctx, freshMemory())).toBeNull();
    const n = waitNudge({ ...ctx, now: T0 + LONG_WAIT_MS + 120_000 }, freshMemory());
    expect(n?.text).toBe("Still waiting for the 111 at Kencom? It's been 17 minutes. I can look for another way.");
    expect(waitNudge({ ...ctx, status: "IN_TRANSIT", now: T0 + LONG_WAIT_MS * 2 }, freshMemory())).toBeNull();
  });
});
