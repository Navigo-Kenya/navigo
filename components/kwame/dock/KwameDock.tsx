// components/kwame/dock/KwameDock.tsx
//
// Kwame, one tap away on every screen: a small button that floats over the
// app (mounted once in app/_layout).
//   Tap         the mini sheet (KwameMiniSheet): ask without leaving the screen.
//   Hold        push-to-talk: speak, let go, hear the answer.
//   Drag        it snaps to the nearest edge and stays where it was left.
// While voice mode runs put away, it's a pill (what Kwame is doing, End):
// tap it to go back to voice mode.
//
// Cheap by design: at idle it's one view and one glyph, with no animation
// and no timers. Motion runs on the UI thread (Reanimated, Gesture Handler),
// and only while Kwame works. It reads the trip through a narrow selector, so
// location updates don't re-render it. Hidden on sign-in, the Kwame screens,
// writing a review, the camera, search, and while the keyboard is open; it
// can be switched off in Kwame's settings.
import React, { useCallback, useEffect, useState } from "react";
import { Keyboard, Pressable, StyleSheet, Text, useColorScheme, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation, Easing, FadeIn, FadeOut, runOnJS, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSegments } from "expo-router";
import * as Haptics from "expo-haptics";
import { Storage } from "@/app/lib/storage";
import { Icon } from "@/components/icons/Icon";
import { kwameExtras } from "@/services/kwameContext";
import { useKwameNudgeStore } from "@/store/kwameNudgeStore";
import { useKwameSettingsStore } from "@/store/kwameSettingsStore";
import { useKwameStore } from "@/store/kwameStore";
import { useKwameVoice, voiceShortStatus } from "@/store/kwameVoiceStore";
import { ORANGE } from "../theme";
import { KwameMiniSheet } from "./KwameMiniSheet";

const SIZE = 54;
const MARGIN = 10;
const PILL_W = 176;
const BUBBLE_W = 260;
const POS_KEY = "kwame:dock:v1";
/** Top-level routes where Kwame's button would be in the way. */
const HIDDEN = new Set(["(auth)", "kwame", "kwame-settings", "place-review", "journey-complete", "search", "modal", "open-location", "l", "p", "s"]);
const HIDDEN_INNER = new Set(["add-photo", "dev-replay", "pick-place"]);

function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const a = Keyboard.addListener("keyboardDidShow", () => setOpen(true));
    const b = Keyboard.addListener("keyboardDidHide", () => setOpen(false));
    return () => { a.remove(); b.remove(); };
  }, []);
  return open;
}

export function KwameDock() {
  const enabled = useKwameSettingsStore((st) => st.settings.dock);
  const voiceOn = useKwameVoice((st) => st.active);
  const voiceFull = useKwameVoice((st) => st.expanded);
  const segments = useSegments() as string[];
  const keyboard = useKeyboardOpen();
  const [sheet, setSheet] = useState(false);

  useEffect(() => { useKwameSettingsStore.getState().load(); }, []);

  const route = segments[0];
  const hiddenHere = !route || HIDDEN.has(route) || segments.some((sgm) => HIDDEN_INNER.has(sgm));
  // Voice mode put away shows everywhere (the Kwame screen too): it's how to get back to it, or end it.
  const show = voiceOn ? !voiceFull : enabled && !hiddenHere && !keyboard;

  if (!show && !sheet) return null;
  return (
    <>
      {show && (
        <GestureHandlerRootView style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <Dock pill={voiceOn} onTap={() => setSheet(true)} />
        </GestureHandlerRootView>
      )}
      <KwameMiniSheet visible={sheet} onClose={() => setSheet(false)} />
    </>
  );
}

function Dock({ pill, onTap }: { pill: boolean; onTap: () => void }) {
  const dark = useColorScheme() === "dark";
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const minY = insets.top + 64;
  const maxY = H - insets.bottom - SIZE - 96;
  const x = useSharedValue(W - SIZE - MARGIN);
  const y = useSharedValue(H * 0.58);
  const sx = useSharedValue(0);
  const sy = useSharedValue(0);
  const [right, setRight] = useState(true);

  // Where the rider left it.
  useEffect(() => {
    Storage.getItem(POS_KEY).then((raw) => {
      if (!raw) return;
      try {
        const p = JSON.parse(raw) as { right: boolean; y: number };
        setRight(p.right);
        x.value = p.right ? W - SIZE - MARGIN : MARGIN;
        y.value = Math.min(maxY, Math.max(minY, p.y * H));
      } catch {}
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = useCallback((r: boolean, py: number) => {
    setRight(r);
    Storage.setItem(POS_KEY, JSON.stringify({ right: r, y: py / H })).catch(() => {});
  }, [H]);

  const talk = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    useKwameVoice.getState().start({ expanded: false, oneShot: true });
  }, []);
  const letGo = useCallback(() => useKwameVoice.getState().release(), []);
  const tap = useCallback(() => {
    Haptics.selectionAsync();
    if (useKwameVoice.getState().active) useKwameVoice.getState().expand();
    else onTap();
  }, [onTap]);

  const pan = Gesture.Pan()
    .minDistance(6)
    .onStart(() => { sx.value = x.value; sy.value = y.value; })
    .onUpdate((e) => {
      x.value = Math.min(W - SIZE - MARGIN, Math.max(MARGIN, sx.value + e.translationX));
      y.value = Math.min(maxY, Math.max(minY, sy.value + e.translationY));
    })
    .onEnd((e) => {
      const toRight = x.value + SIZE / 2 + e.velocityX * 0.08 > W / 2;
      x.value = withTiming(toRight ? W - SIZE - MARGIN : MARGIN, { duration: 220, easing: Easing.out(Easing.cubic) });
      runOnJS(save)(toRight, y.value);
    });
  const hold = Gesture.LongPress()
    .minDuration(320)
    .maxDistance(14)
    .enabled(!pill)
    .onStart(() => { runOnJS(talk)(); })
    .onEnd((_e, ok) => { if (ok) runOnJS(letGo)(); });
  const press = Gesture.Tap().maxDuration(300).onEnd((_e, ok) => { if (ok) runOnJS(tap)(); });
  const gesture = Gesture.Race(pan, hold, press);

  // The pill grows inward from the edge; the view is as wide as it, so all of it can be touched.
  const shift = pill && right ? PILL_W - SIZE : 0;
  const place = useAnimatedStyle(() => ({ transform: [{ translateX: x.value - shift }, { translateY: y.value }] }), [shift]);

  // Kwame's word during a trip sits beside the button, on the open side.
  const bubbleW = Math.min(BUBBLE_W, W - SIZE - MARGIN * 3);
  const bubblePlace = useAnimatedStyle(() => ({
    transform: [
      { translateX: right ? x.value - bubbleW - 8 : x.value + SIZE + 8 },
      { translateY: y.value - 6 },
    ],
  }), [right, bubbleW]);

  return (
    <>
    {!pill && <NudgeBubble width={bubbleW} dark={dark} style={bubblePlace} onAsk={onTap} />}
    <Animated.View style={[s.anchor, pill && { width: PILL_W }, place]} pointerEvents="box-none">
      {pill ? (
        <Pill right={right} dark={dark} gesture={gesture} />
      ) : (
        <GestureDetector gesture={gesture}>
          <Animated.View accessible accessibilityRole="button" accessibilityLabel="Kwame" accessibilityHint="Tap to ask Kwame, hold to talk to him">
            <Avatar />
          </Animated.View>
        </GestureDetector>
      )}
    </Animated.View>
    </>
  );
}

/** What Kwame noticed on the trip, and the question to ask him about it. */
function NudgeBubble({ width, dark, style, onAsk }: {
  width: number;
  dark: boolean;
  style: ReturnType<typeof useAnimatedStyle>;
  onAsk: () => void;
}) {
  const nudge = useKwameNudgeStore((st) => st.nudge);
  if (!nudge) return null;
  const ask = () => {
    Haptics.selectionAsync();
    useKwameNudgeStore.getState().dismiss();
    if (!useKwameStore.getState().streaming) useKwameStore.getState().send({ text: nudge.ask }, kwameExtras());
    onAsk();
  };
  const fg = dark ? "#F4F4F5" : "#111827";
  return (
    <Animated.View style={[s.bubbleAnchor, { width }, style]} pointerEvents="box-none">
      <Animated.View
        key={nudge.key}
        entering={FadeIn.duration(180)}
        exiting={FadeOut.duration(150)}
        style={[s.bubble, { backgroundColor: dark ? "#1F1F22" : "#FFFFFF" }]}
        accessibilityLiveRegion="polite"
      >
        <View style={s.bubbleHead}>
          <Text style={[s.bubbleText, { color: fg }]}>{nudge.text}</Text>
          <Pressable
            onPress={() => useKwameNudgeStore.getState().dismiss()}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Dismiss"
          >
            <Icon name="close" size={15} color={dark ? "#A1A1AA" : "#6B7280"} />
          </Pressable>
        </View>
        <Pressable onPress={ask} style={s.bubbleAsk} accessibilityRole="button" accessibilityLabel={`Ask Kwame: ${nudge.ask}`}>
          <Icon name="kwame" size={14} color="#FFFFFF" />
          <Text style={s.bubbleAskText} numberOfLines={1}>{nudge.ask}</Text>
        </Pressable>
      </Animated.View>
    </Animated.View>
  );
}

/** Kwame's mark, with motion only while he works (listening, thinking, speaking). */
function Avatar({ size = SIZE }: { size?: number }) {
  const phase = useKwameVoice((st) => (st.active ? (st.muted ? "muted" : st.phase) : "idle"));
  const writing = useKwameStore((st) => !!st.streaming);
  const noticed = useKwameNudgeStore((st) => !!st.nudge);
  const busy = phase === "thinking" || (phase === "idle" && writing);
  const pulse = useSharedValue(0);
  const spin = useSharedValue(0);

  useEffect(() => {
    if (phase === "listening" || phase === "speaking") {
      pulse.value = withRepeat(withSequence(withTiming(1, { duration: phase === "speaking" ? 420 : 700 }), withTiming(0, { duration: phase === "speaking" ? 420 : 700 })), -1);
    } else {
      cancelAnimation(pulse);
      pulse.value = 0;
    }
    if (busy) spin.value = withRepeat(withTiming(1, { duration: 1200, easing: Easing.linear }), -1, false);
    else { cancelAnimation(spin); spin.value = 0; }
  }, [phase, busy, pulse, spin]);

  const halo = useAnimatedStyle(() => ({ opacity: pulse.value * 0.35, transform: [{ scale: 1 + pulse.value * 0.28 }] }));
  const ring = useAnimatedStyle(() => ({ opacity: spin.value > 0 ? 1 : 0, transform: [{ rotate: `${spin.value * 360}deg` }] }));

  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Animated.View style={[s.halo, { width: size, height: size, borderRadius: size / 2 }, halo]} />
      <Animated.View style={[s.ring, { width: size + 8, height: size + 8, borderRadius: (size + 8) / 2 }, ring]} />
      <View style={[s.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: phase === "muted" ? "#9CA3AF" : ORANGE }]}>
        <Icon name={phase === "listening" ? "mic" : phase === "speaking" ? "volume-high" : "kwame"} size={size * 0.46} color="#FFFFFF" />
      </View>
      {noticed && <View style={s.dot} />}
    </View>
  );
}

/** Voice mode, put away: what Kwame is doing, and End. Tap it to go back to voice mode. */
function Pill({ right, dark, gesture }: { right: boolean; dark: boolean; gesture: ReturnType<typeof Gesture.Race> }) {
  const status = useKwameVoice((st) => voiceShortStatus(st));
  return (
    <View style={[s.pill, { width: PILL_W, backgroundColor: dark ? "#1F1F22" : "#FFFFFF", flexDirection: right ? "row-reverse" : "row" }]}>
      <GestureDetector gesture={gesture}>
        <Animated.View style={s.pillMain} accessible accessibilityRole="button" accessibilityLabel={`Kwame: ${status}. Open voice mode`}>
          <Avatar size={44} />
          <Text style={[s.pillText, { color: dark ? "#F4F4F5" : "#111827" }]} numberOfLines={1}>{status}</Text>
        </Animated.View>
      </GestureDetector>
      <Pressable
        onPress={() => { Haptics.selectionAsync(); useKwameVoice.getState().end(); }}
        hitSlop={6}
        style={s.pillEnd}
        accessibilityRole="button"
        accessibilityLabel="End voice mode"
      >
        <Icon name="close" size={16} color="#FFFFFF" />
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  anchor: { position: "absolute", left: 0, top: 0, width: SIZE, height: SIZE },
  halo: { position: "absolute", backgroundColor: ORANGE },
  ring: { position: "absolute", borderWidth: 2.5, borderColor: ORANGE, borderTopColor: "transparent", borderLeftColor: "transparent" },
  avatar: {
    alignItems: "center", justifyContent: "center",
    shadowColor: "#000", shadowOpacity: 0.22, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 6,
  },
  pill: {
    position: "absolute", left: 0, top: (SIZE - 56) / 2, height: 56, borderRadius: 28, alignItems: "center", paddingHorizontal: 6, gap: 6,
    shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 8,
  },
  pillMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
  pillText: { flex: 1, fontSize: 14.5, fontWeight: "700" },
  dot: { position: "absolute", top: 1, right: 1, width: 13, height: 13, borderRadius: 7, backgroundColor: "#DC2626", borderWidth: 2, borderColor: "#FFFFFF" },
  bubbleAnchor: { position: "absolute", left: 0, top: 0 },
  bubble: {
    borderRadius: 16, padding: 12, gap: 10,
    shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 8,
  },
  bubbleHead: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  bubbleText: { flex: 1, fontSize: 14, lineHeight: 19, fontWeight: "500" },
  bubbleAsk: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", backgroundColor: ORANGE, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, maxWidth: "100%" },
  bubbleAskText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700", flexShrink: 1 },
  pillEnd: { width: 32, height: 32, borderRadius: 16, backgroundColor: "#DC2626", alignItems: "center", justifyContent: "center" },
});
