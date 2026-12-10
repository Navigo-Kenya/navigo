// components/kwame/VoiceMode.tsx
//
// Voice mode, full screen: one view of the voice session
// (components/kwame/voice/KwameVoiceHost does the work). The orb follows
// Kwame's real state: listening (it breathes with your voice), thinking (what
// he's doing: "Checking routes…"), speaking. Tap the orb to talk, to send, or
// to interrupt him. Mute; Chat (the conversation, while you keep talking);
// the chevron puts it away and the dock carries on; End.
import React, { useEffect } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming, type SharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePathname, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { Icon } from "@/components/icons/Icon";
import { useKwameSettingsStore } from "@/store/kwameSettingsStore";
import { useKwameStore } from "@/store/kwameStore";
import { useKwameVoice, voiceStatus, type VoicePhase } from "@/store/kwameVoiceStore";
import { CAN_BARGE_IN } from "./audio";
import { ORANGE, type KwamePalette } from "./theme";

export function VoiceScreen({ visible, C, level }: { visible: boolean; C: KwamePalette; level: SharedValue<number> }) {
  const minimise = () => useKwameVoice.getState().minimise();
  return (
    <Modal visible={visible} animationType="fade" onRequestClose={minimise} statusBarTranslucent>
      {visible ? <Inner C={C} level={level} /> : null}
    </Modal>
  );
}

function Inner({ C, level }: { C: KwamePalette; level: SharedValue<number> }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const bargeIn = useKwameSettingsStore((st) => st.settings.bargeIn);
  const tool = useKwameStore((st) => st.streaming?.tool ?? null);
  const lastAnswer = useKwameStore((st) => [...st.messages].reverse().find((m) => m.role === "assistant")?.text ?? "");
  const phase = useKwameVoice((st) => st.phase);
  const muted = useKwameVoice((st) => st.muted);
  const heard = useKwameVoice((st) => st.heard);
  const note = useKwameVoice((st) => st.note);
  const status = voiceStatus({ phase, muted, heard }, tool, CAN_BARGE_IN && bargeIn && !muted);
  const voice = useKwameVoice.getState();

  const toChat = () => {
    Haptics.selectionAsync();
    voice.minimise();
    if (pathname !== "/kwame") router.push("/kwame");
  };

  return (
    <View style={[s.wrap, { backgroundColor: C.dark ? "#0B0B0C" : "#FFFDFB", paddingTop: insets.top + 6, paddingBottom: insets.bottom + 16 }]}>
      <View style={s.top}>
        <Pressable onPress={() => { Haptics.selectionAsync(); voice.minimise(); }} hitSlop={10} style={s.topBtn} accessibilityRole="button" accessibilityLabel="Keep talking, and go back to the app">
          <Icon name="chevron-down" size={24} color={C.sub} />
        </Pressable>
        <View style={s.brandRow}><Icon name="kwame" size={16} color={ORANGE} /><Text style={[s.brand, { color: C.sub }]}>Kwame</Text></View>
        <View style={s.topBtn} />
      </View>

      <View style={s.center}>
        <Pressable onPress={() => voice.tap()} accessibilityRole="button" accessibilityLabel={status}>
          <Orb phase={phase} level={level} muted={muted} />
        </Pressable>
        <Text style={[s.status, { color: C.text }]} accessibilityLiveRegion="polite">{status}</Text>
        {!!note && <Text style={[s.note, { color: C.sub }]}>{note}</Text>}
        {phase === "speaking" && !!lastAnswer && (
          <Text style={[s.answer, { color: C.sub }]} numberOfLines={4}>{lastAnswer.replace(/\*\*/g, "")}</Text>
        )}
      </View>

      <View style={s.controls}>
        <Control icon={muted ? "mic-off" : "mic"} label={muted ? "Unmute" : "Mute"} on={muted} C={C} onPress={() => voice.toggleMute()} />
        <Control icon="chatbubble-ellipses-outline" label="Chat" C={C} onPress={toChat} />
        <View style={s.control}>
          <Pressable onPress={() => { Haptics.selectionAsync(); voice.end(); }} style={s.end} accessibilityRole="button" accessibilityLabel="End voice mode">
            <Icon name="close" size={26} color="#FFFFFF" />
          </Pressable>
          <Text style={[s.controlText, { color: C.sub }]}>End</Text>
        </View>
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
function Orb({ phase, level, muted }: { phase: VoicePhase; level: SharedValue<number>; muted: boolean }) {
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
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12 },
  topBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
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
