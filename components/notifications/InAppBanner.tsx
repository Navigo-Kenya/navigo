// components/notifications/InAppBanner.tsx
//
// A notification that arrives while the app is open: a card drops from the
// top, with a tinted tile for its kind, "Kind · now", the title and two
// lines of text. Swipe it up to dismiss, tap it to
// open what it's about; it leaves on its own after a few seconds (not
// while a finger is on it). Several waiting at once become one card,
// "3 new notifications", which opens the inbox. Mounted once in
// app/_layout.tsx; fed by services/inAppNotifications.
import React, { useEffect, useRef } from "react";
import { Animated, Easing, PanResponder, Pressable, StyleSheet, Text, View, useColorScheme } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { openAppPath } from "@/utils/openAppPath";
import * as Haptics from "expo-haptics";
import { KIND_META, bannerView, useInAppBannerStore, type BannerView } from "@/services/inAppNotifications";
import { useRewardStore } from "@/store/rewardStore";
import { Icon } from "@/components/icons/Icon";

const HIDDEN_Y = -200;
const SHOW_MS = 4500;
const INBOX = "/(account)/notification-inbox";

function viewKey(v: BannerView | null): string | null {
  if (!v) return null;
  return v.mode === "one" ? `one:${v.item.id}` : `many:${v.count}`;
}

export function InAppBanner() {
  const queue = useInAppBannerStore((s) => s.queue);
  // The thanks after a contribution has the top first; the banner waits.
  const rewardShowing = useRewardStore((s) => !!s.reward);
  const view = rewardShowing ? null : bannerView(queue);
  const key = viewKey(view);

  const dark = useColorScheme() === "dark";
  const insets = useSafeAreaInsets();
  const y = useRef(new Animated.Value(HIDDEN_Y)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const leaving = useRef(false);
  const viewRef = useRef(view);
  viewRef.current = view;

  const stopTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const startTimer = () => {
    stopTimer();
    timer.current = setTimeout(() => dismiss(), SHOW_MS);
  };

  /** Slides away; then the next card (or nothing), and `after`. */
  function dismiss(after?: () => void) {
    if (leaving.current) return;
    leaving.current = true;
    stopTimer();
    const shown = viewRef.current;
    Animated.timing(y, { toValue: HIDDEN_Y, duration: 200, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() => {
      const st = useInAppBannerStore.getState();
      if (shown?.mode === "many") st.clear();
      else st.shift();
      after?.();
    });
  }

  useEffect(() => {
    if (!key) return;
    leaving.current = false;
    y.setValue(HIDDEN_Y);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    Animated.timing(y, { toValue: 0, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    startTimer();
    return stopTimer;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 4 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderGrant: () => stopTimer(),
      // Up follows the finger; down only gives a little.
      onPanResponderMove: (_, g) => y.setValue(g.dy < 0 ? g.dy : g.dy * 0.15),
      onPanResponderRelease: (_, g) => {
        if (g.dy < -24 || g.vy < -0.5) { dismiss(); return; }
        Animated.timing(y, { toValue: 0, duration: 160, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
        startTimer();
      },
      onPanResponderTerminate: () => {
        Animated.timing(y, { toValue: 0, duration: 160, useNativeDriver: true }).start();
        startTimer();
      },
    })
  ).current;

  if (!view) return null;

  const C = {
    card: dark ? "#1C1C1E" : "#FFFFFF",
    text: dark ? "#F4F4F5" : "#111827",
    sub: dark ? "#A1A1AA" : "#6B7280",
    line: dark ? "rgba(255,255,255,0.08)" : "rgba(17,24,39,0.06)",
  };

  const open = () => {
    const v = viewRef.current;
    const to = v?.mode === "one" ? v.item.screen ?? INBOX : INBOX;
    dismiss(() => openAppPath(to));
  };

  return (
    <Animated.View
      {...pan.panHandlers}
      style={[s.wrap, { top: insets.top + 6, transform: [{ translateY: y }] }]}
    >
      <Pressable
        onPress={open}
        onPressIn={stopTimer}
        onPressOut={() => { if (!leaving.current) startTimer(); }}
        style={({ pressed }) => [s.card, { backgroundColor: C.card, borderColor: C.line, transform: [{ scale: pressed ? 0.985 : 1 }] }]}
        accessibilityRole="button"
        accessibilityLiveRegion="polite"
        accessibilityLabel={
          view.mode === "one" ? `${view.item.title}. ${view.item.body}` : `${view.count} new notifications`
        }
        accessibilityHint="Opens it. Swipe up to dismiss."
      >
        {view.mode === "one" ? (
          <>
            <View style={[s.tile, { backgroundColor: KIND_META[view.item.kind].color + (dark ? "33" : "1A") }]}>
              <Icon name={KIND_META[view.item.kind].icon} size={19} color={KIND_META[view.item.kind].color} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[s.kind, { color: C.sub }]} numberOfLines={1}>{KIND_META[view.item.kind].label} · now</Text>
              <Text style={[s.title, { color: C.text }]} numberOfLines={1}>{view.item.title}</Text>
              {view.item.body ? <Text style={[s.body, { color: C.sub }]} numberOfLines={2}>{view.item.body}</Text> : null}
            </View>
            {view.item.screen ? <Icon name="chevron-forward" size={15} color={C.sub} /> : null}
          </>
        ) : (
          <>
            <View style={[s.stack, { width: 40 + (view.kinds.length - 1) * 12 }]}>
              {view.kinds.map((k, i) => (
                <View key={k} style={[s.tile, s.stacked, { left: i * 12, backgroundColor: dark ? "#2C2C2E" : "#FFFFFF", borderColor: C.card }]}>
                  <View style={[StyleSheet.absoluteFill, { borderRadius: 12, backgroundColor: KIND_META[k].color + (dark ? "33" : "1A") }]} />
                  <Icon name={KIND_META[k].icon} size={17} color={KIND_META[k].color} />
                </View>
              ))}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[s.title, { color: C.text }]} numberOfLines={1}>{view.count} new notifications</Text>
              <Text style={[s.body, { color: C.sub }]} numberOfLines={1}>
                {view.kinds.map((k) => KIND_META[k].label).join(", ")}
              </Text>
            </View>
            <Icon name="chevron-forward" size={16} color={C.sub} />
          </>
        )}
      </Pressable>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { position: "absolute", left: 10, right: 10, zIndex: 999, elevation: 28 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 13,
    paddingVertical: 12,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
  },
  tile: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  stack: { height: 40 },
  stacked: { position: "absolute", top: 0, borderWidth: 2 },
  kind: { fontSize: 12, fontWeight: "600" },
  title: { fontSize: 15, fontWeight: "700", marginTop: 1, letterSpacing: -0.1 },
  body: { fontSize: 13.5, lineHeight: 18.5, marginTop: 1 },
});
