jest.mock("../apiClient", () => ({ fetchApi: jest.fn() }));

import { appendJourneyPage, nextDeparturesNotice, type Route } from "../route";

const route = (summary: string, departure_at: string | null, extra: Partial<Route> = {}): Route =>
  ({
    polyline_encoding: "google",
    type: "direct",
    summary,
    departure_at,
    total_duration: 1800,
    total_walk_distance: 300,
    total_distance: 6000,
    segments: [],
    ...extra,
  }) as unknown as Route;

describe("nextDeparturesNotice", () => {
  it("is null when the journeys answer the time asked", () => {
    expect(nextDeparturesNotice([route("Via 11", "2026-12-07T08:06:00+03:00")], "2026-12-07")).toBeNull();
  });

  it("says tomorrow, with the first departure of all the journeys", () => {
    const routes = [
      route("Via 135 → 11", "2026-12-08T06:01:00+03:00", { schedule_notice: "next_departures" }),
      route("Via 48C → 33B", "2026-12-08T05:51:00+03:00", { schedule_notice: "next_departures" }),
    ];
    expect(nextDeparturesNotice(routes, "2026-12-07")).toBe(
      "No departures at that time. These are the next ones, from 5:51 AM tomorrow."
    );
  });

  it("gives the time alone the same day, and the weekday further ahead", () => {
    const later = [route("SGR", "2026-12-07T14:39:00+03:00", { schedule_notice: "next_departures" })];
    expect(nextDeparturesNotice(later, "2026-12-07")).toBe(
      "No departures at that time. These are the next ones, from 2:39 PM."
    );
    const weekend = [route("SGR", "2026-12-12T08:00:00+03:00", { schedule_notice: "next_departures" })];
    expect(nextDeparturesNotice(weekend, "2026-12-07")).toBe(
      "No departures at that time. These are the next ones, from 8:00 AM on Saturday."
    );
  });
});

describe("appendJourneyPage", () => {
  it("adds the new page's journeys, tagged with their page, without repeating any", () => {
    const first = [route("Via 135 → 11", "2026-12-07T08:00:00+03:00"), route("Via 48C → 33B", "2026-12-07T08:26:00+03:00")];
    const next = [
      route("Via 48C → 33B", "2026-12-07T08:26:00+03:00"), // already shown
      route("Via 135 → 11", "2026-12-07T08:18:00+03:00"), // a later run of the same journey
      route("Via 48C → 33C", "2026-12-07T08:26:00+03:00"),
    ];
    const merged = appendJourneyPage(first, next, 1);
    expect(merged.map((r) => `${r.summary} ${r.departure_at?.slice(11, 16)} p${r.page ?? 0}`)).toEqual([
      "Via 135 → 11 08:00 p0",
      "Via 48C → 33B 08:26 p0",
      "Via 135 → 11 08:18 p1",
      "Via 48C → 33C 08:26 p1",
    ]);
  });
});
