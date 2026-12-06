import { clock12, nextChange, openNow, todayIndex, weekFromGoogle, weekFromRules } from "../placeHours";

// 2026-12-07 is a Monday.
const at = (day: number, hh: number, mm = 0) => new Date(2026, 11, 7 + day, hh, mm);

describe("placeHours", () => {
  const rules = [
    { day: "weekdays", from: "08:00", to: "17:00" },
    { day: "sat", from: "09:00", to: "13:00" },
    { day: "fri", from: "08:00", to: "20:30" },
  ];

  it("expands our rows into a week: a single day beats weekdays, uncovered days are closed", () => {
    const week = weekFromRules(rules)!;
    expect(week.map((d) => d.text)).toEqual([
      "8:00 AM – 5:00 PM", "8:00 AM – 5:00 PM", "8:00 AM – 5:00 PM", "8:00 AM – 5:00 PM",
      "8:00 AM – 8:30 PM", "9:00 AM – 1:00 PM", "Closed",
    ]);
    expect(week[0].name).toBe("Monday");
  });

  it("knows daily, 24 hours, labels and hours past midnight", () => {
    const week = weekFromRules([{ day: "daily", from: "00:00", to: "23:59" }, { day: "sun", label: "By appointment" }, { day: "sat", from: "18:00", to: "02:00" }])!;
    expect(week[0].text).toBe("Open 24 hours");
    expect(week[6].text).toBe("By appointment");
    expect(week[5].text).toBe("6:00 PM – 2:00 AM");
    expect(openNow(week, at(6, 1, 30))).toBe(true); // Sunday 1:30 AM, Saturday night still open
  });

  it("says open or closed now, and when that changes", () => {
    const week = weekFromRules(rules)!;
    expect(openNow(week, at(0, 10))).toBe(true);
    expect(nextChange(week, at(0, 10))).toBe("until 5:00 PM");
    expect(openNow(week, at(0, 7))).toBe(false);
    expect(nextChange(week, at(0, 7))).toBe("opens 8:00 AM");
    expect(nextChange(week, at(5, 14))).toBe("opens Mon 8:00 AM"); // Saturday afternoon
    expect(nextChange(week, at(4, 21))).toBe("opens tomorrow 9:00 AM"); // Friday night
  });

  it("reads Google's lines, and knows nothing without hours", () => {
    const week = weekFromGoogle(["Monday: 8:00 AM – 5:00 PM", "Tuesday: Closed"])!;
    expect(week[1]).toEqual({ name: "Tuesday", text: "Closed", ranges: [] });
    expect(openNow(week)).toBeNull();
    expect(weekFromRules([])).toBeNull();
    expect(weekFromGoogle(undefined)).toBeNull();
  });

  it("formats times and today", () => {
    expect(clock12(0)).toBe("12:00 AM");
    expect(clock12(12 * 60 + 5)).toBe("12:05 PM");
    expect(todayIndex(at(0, 9))).toBe(0);
    expect(todayIndex(at(6, 9))).toBe(6);
  });
});
