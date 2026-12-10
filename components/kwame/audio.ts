// components/kwame/audio.ts
//
// Kwame's one audio player: a voice message played back (from this phone or
// the server), Kwame's spoken answer, an answer read aloud, Kwame speaking in
// voice mode (sentence by sentence, as the answer streams: `speech`). One
// thing plays at a time; whoever starts playing stops the one before. The
// screen reads `useKwameAudio` to show which bubble is playing and how far
// along it is.
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { File, Paths } from "expo-file-system";
import { create } from "zustand";
import { AiService, type VoiceSettings } from "@/services/ai";
import { Platform } from "react-native";
import { hasVoiceChatSession } from "@/modules/kwame-audio-session/src";

interface AudioState {
  /** What's playing: a message id, or "voice" in voice mode. */
  playingId: string | null;
  loadingId: string | null;
  /** 0–1. */
  progress: number;
  rate: 1 | 1.5 | 2;
}

export const useKwameAudio = create<AudioState>(() => ({ playingId: null, loadingId: null, progress: 0, rate: 1 }));

/**
 * Talking over Kwame in voice mode: Android (its voice_communication source
 * cancels his echo), and iOS builds with the voice-chat session (without it,
 * recording while he plays moves him to the earpiece, echo and all).
 */
export const CAN_BARGE_IN = Platform.OS === "android" || hasVoiceChatSession;

let player: AudioPlayer | null = null;
/**
 * Voice mode's microphone is open while Kwame speaks (barge-in): playing must
 * leave the audio session alone. On iOS, setting it back to playback stops
 * the recording and sends Kwame to the earpiece.
 */
let micHeld = false;
let sub: { remove: () => void } | null = null;
let onEnd: (() => void) | null = null;
let fileSeq = 0;

function finish() {
  const cb = onEnd;
  onEnd = null;
  useKwameAudio.setState({ playingId: null, progress: 0 });
  cb?.();
}

/** Writes base64 audio to a cache file (more reliable than a data: URI on both platforms). */
export function audioFile(base64: string, mime: string): string {
  const ext = /mpeg|mp3/.test(mime) ? "mp3" : /wav/.test(mime) ? "wav" : /ogg/.test(mime) ? "ogg" : "m4a";
  const f = new File(Paths.cache, `kwame-${Date.now()}-${++fileSeq}.${ext}`);
  f.write(base64, { encoding: "base64" });
  return f.uri;
}

export async function play(id: string, uri: string, opts: { rate?: number; onEnd?: () => void } = {}) {
  // Anything but voice mode's next piece ends voice mode's speech.
  if (id === "voice") halt();
  else stop();
  if (!micHeld) await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
  if (!player) player = createAudioPlayer(null, { updateInterval: 200 });
  player.replace({ uri });
  const rate = opts.rate ?? useKwameAudio.getState().rate;
  try { player.setPlaybackRate(rate, "high"); } catch {}
  onEnd = opts.onEnd ?? null;
  sub?.remove();
  sub = player.addListener("playbackStatusUpdate", (st) => {
    if (useKwameAudio.getState().playingId !== id) return;
    if (st.duration > 0) useKwameAudio.setState({ progress: Math.min(1, st.currentTime / st.duration) });
    if (st.didJustFinish) finish();
  });
  useKwameAudio.setState({ playingId: id, loadingId: null, progress: 0 });
  player.play();
}

/** Voice mode holds the microphone open while Kwame speaks (or lets it go). */
export function holdMic(on: boolean) {
  micHeld = on;
}

/** Stops what's playing, and voice mode's waiting pieces. */
export function stop() {
  speechQueue = [];
  speechDone = null;
  speechBusy = false;
  halt();
}

function halt() {
  if (player && useKwameAudio.getState().playingId) {
    try { player.pause(); } catch {}
  }
  onEnd = null;
  useKwameAudio.setState({ playingId: null, loadingId: null, progress: 0 });
}

export function setRate(rate: 1 | 1.5 | 2) {
  useKwameAudio.setState({ rate });
  try { player?.setPlaybackRate(rate, "high"); } catch {}
}

/**
 * Reads an answer aloud in Kwame's voice. An answer that already has its
 * voice (the rider spoke) plays that; otherwise POST /kwame/speak. A second
 * tap stops it.
 */
export async function readAloud(id: string, text: string, voice?: VoiceSettings, url?: string) {
  const st = useKwameAudio.getState();
  if (st.playingId === id || st.loadingId === id) return stop();
  stop();
  if (url) return play(id, url, { rate: 1 });
  useKwameAudio.setState({ loadingId: id });
  try {
    // /kwame/speak takes 1000 characters.
    const clean = text.replace(/\*\*|__|`|#+\s/g, "").slice(0, 1000);
    const { audio } = await AiService.speak(clean, voice);
    if (useKwameAudio.getState().loadingId !== id) return;
    await play(id, audioFile(audio, "audio/mpeg"), { rate: 1 });
  } catch {
    if (useKwameAudio.getState().loadingId === id) useKwameAudio.setState({ loadingId: null });
  }
}

// ── Voice mode: Kwame speaking as the answer streams ─────────────────────────

let speechQueue: string[] = [];
let speechDone: (() => void) | null = null;
let speechEnded = false;
/** A piece is playing or about to (play() is async: playingId comes a moment later). */
let speechBusy = false;

function nextSpeech() {
  const uri = speechQueue.shift();
  if (uri) {
    speechBusy = true;
    play("voice", uri, { rate: 1, onEnd: nextSpeech });
    return;
  }
  speechBusy = false;
  if (speechEnded) {
    const cb = speechDone;
    speechDone = null;
    cb?.();
  }
}

/** Kwame's voice in voice mode: pieces in the order they come, then `end`. */
export const speech = {
  /** A new answer: forget what was waiting. */
  begin() {
    stop();
    speechEnded = false;
  },
  push(base64: string, mime: string) {
    speechQueue.push(audioFile(base64, mime));
    if (!speechBusy) nextSpeech();
  },
  /** The answer has all come; `done` runs when the last piece has played (now, if nothing is). */
  end(done: () => void) {
    speechEnded = true;
    speechDone = done;
    if (!speechBusy) nextSpeech();
  },
  /** Barge-in, or the rider tapped: silence now. */
  cancel() {
    speechEnded = false;
    stop();
  },
};
