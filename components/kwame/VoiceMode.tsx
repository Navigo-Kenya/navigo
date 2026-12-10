// components/kwame/VoiceMode.tsx
//
// Talking to Kwame hands-free. The orb follows Kwame's real state:
// listening (it breathes with your voice), thinking (what he's doing:
// "Checking routes…"), speaking. It listens, hears you stop (silence after
// speech, measured against the room's own noise), sends what you said, and
// Kwame speaks the answer sentence by sentence as it's written (a short
// "one sec" while he looks something up); then it listens again if "Keep
// listening" is on. Talk over him to interrupt, or tap the orb: his echo is
// cancelled (Android's voice_communication source; on iOS, the voice-chat
// session of modules/kwame-audio-session, on the loudspeaker) and the level
// to beat is learned from his own voice as he starts. Mute, Chat (back to
// the chat, the conversation stays) and End.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from "expo-audio";
import { File } from "expo-file-system";
import { Icon } from "@/components/icons/Icon";
import { useKwameSettingsStore } from "@/store/kwameSettingsStore";
import { useKwameStore } from "@/store/kwameStore";
import type { KwameAudioChunk } from "@/services/kwame";
import { resetSession, startVoiceChat } from "@/modules/kwame-audio-session/src";
import { CAN_BARGE_IN, holdMic, speech, stop as stopAudio } from "./audio";
import { ORANGE, type KwamePalette } from "./theme";

// Android's voice-communication source cancels the phone's own speaker (Kwame's echo).
const RECORDING = {
  ...RecordingPresets.HIGH_QUALITY,
  isMeteringEnabled: true, sampleRate: 16000, numberOfChannels: 1, bitRate: 32000,
  android: { ...RecordingPresets.HIGH_QUALITY.android, audioSource: "voice_communication" as const },
};

const ECHO_LEARN_MS = 700;
const BARGE_DB = 12;
const BARGE_SAMPLES = 3;
const CALIBRATE_MS = 450;
const NO_SPEECH_MS = 9000;
const MAX_TURN_MS = 45_000;

type Phase = "idle" | "listening" | "thinking" | "speaking";

export function VoiceMode({ visible, C, onClose, sendVoice }: {
  visible: boolean;
  C: KwamePalette;
  onClose: () => void;
  /** Sends a recording; `onAudio` gets Kwame's answer, spoken, piece by piece. */
  sendVoice: (audio: { base64: string; mime: string; uri: string; seconds: number }, onAudio: (a: KwameAudioChunk) => void) => Promise<void>;
}) {
  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      {visible ? <Inner C={C} onClose={onClose} sendVoice={sendVoice} /> : null}
    </Modal>
  );
}

function Inner({ C, onClose, sendVoice }: { C: KwamePalette; onClose: () => void; sendVoice: Parameters<typeof VoiceMode>[0]["sendVoice"] }) {
  const insets = useSafeAreaInsets();
  const settings = useKwameSettingsStore((st) => st.settings);
  const tool = useKwameStore((st) => st.streaming?.tool ?? null);
  const streaming = useKwameStore((st) => !!st.streaming);
  const lastAnswer = useKwameStore((st) => [...st.messages].reverse().find((m) => m.role === "assistant")?.text ?? "");
  const recorder = useAudioRecorder(RECORDING);
  const rec = useAudioRecorderState(recorder, 80);
  const [phase, setPhase] = useState<Phase>("idle");
  const [muted, setMuted] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const alive = useRef(true);
  const vad = useRef({ started: 0, floor: -50, samples: [] as number[], heard: false, lastVoice: 0 });
  /** While Kwame speaks: the mic listening for the rider talking over him. */
  const barge = useRef({ on: false, started: 0, echo: [] as number[], loud: 0 });
  const level = useSharedValue(0);

  const stopBargeIn = useCallback(async () => {
    if (!barge.current.on) return;
    barge.current.on = false;
    try { await recorder.stop(); } catch {}
    holdMic(false);
    resetSession();
  }, [recorder]);

  const listen = useCallback(async () => {
    if (!alive.current) return;
    await stopBargeIn();
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) { setNote("Allow the microphone in Settings to talk to Kwame."); setPhase("idle"); return; }
      stopAudio();
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      vad.current = { started: Date.now(), floor: -50, samples: [], heard: false, lastVoice: 0 };
      setNote(null);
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
    if (!CAN_BARGE_IN || !useKwameSettingsStore.getState().settings.bargeIn || mutedRef.current || barge.current.on) return;
    holdMic(true);
    try {
      if (Platform.OS === "ios") {
        // expo-audio stops recorders while recording isn't allowed, and prepares them in the default (earpiece) mode.
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await recorder.prepareToRecordAsync();
        startVoiceChat();
      } else {
        await recorder.prepareToRecordAsync();
      }
      recorder.record();
      barge.current = { on: true, started: Date.now(), echo: [], loud: 0 };
    } catch {
      holdMic(false);
      resetSession();
      if (Platform.OS === "ios") await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    }
  }, [recorder]);

  const afterSpeaking = useCallback(async () => {
    if (!alive.current) return;
    await stopBargeIn();
    setPhase("idle");
    if (useKwameSettingsStore.getState().settings.autoListen && !mutedRef.current) setTimeout(listen, 350);
  }, [listen, stopBargeIn]);

  const finishTurn = useCallback(async (send: boolean) => {
    setPhase(send ? "thinking" : "idle");
    const startedAt = vad.current.started;
    try { await recorder.stop(); } catch {}
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    const uri = recorder.uri;
    if (!send || !uri || !alive.current) { if (!send) setPhase("idle"); return; }
    try {
      const base64 = await new File(uri).base64();
      let spoke = false;
      const turn = ++turnRef.current;
      // Kwame's pieces, in order, after the mic is ready to hear the rider over him.
      let ready: Promise<void> = Promise.resolve();
      const current = () => alive.current && turn === turnRef.current;
      speech.begin();
      await sendVoice({ base64, mime: "audio/mp4", uri, seconds: Math.round((Date.now() - startedAt) / 1000) }, (a) => {
        // A turn the rider talked over is over.
        if (!current()) return;
        if (!spoke) {
          spoke = true;
          setPhase("speaking");
          ready = startBargeIn();
        }
        ready = ready.then(() => { if (current()) speech.push(a.base64, a.mime); });
      });
      await ready;
      if (!current()) return;
      if (spoke) {
        speech.end(afterSpeaking);
      } else {
        setPhase("idle");
        const failure = useKwameStore.getState().failure;
        if (failure) setNote(failure.message);
      }
    } catch {
      if (alive.current) setPhase("idle");
    }
  }, [recorder, sendVoice, startBargeIn, afterSpeaking]);

  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const turnRef = useRef(0);

  // Start listening as it opens; stop everything as it closes.
  useEffect(() => {
    alive.current = true;
    listen();
    return () => {
      alive.current = false;
      stopAudio();
      holdMic(false);
      resetSession();
      recorder.stop().catch(() => {});
      setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    b.loud = db > Math.max(echo + BARGE_DB, settings.silenceThresholdDb) ? b.loud + 1 : 0;
    if (b.loud >= BARGE_SAMPLES) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      interrupt();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec.metering, rec.durationMillis, phase]);

  // Hearing you stop: silence after speech, measured against the room.
  useEffect(() => {
    if (phase !== "listening") return;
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
      v.heard = true;
      v.lastVoice = now;
    }
    const hold = Math.min(3000, Math.max(1200, settings.silenceHoldMs));
    if (v.heard && now - v.lastVoice > hold) finishTurn(true);
    else if (!v.heard && now - v.started > NO_SPEECH_MS) { setNote("I didn't hear anything. Tap the orb to talk."); finishTurn(false); }
    else if (now - v.started > MAX_TURN_MS) finishTurn(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec.metering, rec.durationMillis, phase]);

  /** Kwame stops (what he'd written stays in the chat) and listens. */
  const interrupt = () => {
    turnRef.current++;
    speech.cancel();
    if (useKwameStore.getState().streaming) useKwameStore.getState().stop();
    listen();
  };

  const onOrb = () => {
    Haptics.selectionAsync();
    if (phase === "speaking") interrupt();
    else if (phase === "listening") finishTurn(vad.current.heard);
    else if (phase === "idle" && !muted) listen();
  };

  const toggleMute = () => {
    Haptics.selectionAsync();
    setMuted((m) => {
      if (!m && phase === "listening") finishTurn(false);
      if (!m) stopBargeIn();
      if (m && phase === "idle") setTimeout(listen, 100);
      return !m;
    });
  };

  const status =
    muted ? "Muted" :
    phase === "listening" ? (vad.current.heard ? "Listening…" : "Go ahead, I'm listening") :
    phase === "thinking" ? tool ?? "Thinking…" :
    phase === "speaking" ? (streaming && tool ? tool : CAN_BARGE_IN && settings.bargeIn && !muted ? "Talk or tap to interrupt" : "Tap to interrupt") :
    "Tap the orb to talk";

  return (
    <View style={[s.wrap, { backgroundColor: C.dark ? "#0B0B0C" : "#FFFDFB", paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
      <View style={s.top}>
        <View style={s.brandRow}><Icon name="kwame" size={16} color={ORANGE} /><Text style={[s.brand, { color: C.sub }]}>Kwame</Text></View>
      </View>

      <View style={s.center}>
        <Pressable onPress={onOrb} accessibilityRole="button" accessibilityLabel={status}>
          <Orb phase={phase} level={level} muted={muted} />
        </Pressable>
        <Text style={[s.status, { color: C.text }]} accessibilityLiveRegion="polite">{status}</Text>
        {!!note && <Text style={[s.note, { color: C.sub }]}>{note}</Text>}
        {phase === "speaking" && !!lastAnswer && (
          <Text style={[s.answer, { color: C.sub }]} numberOfLines={4}>{lastAnswer.replace(/\*\*/g, "")}</Text>
        )}
      </View>

      <View style={s.controls}>
        <Control icon={muted ? "mic-off" : "mic"} label={muted ? "Unmute" : "Mute"} on={muted} C={C} onPress={toggleMute} />
        <Control icon="chatbubble-ellipses-outline" label="Chat" C={C} onPress={onClose} />
        <Pressable onPress={() => { Haptics.selectionAsync(); onClose(); }} style={[s.end]} accessibilityRole="button" accessibilityLabel="End voice mode">
          <Icon name="close" size={26} color="#FFFFFF" />
        </Pressable>
      </View>
    </View>
  );
}

function Control({ icon, label, on, C, onPress }: { icon: any; label: string; on?: boolean; C: KwamePalette; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={s.control} accessibilityRole="button" accessibilityLabel={label}>
      <View style={[s.controlCircle, { backgroundColor: on ? C.text : C.raised }]}>
        <Icon name={icon} size={22} color={on ? C.bg : C.text} />
      </View>
      <Text style={[s.controlText, { color: C.sub }]}>{label}</Text>
    </Pressable>
  );
}

/** The orb: breathes with your voice while listening, turns while thinking, pulses while speaking. */
function Orb({ phase, level, muted }: { phase: Phase; level: { value: number }; muted: boolean }) {
  const pulse = useSharedValue(0);
  const spin = useSharedValue(0);
  useEffect(() => {
    if (phase === "speaking") pulse.value = withRepeat(withSequence(withTiming(1, { duration: 420 }), withTiming(0.2, { duration: 420 })), -1);
    else pulse.value = withTiming(0, { duration: 200 });
    if (phase === "thinking") spin.value = withRepeat(withTiming(1, { duration: 1400, easing: Easing.linear }), -1, false);
    else spin.value = withTiming(0, { duration: 200 });
  }, [phase, pulse, spin]);

  const core = useAnimatedStyle(() => {
    const listen = phase === "listening" ? level.value * 0.22 : 0;
    return { transform: [{ scale: 1 + listen + pulse.value * 0.08 }] };
  });
  const halo = useAnimatedStyle(() => ({
    opacity: phase === "listening" ? 0.18 + level.value * 0.4 : phase === "speaking" ? 0.18 + pulse.value * 0.3 : 0.12,
    transform: [{ scale: 1.25 + (phase === "listening" ? level.value * 0.35 : pulse.value * 0.15) }],
  }));
  const ring = useAnimatedStyle(() => ({ opacity: phase === "thinking" ? 1 : 0, transform: [{ rotate: `${spin.value * 360}deg` }] }));

  return (
    <View style={s.orbBox}>
      <Animated.View style={[s.halo, halo]} />
      <Animated.View style={[s.ring, ring]} />
      <Animated.View style={[s.orb, { backgroundColor: muted ? "#9CA3AF" : ORANGE }, core]}>
        <Icon name={phase === "listening" ? "mic" : phase === "speaking" ? "volume-high" : phase === "thinking" ? "ellipsis-horizontal" : "mic-outline"} size={40} color="#FFFFFF" />
      </Animated.View>
    </View>
  );
}

const ORB = 150;
const s = StyleSheet.create({
  wrap: { flex: 1, justifyContent: "space-between" },
  top: { alignItems: "center" },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  brand: { fontSize: 14, fontWeight: "800", letterSpacing: 1.2, textTransform: "uppercase" },
  center: { alignItems: "center", gap: 22, paddingHorizontal: 28 },
  orbBox: { width: ORB * 1.8, height: ORB * 1.8, alignItems: "center", justifyContent: "center" },
  halo: { position: "absolute", width: ORB, height: ORB, borderRadius: ORB / 2, backgroundColor: ORANGE },
  ring: { position: "absolute", width: ORB + 26, height: ORB + 26, borderRadius: (ORB + 26) / 2, borderWidth: 3, borderColor: ORANGE, borderTopColor: "transparent", borderLeftColor: "transparent" },
  orb: { width: ORB, height: ORB, borderRadius: ORB / 2, alignItems: "center", justifyContent: "center" },
  status: { fontSize: 18, fontWeight: "700", textAlign: "center" },
  note: { fontSize: 14, textAlign: "center" },
  answer: { fontSize: 15, lineHeight: 21, textAlign: "center" },
  controls: { flexDirection: "row", justifyContent: "space-evenly", alignItems: "flex-start" },
  control: { alignItems: "center", gap: 6 },
  controlCircle: { width: 60, height: 60, borderRadius: 30, alignItems: "center", justifyContent: "center" },
  controlText: { fontSize: 12.5, fontWeight: "600" },
  end: { width: 60, height: 60, borderRadius: 30, backgroundColor: "#DC2626", alignItems: "center", justifyContent: "center" },
});
