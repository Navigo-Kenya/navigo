// components/kwame/voice/KwameVoiceHost.tsx
//
// The one voice session, mounted once in app/_layout. While it runs, it
// listens, hears the rider stop (silence after speech, measured against the
// room's own noise), sends what they said to the open chat, and Kwame speaks
// the answer sentence by sentence as it's written; then it listens again if
// "Keep listening" is on. Talking over him interrupts (Android always; iOS on
// builds with the voice-chat session). The full-screen voice mode is one view
// of it; the dock, the lock screen and the Dynamic Island are the others.
//
// It keeps going outside the app: on iOS the audio session stays in
// voice-chat mode (speaker, echo cancellation) for the whole session, with
// background audio; on Android a microphone foreground service carries
// Kwame's notification (Mute, End). Push-to-talk from the dock is a session
// of one question.
import React, { useCallback, useEffect, useRef } from "react";
import { AppState, Platform, useColorScheme } from "react-native";
import { useSharedValue, withTiming } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from "expo-audio";
import { File } from "expo-file-system";
import { hasVoiceChatSession, resetSession, startVoiceChat } from "@/modules/kwame-audio-session/src";
import { kwameExtras, warmUp } from "@/services/kwameContext";
import { VoiceActivity } from "@/services/kwameVoiceActivity";
import { useKwameSettingsStore } from "@/store/kwameSettingsStore";
import { useKwameStore } from "@/store/kwameStore";
import { bindVoiceController, useKwameVoice, voiceShortStatus, type VoicePhase } from "@/store/kwameVoiceStore";
import { CAN_BARGE_IN, holdMic, speech, stop as stopAudio } from "../audio";
import { kwamePalette } from "../theme";
import { VoiceScreen } from "../VoiceMode";

// Android's voice-communication source cancels the phone's own speaker (Kwame's echo).
const RECORDING = {
  ...RecordingPresets.HIGH_QUALITY,
  isMeteringEnabled: true, sampleRate: 16000, numberOfChannels: 1, bitRate: 32000,
  android: { ...RecordingPresets.HIGH_QUALITY.android, audioSource: "voice_communication" as const },
};
/** iOS builds with the voice-chat session keep it for the whole session (and so can listen in the background). */
const IOS_SESSION = Platform.OS === "ios" && hasVoiceChatSession;
const ECHO_LEARN_MS = 700;
const BARGE_DB = 12;
const BARGE_SAMPLES = 3;
const CALIBRATE_MS = 450;
const NO_SPEECH_MS = 9000;
const MAX_TURN_MS = 45_000;

/** The session's audio: recording allowed while listening (always, with the iOS voice-chat session), and kept in the background. */
function sessionMode(recording: boolean) {
  return setAudioModeAsync({
    allowsRecording: IOS_SESSION || recording,
    playsInSilentMode: true,
    shouldPlayInBackground: true,
    // Android carries the mic with Kwame's own foreground service (services/kwameVoiceActivity), not expo-audio's.
    allowsBackgroundRecording: Platform.OS === "ios",
  }).catch(() => {});
}

export function KwameVoiceHost() {
  const active = useKwameVoice((st) => st.active);
  return active ? <Session /> : null;
}

function Session() {
  const dark = useColorScheme() === "dark";
  const recorder = useAudioRecorder(RECORDING);
  const rec = useAudioRecorderState(recorder, 80);
  const phase = useKwameVoice((st) => st.phase);
  const expanded = useKwameVoice((st) => st.expanded);
  const alive = useRef(true);
  const turnRef = useRef(0);
  const vad = useRef({ started: 0, floor: -50, samples: [] as number[], heard: false, lastVoice: 0 });
  /** While Kwame speaks: the mic listening for the rider talking over him. */
  const barge = useRef({ on: false, started: 0, echo: [] as number[], loud: 0 });
  const level = useSharedValue(0);

  const setPhase = (p: VoicePhase) => { if (alive.current) useKwameVoice.setState({ phase: p }); };
  const setNote = (note: string | null) => { if (alive.current) useKwameVoice.setState({ note }); };
  const muted = () => useKwameVoice.getState().muted;
  const end = () => useKwameVoice.getState().end();

  const stopBargeIn = useCallback(async () => {
    if (!barge.current.on) return;
    barge.current.on = false;
    try { await recorder.stop(); } catch {}
  }, [recorder]);

  const listen = useCallback(async () => {
    if (!alive.current) return;
    await stopBargeIn();
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) { setNote("Allow the microphone in Settings to talk to Kwame."); setPhase("idle"); return; }
      stopAudio();
      await sessionMode(true);
      await recorder.prepareToRecordAsync();
      // expo-audio prepares in the default (earpiece) mode: back to voice chat.
      if (IOS_SESSION) { try { startVoiceChat(); } catch {} }
      recorder.record();
      vad.current = { started: Date.now(), floor: -50, samples: [], heard: false, lastVoice: 0 };
      useKwameVoice.setState({ note: null, heard: false });
      setPhase("listening");
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {
      setPhase("idle");
    }
  }, [recorder, stopBargeIn]);

  /**
   * Kwame is about to speak: open the mic to hear the rider talking over him.
   * Resolves once it's ready (his first words wait for it: changing the iOS
   * session under them would cut them off). Never rejects.
   */
  const startBargeIn = useCallback(async () => {
    if (!CAN_BARGE_IN || !useKwameSettingsStore.getState().settings.bargeIn || muted() || barge.current.on) return;
    try {
      await recorder.prepareToRecordAsync();
      if (IOS_SESSION) startVoiceChat();
      recorder.record();
      barge.current = { on: true, started: Date.now(), echo: [], loud: 0 };
    } catch {}
  }, [recorder]);

  const afterSpeaking = useCallback(async () => {
    if (!alive.current) return;
    await stopBargeIn();
    setPhase("idle");
    if (useKwameVoice.getState().oneShot) { end(); return; }
    if (useKwameSettingsStore.getState().settings.autoListen && !muted()) setTimeout(listen, 350);
  }, [listen, stopBargeIn]);

  const finishTurn = useCallback(async (send: boolean) => {
    setPhase(send ? "thinking" : "idle");
    const startedAt = vad.current.started;
    try { await recorder.stop(); } catch {}
    await sessionMode(false);
    const uri = recorder.uri;
    if (!send || !uri || !alive.current) {
      if (!send) setPhase("idle");
      if (useKwameVoice.getState().oneShot) end();
      return;
    }
    try {
      const base64 = await new File(uri).base64();
      const turn = ++turnRef.current;
      speech.begin();
      // Kwame's first words wait for the mic that listens for the rider talking over him.
      let ready: Promise<void> | null = null;
      await useKwameStore.getState().send(
        { audio: { base64, mime: "audio/mp4", uri, seconds: Math.round((Date.now() - startedAt) / 1000) } },
        {
          ...kwameExtras(), speak: true, audio_stream: true,
          onAudio: (a) => {
            // A turn the rider talked over is over.
            if (!alive.current || turn !== turnRef.current) return;
            if (!ready) {
              setPhase("speaking");
              ready = startBargeIn();
            }
            ready.then(() => {
              if (alive.current && turn === turnRef.current) speech.push(a.base64, a.mime);
            });
          },
        },
      );
      if (!alive.current || turn !== turnRef.current) return;
      if (ready) {
        await ready;
        speech.end(afterSpeaking);
      } else {
        setPhase("idle");
        const failure = useKwameStore.getState().failure;
        if (failure) setNote(failure.message);
        if (useKwameVoice.getState().oneShot) end();
      }
    } catch {
      if (alive.current) setPhase("idle");
    }
  }, [recorder, startBargeIn, afterSpeaking]);

  /** Kwame stops (what he'd written stays in the chat) and listens. */
  const interrupt = useCallback(() => {
    turnRef.current++;
    speech.cancel();
    if (useKwameStore.getState().streaming) useKwameStore.getState().stop();
    listen();
  }, [listen]);

  // What the buttons do (the full screen, the dock, the lock screen).
  const latest = useRef({ finishTurn, listen, interrupt, stopBargeIn });
  latest.current = { finishTurn, listen, interrupt, stopBargeIn };
  useEffect(() => {
    bindVoiceController({
      tap: () => {
        const { phase: p, muted: m } = useKwameVoice.getState();
        Haptics.selectionAsync();
        if (p === "speaking") latest.current.interrupt();
        else if (p === "listening") latest.current.finishTurn(vad.current.heard);
        else if (p === "idle" && !m) latest.current.listen();
      },
      release: () => {
        if (useKwameVoice.getState().phase === "listening") latest.current.finishTurn(vad.current.heard);
        else if (useKwameVoice.getState().phase === "idle") useKwameVoice.getState().end();
      },
      toggleMute: () => {
        Haptics.selectionAsync();
        const { phase: p, muted: m } = useKwameVoice.getState();
        if (!m) {
          if (p === "listening") latest.current.finishTurn(false);
          latest.current.stopBargeIn();
        } else if (p === "idle") {
          setTimeout(() => latest.current.listen(), 100);
        }
        useKwameVoice.setState({ muted: !m });
      },
    });
    return () => bindVoiceController(null);
  }, []);

  // Start listening as it opens; stop everything as it ends.
  useEffect(() => {
    alive.current = true;
    // Kwame's voice plays in the session's own mode (an older iOS build has none: it switches as before).
    holdMic(IOS_SESSION || Platform.OS === "android");
    warmUp();
    useKwameStore.getState().hydrate();
    const st = useKwameVoice.getState();
    VoiceActivity.start({ status: voiceShortStatus(st), phase: st.phase, muted: st.muted, startedAt: st.startedAt });
    listen();
    const turns = turnRef;
    return () => {
      alive.current = false;
      turns.current++;
      speech.cancel();
      recorder.stop().catch(() => {});
      holdMic(false);
      resetSession();
      setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true, shouldPlayInBackground: false, allowsBackgroundRecording: false }).catch(() => {});
      VoiceActivity.end();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The lock screen, the Dynamic Island and Android's notification follow the session.
  useEffect(() => useKwameVoice.subscribe((st, prev) => {
    if (!st.active || (st.phase === prev.phase && st.muted === prev.muted)) return;
    VoiceActivity.update({ status: voiceShortStatus(st), phase: st.phase, muted: st.muted, startedAt: st.startedAt });
  }), []);

  // Their buttons: Mute and End.
  useEffect(() => VoiceActivity.onAction((action) => {
    if (action === "end") useKwameVoice.getState().end();
    else if (action === "mute") useKwameVoice.getState().toggleMute();
  }), []);

  // Leaving the app without a way to keep listening (an older build): the session pauses rather than records nothing.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (app) => {
      if (app === "background" && !VoiceActivity.keepsListeningInBackground()) useKwameVoice.getState().end();
    });
    return () => sub.remove();
  }, []);

  // Talking over Kwame: louder than his own echo (learned as he starts) for a moment.
  useEffect(() => {
    const b = barge.current;
    if (phase !== "speaking" || !b.on) return;
    const db = rec.metering ?? -60;
    if (Date.now() - b.started < ECHO_LEARN_MS) {
      b.echo.push(db);
      return;
    }
    const echo = b.echo.length ? Math.max(...b.echo) : -45;
    const floor = useKwameSettingsStore.getState().settings.silenceThresholdDb;
    b.loud = db > Math.max(echo + BARGE_DB, floor) ? b.loud + 1 : 0;
    if (b.loud >= BARGE_SAMPLES) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      interrupt();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec.metering, rec.durationMillis, phase]);

  // Hearing the rider stop: silence after speech, measured against the room.
  useEffect(() => {
    if (phase !== "listening") return;
    const settings = useKwameSettingsStore.getState().settings;
    const db = rec.metering ?? -60;
    const v = vad.current;
    const now = Date.now();
    level.value = withTiming(Math.max(0, Math.min(1, (db + 55) / 45)), { duration: 90 });
    if (now - v.started < CALIBRATE_MS) {
      v.samples.push(db);
      v.floor = v.samples.reduce((a, b) => a + b, 0) / v.samples.length;
      return;
    }
    const speechAt = Math.max(v.floor + 10, settings.silenceThresholdDb);
    if (db > speechAt) {
      if (!v.heard) useKwameVoice.setState({ heard: true });
      v.heard = true;
      v.lastVoice = now;
    }
    const hold = Math.min(3000, Math.max(1200, settings.silenceHoldMs));
    // Push-to-talk ends when the finger lifts, not on a pause.
    if (useKwameVoice.getState().oneShot && now - v.started < MAX_TURN_MS) return;
    if (v.heard && now - v.lastVoice > hold) finishTurn(true);
    else if (!v.heard && now - v.started > NO_SPEECH_MS) { setNote("I didn't hear anything. Tap the orb to talk."); finishTurn(false); }
    else if (now - v.started > MAX_TURN_MS) finishTurn(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec.metering, rec.durationMillis, phase]);

  return <VoiceScreen visible={expanded} C={kwamePalette(dark)} level={level} />;
}
