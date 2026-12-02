// components/notifications/NotificationPrimer.tsx
//
// Our explanation before the phone's own question (which iOS lets an app ask
// once): what Navigo will send, shown at a moment that makes the case, the
// first guided trip, or from settings. "Turn on" asks the phone; "Not now"
// waits (services/notifications: askForNotifications, primerAnswered).
import React from "react";
import { Modal, Pressable, StyleSheet, Text, View, useColorScheme } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { Icon, type IconName } from "@/components/icons/Icon";
import { primerAnswered, usePrimerStore } from "@/services/notifications";

const ORANGE = "#FF6F00";

const WHAT: { icon: IconName; title: string; text: string }[] = [
  { icon: "navigate", title: "When to get off", text: "A nudge as your stop comes up, even with your phone in your pocket." },
  { icon: "warning", title: "Trouble on your roads", text: "Accidents, floods and closures on the roads you use, at the time you use them." },
  { icon: "trophy", title: "Your points", text: "When your reports and contributions are confirmed." },
];

export function NotificationPrimer() {
  const reason = usePrimerStore((s) => s.reason);
  const dark = useColorScheme() === "dark";
  const insets = useSafeAreaInsets();
  const C = {
    sheet: dark ? "#18181B" : "#FFFFFF",
    text: dark ? "#F4F4F5" : "#111827",
    sub: dark ? "#A1A1AA" : "#6B7280",
    tile: dark ? "#27272A" : "#FFF3E8",
    quiet: dark ? "#27272A" : "#F3F4F6",
  };
  const answer = (yes: boolean) => {
    Haptics.selectionAsync().catch(() => {});
    primerAnswered(yes).catch(() => {});
  };

  return (
    <Modal visible={reason !== null} transparent animationType="slide" onRequestClose={() => answer(false)} statusBarTranslucent>
      <Pressable style={s.backdrop} onPress={() => answer(false)} accessibilityLabel="Not now" />
      <View style={[s.sheet, { backgroundColor: C.sheet, paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
        <View style={s.grab} />
        <Text style={[s.title, { color: C.text }]}>
          {reason === "trip" ? "Know when to get off" : "Turn on notifications"}
        </Text>
        <Text style={[s.lead, { color: C.sub }]}>
          Navigo only sends what helps you move. You choose each kind in settings.
        </Text>
        <View style={s.list}>
          {WHAT.map((w) => (
            <View key={w.title} style={s.item}>
              <View style={[s.tile, { backgroundColor: C.tile }]}>
                <Icon name={w.icon} size={18} color={ORANGE} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[s.itemTitle, { color: C.text }]}>{w.title}</Text>
                <Text style={[s.itemText, { color: C.sub }]}>{w.text}</Text>
              </View>
            </View>
          ))}
        </View>
        <Pressable onPress={() => answer(true)} style={({ pressed }) => [s.primary, { opacity: pressed ? 0.88 : 1 }]} accessibilityRole="button">
          <Text style={s.primaryText}>Turn on</Text>
        </Pressable>
        <Pressable onPress={() => answer(false)} style={({ pressed }) => [s.secondary, { backgroundColor: pressed ? C.quiet : "transparent" }]} accessibilityRole="button">
          <Text style={[s.secondaryText, { color: C.sub }]}>Not now</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.38)" },
  sheet: { position: "absolute", left: 0, right: 0, bottom: 0, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 22, paddingTop: 10 },
  grab: { alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: "#D4D4D8", marginBottom: 18 },
  title: { fontSize: 22, fontWeight: "800", letterSpacing: -0.3 },
  lead: { fontSize: 15, lineHeight: 21, marginTop: 6 },
  list: { marginTop: 20, gap: 16 },
  item: { flexDirection: "row", gap: 14, alignItems: "flex-start" },
  tile: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  itemTitle: { fontSize: 15, fontWeight: "700" },
  itemText: { fontSize: 14, lineHeight: 19, marginTop: 1 },
  primary: { marginTop: 26, height: 52, borderRadius: 26, backgroundColor: ORANGE, alignItems: "center", justifyContent: "center" },
  primaryText: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
  secondary: { marginTop: 6, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  secondaryText: { fontSize: 15, fontWeight: "600" },
});
