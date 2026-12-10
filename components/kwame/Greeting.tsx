// components/kwame/Greeting.tsx
//
// An empty chat: "Habari, {first name}" and four starters that fit the
// moment. During a trip: how many stops left, where to get off. Mornings:
// to work. Evenings: home. A saved place: go there. Then the everyday ones.
import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { Icon, type IconName } from "@/components/icons/Icon";
import { useAuthStore } from "@/store/authStore";
import { useNavStateStore } from "@/store/navStateStore";
import { useSavedStore } from "@/store/savedStore";
import { ORANGE, type KwamePalette } from "./theme";

interface Starter { icon: IconName; text: string; hint: string }

export function useStarters(): Starter[] {
  const trip = useNavStateStore((st) => st.snapshot.tripStatus);
  const destination = useNavStateStore((st) => st.snapshot.destination);
  const places = useSavedStore((st) => st.places);
  return useMemo(() => {
    const out: Starter[] = [];
    const h = new Date().getHours();
    const home = places.find((p) => p.pin === "home");
    const work = places.find((p) => p.pin === "work");
    const other = places.find((p) => !p.pin && p.type === "location");
    if (trip === "IN_TRANSIT" || trip === "WAITING_FOR_BUS") {
      out.push({ icon: "bus", text: "How many stops left?", hint: destination ? `On the way to ${destination}` : "Your trip" });
      out.push({ icon: "flag", text: "Where do I get off?", hint: "The stop and when" });
    }
    if (h >= 5 && h < 11 && work) out.push({ icon: "briefcase", text: "Take me to work", hint: "The best way right now" });
    if (h >= 15 && home) out.push({ icon: "home", text: "Take me home", hint: "The best way right now" });
    if (other) out.push({ icon: "bookmark", text: `Go to ${other.name}`, hint: "One of your saved places" });
    out.push(
      { icon: "cafe", text: "A good café near me", hint: "Open now, with ratings" },
      { icon: "navigate", text: "How do I get to the CBD?", hint: "Matatus, trains and walking" },
      { icon: "partly-sunny", text: "Will it rain this evening?", hint: "Before you leave" },
      { icon: "bus", text: "Which matatus stop near me?", hint: "Stops and lines" },
    );
    const seen = new Set<string>();
    return out.filter((s) => (seen.has(s.text) ? false : (seen.add(s.text), true))).slice(0, 4);
  }, [trip, destination, places]);
}

export function Greeting({ C, onAsk }: { C: KwamePalette; onAsk: (text: string) => void }) {
  const name = useAuthStore((st) => st.user?.name);
  const first = name?.trim().split(/\s+/)[0];
  const starters = useStarters();
  const h = new Date().getHours();
  const line = h < 12 ? "Where are we going this morning?" : h < 17 ? "Where to this afternoon?" : "Where to this evening?";
  return (
    <View style={s.wrap}>
      <Animated.View entering={FadeInDown.duration(260)} style={s.head}>
        <View style={[s.mark, { backgroundColor: C.tint }]}>
          <Icon name="sparkles" size={22} color={ORANGE} />
        </View>
        <Text style={[s.hello, { color: C.text }]} accessibilityRole="header">Habari{first ? `, ${first}` : ""}</Text>
        <Text style={[s.line, { color: C.sub }]}>{line}</Text>
      </Animated.View>
      <View style={s.grid}>
        {starters.map((st, i) => (
          <Animated.View key={st.text} entering={FadeInDown.delay(80 + i * 50).duration(240)} style={s.cell}>
            <Pressable
              onPress={() => { Haptics.selectionAsync(); onAsk(st.text); }}
              style={({ pressed }) => [s.starter, { backgroundColor: pressed ? C.raised : C.card, borderColor: C.line }]}
              accessibilityRole="button"
              accessibilityHint={st.hint}
            >
              <Icon name={st.icon} size={18} color={ORANGE} />
              <Text style={[s.text, { color: C.text }]} numberOfLines={2}>{st.text}</Text>
              <Text style={[s.hint, { color: C.sub }]} numberOfLines={1}>{st.hint}</Text>
            </Pressable>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, justifyContent: "flex-end", paddingHorizontal: 16, paddingBottom: 12, gap: 22 },
  head: { alignItems: "flex-start", gap: 6 },
  mark: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  hello: { fontSize: 28, fontWeight: "800", letterSpacing: -0.5 },
  line: { fontSize: 16 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  cell: { width: "48%", flexGrow: 1 },
  starter: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 12, gap: 6, minHeight: 104 },
  text: { fontSize: 14.5, fontWeight: "700" },
  hint: { fontSize: 12 },
});
