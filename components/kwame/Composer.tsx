// components/kwame/Composer.tsx
//
// Where you ask Kwame: "+" (a photo from the camera or the gallery, your
// location, a saved place; photos wait above the field), the text
// field (grows to five lines), and on the right the one control that fits:
// Send when there's text, Stop while Kwame answers, otherwise the mic and
// voice mode. Hold the mic to record a voice message, the way WhatsApp does
// it: a live waveform and a timer, slide left to cancel, slide up to lock
// and keep recording hands-free. Two minutes at most.
import React, { useEffect, useRef, useState } from "react";
import { Alert, PanResponder, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming, FadeIn, FadeOut } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from "expo-audio";
import { File } from "expo-file-system";
import { Image } from "expo-image";
import { Icon } from "@/components/icons/Icon";
import { stop as stopAudio } from "./audio";
import { ORANGE, RED, type KwamePalette } from "./theme";

const RECORDING = { ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true, sampleRate: 16000, numberOfChannels: 1, bitRate: 32000 };
const MAX_MS = 120_000;
const MIN_MS = 700;
const CANCEL_DX = -90;
const LOCK_DY = -70;

export interface VoiceNote { base64: string; mime: string; uri: string; seconds: number }

export function Composer({ C, value, onChangeText, photos, onRemovePhoto, streaming, editing, onCancelEdit, onSend, onStop, onVoiceNote, onPlus, onVoiceMode, bottomInset }: {
  C: KwamePalette;
  value: string;
  /** Photos waiting to go with the message. */
  photos: { uri: string }[];
  onRemovePhoto: (index: number) => void;
  onChangeText: (t: string) => void;
  streaming: boolean;
  /** Editing one of your messages: the banner above the field. */
  editing: boolean;
  onCancelEdit: () => void;
  onSend: () => void;
  onStop: () => void;
  onVoiceNote: (note: VoiceNote) => void;
  onPlus: () => void;
  onVoiceMode: () => void;
  bottomInset: number;
}) {
  const recorder = useAudioRecorder(RECORDING);
  const rec = useAudioRecorderState(recorder, 80);
  const [mode, setMode] = useState<"idle" | "holding" | "locked">("idle");
  const [armedCancel, setArmedCancel] = useState(false);
  const [levels, setLevels] = useState<number[]>([]);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const startedAt = useRef(0);
  const starting = useRef<Promise<boolean> | null>(null);
  const slideX = useSharedValue(0);
  const slideY = useSharedValue(0);

  // The live waveform, from metering.
  useEffect(() => {
    if (mode === "idle") return;
    const db = rec.metering ?? -60;
    const v = Math.max(0.08, Math.min(1, (db + 55) / 50));
    setLevels((l) => [...l.slice(-39), v]);
  }, [rec.metering, rec.durationMillis, mode]);

  const finish = async (send: boolean) => {
    const was = modeRef.current;
    if (was === "idle") return;
    setMode("idle");
    setArmedCancel(false);
    slideX.value = withTiming(0, { duration: 160 });
    slideY.value = withTiming(0, { duration: 160 });
    const ok = await (starting.current ?? Promise.resolve(false));
    starting.current = null;
    if (!ok) return;
    const ms = Date.now() - startedAt.current;
    try {
      await recorder.stop();
    } catch {}
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    const uri = recorder.uri;
    setLevels([]);
    if (!send || !uri) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }
    if (ms < MIN_MS) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }
    try {
      const base64 = await new File(uri).base64();
      if (!base64) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      onVoiceNote({ base64, mime: "audio/mp4", uri, seconds: Math.round(Math.min(ms, MAX_MS) / 1000) });
    } catch {}
  };

  const begin = async (): Promise<boolean> => {
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        Alert.alert("Microphone", "Allow the microphone in Settings to send Kwame voice messages.");
        return false;
      }
      stopAudio();
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      startedAt.current = Date.now();
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      return true;
    } catch {
      return false;
    }
  };

  // Two minutes at most: it sends itself.
  useEffect(() => {
    if (mode !== "idle" && rec.durationMillis >= MAX_MS) finish(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec.durationMillis, mode]);

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        setLevels([]);
        setMode("holding");
        starting.current = begin().then((ok) => {
          if (!ok) setMode("idle");
          return ok;
        });
      },
      onPanResponderMove: (_, g) => {
        if (modeRef.current !== "holding") return;
        slideX.value = Math.min(0, g.dx);
        slideY.value = Math.min(0, g.dy);
        setArmedCancel(g.dx < CANCEL_DX * 0.6);
        if (g.dx < CANCEL_DX) finishRef.current(false);
        else if (g.dy < LOCK_DY) {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          slideX.value = withTiming(0);
          slideY.value = withTiming(0);
          setMode("locked");
        }
      },
      onPanResponderRelease: () => {
        if (modeRef.current === "holding") finishRef.current(true);
      },
      onPanResponderTerminate: () => {
        if (modeRef.current === "holding") finishRef.current(false);
      },
    }),
  ).current;
  const finishRef = useRef(finish);
  finishRef.current = finish;

  const micStyle = useAnimatedStyle(() => ({ transform: [{ translateX: slideX.value }, { translateY: slideY.value }, { scale: modeRefScale(slideX.value) }] }));
  const hasText = value.trim().length > 0 || photos.length > 0;
  const recording = mode !== "idle";
  const seconds = Math.floor((rec.durationMillis ?? 0) / 1000);

  return (
    <View style={[s.wrap, { paddingBottom: Math.max(bottomInset, 10), backgroundColor: C.bg }]}>
      {editing && !recording && (
        <View style={[s.editBar, { backgroundColor: C.tint }]}>
          <Icon name="create-outline" size={14} color={ORANGE} />
          <Text style={[s.editText, { color: C.text }]}>Editing your message</Text>
          <Pressable onPress={onCancelEdit} hitSlop={10} accessibilityRole="button" accessibilityLabel="Cancel editing">
            <Icon name="close" size={16} color={C.sub} />
          </Pressable>
        </View>
      )}

      {photos.length > 0 && !recording && (
        <View style={s.photos}>
          {photos.map((p, i) => (
            <Animated.View key={`${p.uri}-${i}`} entering={FadeIn.duration(150)} style={[s.thumb, { borderColor: C.line }]}>
              <Image source={{ uri: p.uri }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
              <Pressable onPress={() => { Haptics.selectionAsync(); onRemovePhoto(i); }} hitSlop={8} style={s.thumbX} accessibilityRole="button" accessibilityLabel={`Remove photo ${i + 1}`}>
                <Icon name="close" size={12} color="#FFFFFF" />
              </Pressable>
            </Animated.View>
          ))}
        </View>
      )}

      {mode === "holding" && (
        <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(120)} style={[s.lockHint, { backgroundColor: C.card, borderColor: C.line }]}>
          <Icon name="lock-closed-outline" size={15} color={C.sub} />
          <Icon name="chevron-up" size={13} color={C.faint} />
        </Animated.View>
      )}

      <View style={[s.pill, { backgroundColor: C.field, borderColor: C.line }]}>
        {recording ? (
          <View style={s.recRow}>
            {mode === "locked" ? (
              <Pressable onPress={() => finish(false)} hitSlop={8} style={s.side} accessibilityRole="button" accessibilityLabel="Delete recording">
                <Icon name="trash-outline" size={20} color={RED} />
              </Pressable>
            ) : (
              <Blink />
            )}
            <Text style={[s.timer, { color: C.text }]}>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</Text>
            <View style={s.levels}>
              {levels.map((v, i) => <View key={i} style={[s.level, { height: 3 + v * 22, backgroundColor: armedCancel ? RED : ORANGE }]} />)}
            </View>
            {mode === "holding" && (
              <Text style={[s.slide, { color: armedCancel ? RED : C.sub }]} numberOfLines={1}>‹ Slide to cancel</Text>
            )}
          </View>
        ) : (
          <>
            <Pressable onPress={() => { Haptics.selectionAsync(); onPlus(); }} style={[s.side, { backgroundColor: C.card }]} accessibilityRole="button" accessibilityLabel="Add a photo, your location or a saved place">
              <Icon name="add" size={22} color={C.text} />
            </Pressable>
            <TextInput
              value={value}
              onChangeText={onChangeText}
              placeholder={photos.length ? "Ask about the photo" : "Ask Kwame"}
              placeholderTextColor={C.faint}
              multiline
              style={[s.input, { color: C.text }]}
              maxLength={2000}
              accessibilityLabel="Message Kwame"
            />
          </>
        )}

        {streaming && !recording ? (
          <Pressable onPress={() => { Haptics.selectionAsync(); onStop(); }} style={[s.round, { backgroundColor: C.text }]} accessibilityRole="button" accessibilityLabel="Stop the answer">
            <View style={[s.stopSquare, { backgroundColor: C.bg }]} />
          </Pressable>
        ) : hasText && !recording ? (
          <Pressable onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onSend(); }} style={[s.round, { backgroundColor: ORANGE }]} accessibilityRole="button" accessibilityLabel={editing ? "Send the edit" : "Send"}>
            <Icon name="arrow-up" size={20} color="#FFFFFF" />
          </Pressable>
        ) : mode === "locked" ? (
          <Pressable onPress={() => finish(true)} style={[s.round, { backgroundColor: ORANGE }]} accessibilityRole="button" accessibilityLabel="Send voice message">
            <Icon name="send" size={17} color="#FFFFFF" />
          </Pressable>
        ) : (
          <View style={s.right}>
            {!recording && (
              <Pressable onPress={() => { Haptics.selectionAsync(); onVoiceMode(); }} style={[s.round, { backgroundColor: C.card }]} accessibilityRole="button" accessibilityLabel="Voice mode: talk to Kwame hands-free">
                <Icon name="voice-mode" size={19} color={C.text} />
              </Pressable>
            )}
            <Animated.View {...pan.panHandlers} style={[s.round, { backgroundColor: recording ? ORANGE : C.card }, micStyle]} accessible accessibilityRole="button" accessibilityLabel="Hold to record a voice message">
              <Icon name="mic" size={20} color={recording ? "#FFFFFF" : C.text} />
            </Animated.View>
          </View>
        )}
      </View>
    </View>
  );
}

function modeRefScale(x: number) {
  "worklet";
  return x < 0 ? 1.15 : 1;
}

function Blink() {
  const v = useSharedValue(1);
  useEffect(() => {
    v.value = withRepeat(withTiming(0.25, { duration: 520 }), -1, true);
  }, [v]);
  const style = useAnimatedStyle(() => ({ opacity: v.value }));
  return <Animated.View style={[s.blink, style]} />;
}

const s = StyleSheet.create({
  wrap: { paddingHorizontal: 10, paddingTop: 6 },
  editBar: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7, marginBottom: 6 },
  editText: { flex: 1, fontSize: 13, fontWeight: "700" },
  lockHint: { position: "absolute", right: 18, top: -64, width: 38, paddingVertical: 8, borderRadius: 19, borderWidth: StyleSheet.hairlineWidth, alignItems: "center", gap: 2 },
  pill: { flexDirection: "row", alignItems: "flex-end", gap: 6, borderRadius: 26, borderWidth: StyleSheet.hairlineWidth, padding: 6, minHeight: 52 },
  side: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  input: { flex: 1, fontSize: 16, lineHeight: 21, maxHeight: 21 * 5 + 16, paddingTop: 9, paddingBottom: 9, paddingHorizontal: 4 },
  right: { flexDirection: "row", gap: 6 },
  round: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  stopSquare: { width: 13, height: 13, borderRadius: 3 },
  recRow: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, height: 38, paddingLeft: 8, overflow: "hidden" },
  blink: { width: 10, height: 10, borderRadius: 5, backgroundColor: RED },
  timer: { fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"], minWidth: 38 },
  levels: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 2, height: 28, overflow: "hidden" },
  level: { width: 3, borderRadius: 2 },
  slide: { fontSize: 13, fontWeight: "600" },
  photos: { flexDirection: "row", gap: 8, paddingHorizontal: 4, paddingBottom: 8 },
  thumb: { width: 60, height: 60, borderRadius: 14, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth },
  thumbX: { position: "absolute", top: 4, right: 4, width: 20, height: 20, borderRadius: 10, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" },
});
