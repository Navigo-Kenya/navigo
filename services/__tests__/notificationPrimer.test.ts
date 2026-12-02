// When Navigo explains notifications before the phone asks (services/notifications).
const perms = { status: "undetermined", canAskAgain: true };
jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn(async () => perms),
  requestPermissionsAsync: jest.fn(async () => ({ status: "denied" })),
}));
const store: Record<string, string> = {};
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (k: string) => store[k] ?? null),
    setItem: jest.fn(async (k: string, v: string) => { store[k] = v; }),
  },
}));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("../apiClient", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), delete: jest.fn() } }));
jest.mock("../inAppNotifications", () => ({ foregroundPresentation: jest.fn(), setTripActive: jest.fn() }));
jest.mock("@/store/authStore", () => ({ useAuthStore: { getState: () => ({ isAuthenticated: false }) } }));

import { askForNotifications, primerAnswered, usePrimerStore } from "../notifications";

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  perms.status = "undetermined";
  perms.canAskAgain = true;
  usePrimerStore.getState().hide();
});

describe("asking for notifications", () => {
  it("explains first, on a trip, when the phone can still ask", async () => {
    await askForNotifications("trip");
    expect(usePrimerStore.getState().reason).toBe("trip");
  });

  it("doesn't when they're already on, or the phone can't ask any more", async () => {
    perms.status = "granted";
    await askForNotifications("trip");
    expect(usePrimerStore.getState().reason).toBeNull();
    perms.status = "denied";
    perms.canAskAgain = false;
    await askForNotifications("trip");
    expect(usePrimerStore.getState().reason).toBeNull();
  });

  it("after a 'Not now', waits a fortnight; after two, stops (settings can still ask)", async () => {
    await askForNotifications("trip");
    await primerAnswered(false);
    await askForNotifications("trip");
    expect(usePrimerStore.getState().reason).toBeNull();

    store["navigo.notifPrimer"] = JSON.stringify({ at: Date.now() - 15 * 86_400_000, no: 1 });
    await askForNotifications("trip");
    expect(usePrimerStore.getState().reason).toBe("trip");
    await primerAnswered(false);
    store["navigo.notifPrimer"] = JSON.stringify({ at: Date.now() - 40 * 86_400_000, no: 2 });
    await askForNotifications("trip");
    expect(usePrimerStore.getState().reason).toBeNull();

    await askForNotifications("settings");
    expect(usePrimerStore.getState().reason).toBe("settings");
  });
});
