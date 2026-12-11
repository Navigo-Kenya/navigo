import { dayHeading, formatDistance, formatFare, formatMinutes, groupByDay, modeIcon, modeLabel } from "@/utils/tripFormat";

describe("tripFormat", () => {
  it("words minutes", () => {
    expect(formatMinutes(7)).toBe("7 min");
    expect(formatMinutes(65)).toBe("1 h 05");
    expect(formatMinutes(120)).toBe("2 h");
    expect(formatMinutes(null)).toBe("0 min");
  });

  it("words distances", () => {
    expect(formatDistance(0)).toBeNull();
    expect(formatDistance(null)).toBeNull();
    expect(formatDistance(847)).toBe("850 m");
    expect(formatDistance(4230)).toBe("4.2 km");
    expect(formatDistance(31_600)).toBe("32 km");
  });

  it("words fares", () => {
    expect(formatFare(1250)).toBe("KES 1,250");
    expect(formatFare(80.4, "KES")).toBe("KES 80");
  });

  it("names modes, with a fallback", () => {
    expect(modeIcon("motorbike")).toBe("motorbike");
    expect(modeLabel("transit")).toBe("Matatu & bus");
    expect(modeLabel("teleport")).toBe("Trip");
  });

  const now = new Date(2026, 11, 11, 18, 0); // Friday 11 Dec 2026

  it("heads days relative to today", () => {
    expect(dayHeading(new Date(2026, 11, 11, 7, 30).toISOString(), now)).toBe("Today");
    expect(dayHeading(new Date(2026, 11, 10, 23, 59).toISOString(), now)).toBe("Yesterday");
    expect(dayHeading(new Date(2026, 11, 8, 9, 0).toISOString(), now)).toBe("Tuesday");
    expect(dayHeading(new Date(2026, 10, 3, 9, 0).toISOString(), now)).toBe("3 Nov");
    expect(dayHeading(new Date(2025, 10, 3, 9, 0).toISOString(), now)).toBe("3 Nov 2025");
  });

  it("puts a heading before each new day", () => {
    const trips = [
      { started_at: new Date(2026, 11, 11, 17, 0).toISOString() },
      { started_at: new Date(2026, 11, 11, 8, 0).toISOString() },
      { started_at: new Date(2026, 11, 10, 8, 0).toISOString() },
    ];
    const rows = groupByDay(trips, now);
    expect(rows.map((r) => (r.kind === "day" ? r.title : "trip"))).toEqual(["Today", "trip", "trip", "Yesterday", "trip"]);
  });
});
