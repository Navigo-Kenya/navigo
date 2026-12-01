// components/indoor/IndoorHeader.tsx
//
// Inside a venue: where you are (the venue, the floor) and the way out. It
// sits under the map's top bar, and leaving takes you back to the street.
import type { IndoorVenue } from "@/services/venues";
import { NavigoIcon } from "@/components/icons/NavigoIcon";
import { Icon } from "@/components/icons/Icon";
import { PressableScale } from "@/components/ui/PressableScale";
import * as Haptics from "expo-haptics";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { FadeInUp, FadeOutUp } from "react-native-reanimated";

const ORANGE = "#FF6F00";
export const INDOOR_HEADER_H = 58;

interface Props {
  venue: IndoorVenue;
  levelId: string | null;
  dark: boolean;
  top: number;
  onSearch: () => void;
  onExit: () => void;
}

export function IndoorHeader({ venue, levelId, dark, top, onSearch, onExit }: Props) {
  const level = venue.levels.find((l) => l.id === levelId);
  const places = level ? venue.features.features.filter((f) => f.properties.level === level.id && f.properties.kind === "unit").length : 0;
  const C = {
    bg: dark ? "rgba(24,24,27,0.97)" : "rgba(255,255,255,0.98)",
    text: dark ? "#F4F4F5" : "#111827",
    sub: dark ? "#A1A1AA" : "#6B7280",
    chip: dark ? "#27272A" : "#F1F5F9",
    line: dark ? "#3F3F46" : "#E5E7EB",
  };
  return (
    <Animated.View entering={FadeInUp.duration(240)} exiting={FadeOutUp.duration(180)} style={[s.wrap, { top, backgroundColor: C.bg, borderColor: C.line }]}>
      <View style={s.door}>
        <NavigoIcon name="entrance" size={18} color="#FFFFFF" />
      </View>
      <View style={s.text} accessible accessibilityRole="header" accessibilityLabel={`Inside ${venue.venue.name}, ${level?.name ?? ""}`}>
        <Text style={[s.title, { color: C.text }]} numberOfLines={1}>{venue.venue.name}</Text>
        <Text style={[s.sub, { color: C.sub }]} numberOfLines={1}>
          {level?.name ?? ""}{places ? ` · ${places} places` : ""}
        </Text>
      </View>
      <PressableScale onPress={() => { Haptics.selectionAsync().catch(() => {}); onSearch(); }} hitSlop={8} style={[s.btn, { backgroundColor: C.chip }]}
        accessibilityRole="button" accessibilityLabel={`Find a place in ${venue.venue.name}`}>
        <Icon name="search" size={17} color={C.text} />
      </PressableScale>
      <PressableScale onPress={() => { Haptics.selectionAsync().catch(() => {}); onExit(); }} hitSlop={8} style={[s.btn, { backgroundColor: C.chip }]}
        accessibilityRole="button" accessibilityLabel={`Leave ${venue.venue.name}`}>
        <Icon name="close" size={17} color={C.sub} />
      </PressableScale>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 14,
    right: 14,
    height: INDOOR_HEADER_H,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    gap: 10,
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  door: { width: 36, height: 36, borderRadius: 12, backgroundColor: ORANGE, alignItems: "center", justifyContent: "center" },
  text: { flex: 1, gap: 1 },
  title: { fontSize: 16, fontWeight: "800", letterSpacing: -0.3 },
  sub: { fontSize: 12.5, fontWeight: "600" },
  btn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
});
