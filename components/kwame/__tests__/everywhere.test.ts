// Kwame everywhere: what goes with a message from anywhere (the chat, voice
// mode, the dock), and the one voice session everyone reads.

jest.mock("expo-location", () => ({}));
jest.mock("@/services/calendarContext", () => ({ getUpcomingCalendarEvents: jest.fn(() => Promise.resolve([])) }));
jest.mock("@react-native-async-storage/async-storage", () => ({ getItem: jest.fn(() => Promise.resolve(null)), setItem: jest.fn(() => Promise.resolve()) }));
jest.mock("@/services/kwame", () => ({
  ALL_SOURCES_ON: { trips: true, saved: true, calendar: true, location: true, progress: true, memories: true },
  getAccountKwameSettings: jest.fn(),
  saveAccountKwameSettings: jest.fn(() => Promise.resolve()),
}));

import { kwameExtras, navContext, setHere } from "@/services/kwameContext";
import { useKwameSettingsStore } from "@/store/kwameSettingsStore";
import { bindVoiceController, useKwameVoice, voiceShortStatus, voiceStatus } from "@/store/kwameVoiceStore";
import { useNavStateStore } from "@/store/navStateStore";

const sources = (patch: Partial<Record<string, boolean>>) =>
  useKwameSettingsStore.setState((st) => ({ settings: { ...st.settings, sources: { ...st.settings.sources, ...patch } } }));

describe("what goes with a message", () => {
  beforeEach(() => {
    useNavStateStore.getState().clear();
    sources({ location: true, calendar: true });
  });

  it("sends where the rider is, unless they switched location off", () => {
    setHere(-1.2833, 36.8167);
    expect(kwameExtras()).toMatchObject({ lat: -1.2833, lng: 36.8167 });
    sources({ location: false });
    const e = kwameExtras();
    expect(e.lat).toBeUndefined();
    expect(e.lng).toBeUndefined();
  });

  it("sends the live trip only during one", () => {
    expect(kwameExtras().context).toBeUndefined();
    useNavStateStore.getState().publish({ tripStatus: "IN_TRANSIT", destination: "Westlands", currentLine: "46", stopsRemaining: 3 });
    expect(kwameExtras().context?.nav).toMatchObject({ trip_status: "IN_TRANSIT", destination: "Westlands", current_line: "46", stops_remaining: 3 });
    useNavStateStore.getState().publish({ tripStatus: "ARRIVED" });
    expect(navContext(useNavStateStore.getState().snapshot)).toBeNull();
  });

  it("always sends the voice", () => {
    expect(kwameExtras().voice_settings).toMatchObject({ speaking_rate: expect.any(Number) });
  });
});

describe("the voice session", () => {
  beforeEach(() => useKwameVoice.getState().end());

  it("starts full screen, or put away for push-to-talk", () => {
    useKwameVoice.getState().start();
    expect(useKwameVoice.getState()).toMatchObject({ active: true, expanded: true, oneShot: false });
    useKwameVoice.getState().end();
    useKwameVoice.getState().start({ expanded: false, oneShot: true });
    expect(useKwameVoice.getState()).toMatchObject({ active: true, expanded: false, oneShot: true });
  });

  it("opening voice mode during push-to-talk keeps the session going", () => {
    useKwameVoice.getState().start({ expanded: false, oneShot: true });
    const startedAt = useKwameVoice.getState().startedAt;
    useKwameVoice.getState().start({ expanded: true });
    expect(useKwameVoice.getState()).toMatchObject({ active: true, expanded: true, oneShot: false, startedAt });
  });

  it("puts voice mode away and back, and ends it", () => {
    useKwameVoice.getState().start();
    useKwameVoice.getState().minimise();
    expect(useKwameVoice.getState()).toMatchObject({ active: true, expanded: false });
    useKwameVoice.getState().expand();
    expect(useKwameVoice.getState().expanded).toBe(true);
    useKwameVoice.getState().end();
    expect(useKwameVoice.getState()).toMatchObject({ active: false, expanded: false });
    useKwameVoice.getState().expand();
    expect(useKwameVoice.getState().expanded).toBe(false);
  });

  it("buttons reach the host while it's mounted", () => {
    const tap = jest.fn(), release = jest.fn(), toggleMute = jest.fn();
    bindVoiceController({ tap, release, toggleMute });
    useKwameVoice.getState().tap();
    useKwameVoice.getState().release();
    useKwameVoice.getState().toggleMute();
    expect([tap, release, toggleMute].map((f) => f.mock.calls.length)).toEqual([1, 1, 1]);
    bindVoiceController(null);
    expect(() => useKwameVoice.getState().tap()).not.toThrow();
  });

  it("says what Kwame is doing", () => {
    expect(voiceStatus({ phase: "listening", muted: false, heard: false }, null, true)).toBe("Go ahead, I'm listening");
    expect(voiceStatus({ phase: "thinking", muted: false, heard: true }, "Checking routes…", true)).toBe("Checking routes…");
    expect(voiceStatus({ phase: "speaking", muted: false, heard: true }, null, false)).toBe("Tap to interrupt");
    expect(voiceStatus({ phase: "speaking", muted: true, heard: true }, null, true)).toBe("Muted");
    expect(voiceShortStatus({ phase: "speaking", muted: false })).toBe("Speaking");
  });
});
