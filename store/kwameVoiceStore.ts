// store/kwameVoiceStore.ts
//
// Talking to Kwame, from anywhere: one voice session for the whole app. It
// keeps going when the rider leaves the Kwame screen or the app (the dock,
// the lock screen and the Dynamic Island show it), and ends only when they
// end it. The work (the mic, hearing them stop, Kwame's voice) is done by
// components/kwame/voice/KwameVoiceHost, mounted once in app/_layout; this
// store is what everyone else reads and the buttons they press.
import { create } from "zustand";

export type VoicePhase = "idle" | "listening" | "thinking" | "speaking";

/** What the host does when a button is pressed (set while it's mounted). */
export interface VoiceController {
  /** The orb: talk, send what was said, or interrupt Kwame. */
  tap(): void;
  /** Push-to-talk let go: send what was said. */
  release(): void;
  toggleMute(): void;
}

interface VoiceState {
  /** A session is running. */
  active: boolean;
  /** The full-screen voice mode is showing (otherwise the dock shows it). */
  expanded: boolean;
  /** Push-to-talk: one question, answered aloud, then the session ends. */
  oneShot: boolean;
  phase: VoicePhase;
  muted: boolean;
  /** Something heard in this turn (the status says "Listening…"). */
  heard: boolean;
  /** What went wrong, for the screen ("Allow the microphone…"). */
  note: string | null;
  /** When the session began (the lock screen counts from it). */
  startedAt: number;

  start(opts?: { expanded?: boolean; oneShot?: boolean }): void;
  end(): void;
  expand(): void;
  minimise(): void;
  tap(): void;
  release(): void;
  toggleMute(): void;
}

let controller: VoiceController | null = null;

/** The host registers what the buttons do, and clears it as it unmounts. */
export function bindVoiceController(c: VoiceController | null) {
  controller = c;
}

export const useKwameVoice = create<VoiceState>((set, get) => ({
  active: false,
  expanded: false,
  oneShot: false,
  phase: "idle",
  muted: false,
  heard: false,
  note: null,
  startedAt: 0,

  start: (opts) => {
    const expanded = opts?.expanded ?? true;
    if (get().active) {
      // Already talking: a push-to-talk becomes "talk now"; voice mode opens.
      if (expanded) set({ expanded: true, oneShot: false });
      return;
    }
    set({ active: true, expanded, oneShot: !!opts?.oneShot, phase: "idle", muted: false, heard: false, note: null, startedAt: Date.now() });
  },
  end: () => set({ active: false, expanded: false, oneShot: false, phase: "idle", muted: false, heard: false, note: null }),
  expand: () => { if (get().active) set({ expanded: true, oneShot: false }); },
  minimise: () => set({ expanded: false }),
  tap: () => controller?.tap(),
  release: () => controller?.release(),
  toggleMute: () => controller?.toggleMute(),
}));

/** The words under the orb, the dock's pill and the lock screen say the same. */
export function voiceStatus(st: Pick<VoiceState, "phase" | "muted" | "heard">, tool: string | null, canInterruptByVoice: boolean): string {
  if (st.muted) return "Muted";
  switch (st.phase) {
    case "listening": return st.heard ? "Listening…" : "Go ahead, I'm listening";
    case "thinking": return tool ?? "Thinking…";
    case "speaking": return tool ?? (canInterruptByVoice ? "Talk or tap to interrupt" : "Tap to interrupt");
    default: return "Tap to talk";
  }
}

/** Short, for the dock and the lock screen. */
export function voiceShortStatus(st: Pick<VoiceState, "phase" | "muted">): string {
  if (st.muted) return "Muted";
  return st.phase === "listening" ? "Listening" : st.phase === "thinking" ? "Thinking" : st.phase === "speaking" ? "Speaking" : "Ready";
}
