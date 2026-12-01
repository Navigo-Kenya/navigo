// components/indoor/IndoorEnterPill.tsx
//
// Close to a venue with an indoor map, the map offers to go in. Going
// inside is always a choice: zooming in alone keeps the building as it is
// seen from outside.
import type { IndoorVenue } from "@/services/venues";
import { NavigoIcon } from "@/components/icons/NavigoIcon";
import { PressableScale } from "@/components/ui/PressableScale";
import * as Haptics from "expo-haptics";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { FadeInUp, FadeOutUp } from "react-native-reanimated";

const ORANGE = "#FF6F00";

interface Props {
  venue: IndoorVenue;
  dark: boolean;
  top: number;
  onEnter: () => void;
}

export function IndoorEnterPill({ venue, dark, top, onEnter }: Props) {
  const floors = venue.levels.length;
  return (
    <Animated.View entering={FadeInUp.duration(220)} exiting={FadeOutUp.duration(160)} pointerEvents="box-none" style={[s.wrap, { top }]}>
      <PressableScale
        onPress={() => { Haptics.selectionAsync().catch(() => {}); onEnter(); }}
        style={[s.pill, { backgroundColor: dark ? "rgba(24,24,27,0.97)" : "rgba(255,255,255,0.98)", borderColor: dark ? "#3F3F46" : "#E5E7EB" }]}
        accessibilityRole="button"
        accessibilityLabel={`Go inside ${venue.venue.name}`}
        accessibilityHint="Shows its floors, shops and the way through"
      >
        <View style={s.door}><NavigoIcon name="entrance" size={15} color="#FFFFFF" /></View>
        <View style={s.text}>
          <Text style={[s.title, { color: dark ? "#F4F4F5" : "#111827" }]} numberOfLines={1}>Go inside {venue.venue.name}</Text>
          <Text style={[s.sub, { color: dark ? "#A1A1AA" : "#6B7280" }]} numberOfLines={1}>
            {floors > 1 ? `${floors} floors` : "Indoor map"}
          </Text>
        </View>
      </PressableScale>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  // Left-aligned, clear of the map's buttons on the right.
  wrap: { position: "absolute", left: 14, right: 74, alignItems: "flex-start" },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingLeft: 6,
    paddingRight: 16,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 320,
    shadowColor: "#000",
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  door: { width: 30, height: 30, borderRadius: 15, backgroundColor: ORANGE, alignItems: "center", justifyContent: "center" },
  text: { flexShrink: 1 },
  title: { fontSize: 14, fontWeight: "800", letterSpacing: -0.2 },
  sub: { fontSize: 11.5, fontWeight: "600" },
});
