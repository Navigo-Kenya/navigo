// components/indoor/IndoorFloorSelector.tsx
//
// The floor selector of the Navigo indoor map, top floor on top, on the
// left (the right holds the map's own buttons). The chosen floor sits in an
// orange pill that slides between floors on the UI thread (Reanimated).
// Floors the route uses carry a dot, so "where does this go next?" is
// answered before anyone asks. Its head is the way in: a door to enter the
// venue while peeking at it, a search once inside.
import type { IndoorVenue } from "@/services/venues";
import { levelsTopDown } from "@/utils/indoor";
import { NavigoIcon } from "@/components/icons/NavigoIcon";
import { Icon } from "@/components/icons/Icon";
import * as Haptics from "expo-haptics";
import React, { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { Easing, FadeInLeft, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

const ORANGE = "#FF6F00";
const ITEM = 44;

interface Props {
  venue: IndoorVenue;
  levelId: string | null;
  inside: boolean;
  /** Floors the current route walks on. */
  routeLevels: string[];
  dark: boolean;
  /** Distance from the top of the screen. */
  top: number;
  onPick: (levelId: string) => void;
  onEnter: () => void;
  onSearch: () => void;
}

export function IndoorFloorSelector({ venue, levelId, inside, routeLevels, dark, top, onPick, onEnter, onSearch }: Props) {
  const levels = levelsTopDown(venue);
  const idx = Math.max(0, levels.findIndex((l) => l.id === levelId));
  const y = useSharedValue(idx * ITEM);
  useEffect(() => {
    y.value = withTiming(idx * ITEM, { duration: 220, easing: Easing.out(Easing.cubic) });
  }, [idx, y]);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));

  const C = {
    bg: dark ? "rgba(24,24,27,0.96)" : "rgba(255,255,255,0.97)",
    text: dark ? "#F4F4F5" : "#111827",
    line: dark ? "#3F3F46" : "#E5E7EB",
  };
  const many = levels.length > 1;
  const onRoute = new Set(routeLevels);

  return (
    <Animated.View entering={FadeInLeft.duration(220)} pointerEvents="box-none" style={[s.wrap, { top }]}>
      <View style={[s.card, { backgroundColor: C.bg, borderColor: C.line }]}>
        <Pressable
          onPress={() => { Haptics.selectionAsync().catch(() => {}); if (inside) onSearch(); else onEnter(); }}
          style={[s.head, many && { borderBottomColor: C.line, borderBottomWidth: StyleSheet.hairlineWidth }]}
          hitSlop={{ left: 8, right: 8, top: 6 }}
          accessibilityRole="button"
          accessibilityLabel={inside ? `Find a place in ${venue.venue.name}` : `Go inside ${venue.venue.name}`}
        >
          {inside ? <Icon name="search" size={17} color={C.text} /> : <NavigoIcon name="entrance" size={19} color={ORANGE} />}
        </Pressable>
        {many ? (
          <View accessibilityRole="radiogroup" accessibilityLabel={`${venue.venue.name} floors`} style={{ height: levels.length * ITEM }}>
            <Animated.View pointerEvents="none" style={[s.pill, pill]} />
            {levels.map((l) => {
              const on = l.id === levelId;
              return (
                <Pressable
                  key={l.id}
                  onPress={() => { if (on) return; Haptics.selectionAsync().catch(() => {}); onPick(l.id); }}
                  hitSlop={{ left: 8, right: 8 }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${l.name}${onRoute.has(l.id) ? ", on your route" : ""}`}
                  style={s.level}
                >
                  <Text style={[s.levelTxt, { color: on ? "#FFFFFF" : C.text }]} numberOfLines={1}>{l.short_name}</Text>
                  {onRoute.has(l.id) ? <View style={[s.dot, { backgroundColor: on ? "#FFFFFF" : ORANGE }]} /> : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { position: "absolute", left: 14 },
  card: {
    width: 48,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  head: { height: 42, alignItems: "center", justifyContent: "center" },
  pill: { position: "absolute", left: 4, right: 4, top: 2, height: ITEM - 4, borderRadius: 12, backgroundColor: ORANGE },
  level: { height: ITEM, alignItems: "center", justifyContent: "center" },
  levelTxt: { fontSize: 15, fontWeight: "800", letterSpacing: -0.2 },
  dot: { position: "absolute", bottom: 7, width: 5, height: 5, borderRadius: 3 },
});

/**
 * "Go inside", offered on the street map once the place selected is a venue
 * we have plans for (and only then: zooming near one doesn't offer it). A tap
 * enters the building; the floor selector takes over from there.
 */
export function IndoorGoInside({ venue, dark, top, onEnter }: { venue: IndoorVenue; dark: boolean; top: number; onEnter: () => void }) {
  const bg = dark ? "rgba(24,24,27,0.96)" : "rgba(255,255,255,0.97)";
  const text = dark ? "#F4F4F5" : "#111827";
  const line = dark ? "#3F3F46" : "#E5E7EB";
  return (
    <Animated.View entering={FadeInLeft.duration(220)} pointerEvents="box-none" style={[s.wrap, { top }]}>
      <Pressable
        onPress={() => { Haptics.selectionAsync().catch(() => {}); onEnter(); }}
        style={({ pressed }) => [g.pill, { backgroundColor: bg, borderColor: line, opacity: pressed ? 0.85 : 1 }]}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={`Go inside ${venue.venue.name}`}
      >
        <NavigoIcon name="entrance" size={18} color={ORANGE} />
        <Text style={[g.label, { color: text }]} numberOfLines={1}>Go inside</Text>
      </Pressable>
    </Animated.View>
  );
}

const g = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    height: 42,
    paddingHorizontal: 14,
    borderRadius: 21,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: "#000",
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  label: { fontSize: 14, fontWeight: "700", letterSpacing: -0.1 },
});
