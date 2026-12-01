// components/indoor/IndoorDirectionsSheet.tsx
//
// The way through a venue: where you start (an entrance; the one nearest
// you is picked for you), how you get about (any way, no stairs, step-free),
// how long it takes, and the steps in plain words. Tapping a step shows its
// floor and its place on the map; "Next" goes to the next floor change.
// Draggable (MapSheet), no backdrop: the map stays usable underneath.
import type { IndoorStep } from "@/services/indoorNav/steps";
import { metresText, minutesText } from "@/services/indoorNav/steps";
import type { IndoorProfile, IndoorRoute, RouteFailure } from "@/services/indoorNav/router";
import type { IndoorVenue } from "@/services/venues";
import type { IndoorEntrance, NamedPlace } from "@/hooks/useNavigoIndoor";
import { MapSheet, type MapSheetHandle } from "@/components/app/MapSheet";
import { NavigoIcon, type NavigoIconName } from "@/components/icons/NavigoIcon";
import { Icon } from "@/components/icons/Icon";
import { PressableScale } from "@/components/ui/PressableScale";
import * as Haptics from "expo-haptics";
import React, { useRef } from "react";
import { ActivityIndicator, Dimensions, Pressable, ScrollView, StyleSheet, Text, View, useColorScheme } from "react-native";

const { height: SH } = Dimensions.get("window");
const ORANGE = "#FF6F00";
const PROFILES: { id: IndoorProfile; label: string; icon: NavigoIconName }[] = [
  { id: "default", label: "Any way", icon: "walk" },
  { id: "noStairs", label: "No stairs", icon: "escalator-up" },
  { id: "stepFree", label: "Step-free", icon: "accessible" },
];
const FAILURE: Record<RouteFailure, string> = {
  "unknown-place": "We couldn't place that on the map.",
  "no-floor": "That floor isn't mapped yet.",
  "no-path": "No way through on the map yet. A floor connection may be missing.",
};
const VIA: Record<string, string> = { elevator: "lift", escalator: "escalator", stairs: "stairs", ramp: "ramp" };

interface Props {
  venue: IndoorVenue;
  to: NamedPlace;
  from: NamedPlace | null;
  entrances: IndoorEntrance[];
  profile: IndoorProfile;
  route: IndoorRoute | null;
  failure: RouteFailure | null;
  computing: boolean;
  steps: IndoorStep[];
  levelId: string | null;
  onFrom: (p: NamedPlace) => void;
  onProfile: (p: IndoorProfile) => void;
  onStep: (step: IndoorStep) => void;
  onClose: () => void;
}

export function IndoorDirectionsSheet({
  venue, to, from, entrances, profile, route, failure, computing, steps, levelId, onFrom, onProfile, onStep, onClose,
}: Props) {
  const dark = useColorScheme() === "dark";
  const sheet = useRef<MapSheetHandle>(null);
  const C = {
    text: dark ? "#F4F4F5" : "#111827",
    sub: dark ? "#A1A1AA" : "#6B7280",
    card: dark ? "#232326" : "#F6F6F8",
    chip: dark ? "#27272A" : "#F1F5F9",
    line: dark ? "#3F3F46" : "#E5E7EB",
  };
  const levelName = (id: string) => venue.levels.find((l) => l.id === id)?.short_name ?? "";

  const via = route?.transitions.map((t) => VIA[t.kind] ?? "connector") ?? [];
  const summary = computing
    ? "Finding the way…"
    : failure
      ? FAILURE[failure]
      : route
        ? [minutesText(route.seconds), metresText(route.meters), via.length ? `by ${[...new Set(via)].join(" and ")}` : "on this floor"].join(" · ")
        : "";

  // The next floor change after the floor on screen: one tap to follow the route up or down.
  const next = route ? steps.find((s) => s.kind === "connector" && s.levelId === levelId) : undefined;

  const header = (
    <View style={s.headerRow}>
      <View style={s.badge}><NavigoIcon name="walk" size={20} color="#FFFFFF" /></View>
      <View style={s.headerText}>
        <Text style={[s.title, { color: C.text }]} numberOfLines={1}>To {to.name}</Text>
        <View style={s.summaryRow}>
          {computing ? <ActivityIndicator size="small" color={ORANGE} /> : null}
          <Text style={[s.sub, { color: failure ? "#DC2626" : C.sub }]} numberOfLines={2}>{summary}</Text>
        </View>
      </View>
      <PressableScale onPress={() => sheet.current?.close()} hitSlop={12} style={[s.roundBtn, { backgroundColor: C.chip }]}
        accessibilityRole="button" accessibilityLabel="Close directions">
        <Icon name="close" size={16} color={C.sub} />
      </PressableScale>
    </View>
  );

  const fromChips: NamedPlace[] = [...entrances];
  if (from && !entrances.some((e) => JSON.stringify(e.place) === JSON.stringify(from.place))) fromChips.unshift(from);

  return (
    <MapSheet ref={sheet} snapPoints={[236, SH * 0.66]} onClose={onClose} header={header} scrollable>
      <View style={s.body}>
        {next ? (
          <Pressable onPress={() => { Haptics.selectionAsync().catch(() => {}); onStep(next); }} style={s.next}
            accessibilityRole="button" accessibilityLabel={next.text}>
            <NavigoIcon name={next.icon as NavigoIconName} size={18} color="#FFFFFF" />
            <Text style={s.nextTxt} numberOfLines={1}>{next.text}</Text>
            <Icon name="chevron-forward" size={16} color="#FFFFFF" />
          </Pressable>
        ) : null}

        <Text style={[s.label, { color: C.sub }]}>From</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
          {fromChips.map((p) => {
            const on = !!from && JSON.stringify(p.place) === JSON.stringify(from.place);
            return (
              <Pressable key={JSON.stringify(p.place)} onPress={() => { Haptics.selectionAsync().catch(() => {}); onFrom(p); }}
                style={[s.chip, { backgroundColor: on ? ORANGE : C.chip }]} accessibilityRole="radio" accessibilityState={{ selected: on }}>
                <NavigoIcon name="entrance" size={14} color={on ? "#FFFFFF" : C.sub} />
                <Text style={[s.chipTxt, { color: on ? "#FFFFFF" : C.text }]} numberOfLines={1}>{p.name}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={[s.segment, { backgroundColor: C.chip }]} accessibilityRole="radiogroup">
          {PROFILES.map((p) => {
            const on = p.id === profile;
            return (
              <Pressable key={p.id} onPress={() => { Haptics.selectionAsync().catch(() => {}); onProfile(p.id); }}
                style={[s.segBtn, on && { backgroundColor: dark ? "#3F3F46" : "#FFFFFF" }]} accessibilityRole="radio" accessibilityState={{ selected: on }}>
                <NavigoIcon name={p.icon} size={14} color={on ? ORANGE : C.sub} />
                <Text style={[s.segTxt, { color: on ? C.text : C.sub }]}>{p.label}</Text>
              </Pressable>
            );
          })}
        </View>

        {steps.length ? (
          <View style={[s.steps, { backgroundColor: C.card }]}>
            {steps.map((st, i) => (
              <Pressable key={st.id} onPress={() => onStep(st)} style={[s.step, i > 0 && { borderTopColor: C.line, borderTopWidth: StyleSheet.hairlineWidth }]}
                accessibilityRole="button" accessibilityLabel={`${st.text}${st.detail ? `, ${st.detail}` : ""}`}>
                <View style={[s.stepIcon, { backgroundColor: st.kind === "connector" ? ORANGE : C.chip }]}>
                  <NavigoIcon name={st.icon as NavigoIconName} size={16} color={st.kind === "connector" ? "#FFFFFF" : C.text} />
                </View>
                <View style={s.stepText}>
                  <Text style={[s.stepTitle, { color: C.text }]}>{st.text}</Text>
                  {st.detail ? <Text style={[s.stepSub, { color: C.sub }]}>{st.detail}</Text> : null}
                </View>
                <Text style={[s.floor, { color: st.levelId === levelId ? ORANGE : C.sub, borderColor: st.levelId === levelId ? ORANGE : C.line }]}>
                  {levelName(st.levelId)}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        <Text style={[s.note, { color: C.sub }]}>
          {"Indoor directions follow the venue's map, not your phone's position: GPS doesn't reach far inside."}
        </Text>
      </View>
    </MapSheet>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 20, paddingTop: 4, paddingBottom: 12 },
  badge: { width: 44, height: 44, borderRadius: 14, backgroundColor: ORANGE, alignItems: "center", justifyContent: "center" },
  headerText: { flex: 1, gap: 3 },
  title: { fontSize: 19, fontWeight: "800", letterSpacing: -0.4 },
  summaryRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  sub: { fontSize: 13.5, fontWeight: "600", flexShrink: 1 },
  roundBtn: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  body: { paddingHorizontal: 20, paddingBottom: 32, gap: 10 },
  next: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: ORANGE, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12 },
  nextTxt: { flex: 1, color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  label: { fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.6, marginTop: 4 },
  chips: { gap: 8, paddingRight: 8 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, maxWidth: 240 },
  chipTxt: { fontSize: 13.5, fontWeight: "700", flexShrink: 1 },
  segment: { flexDirection: "row", borderRadius: 12, padding: 3, marginTop: 4 },
  segBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingVertical: 8, borderRadius: 10 },
  segTxt: { fontSize: 13, fontWeight: "700" },
  steps: { borderRadius: 16, overflow: "hidden", marginTop: 4 },
  step: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 12 },
  stepIcon: { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  stepText: { flex: 1, gap: 2 },
  stepTitle: { fontSize: 15, fontWeight: "700" },
  stepSub: { fontSize: 13 },
  floor: { fontSize: 12, fontWeight: "800", borderWidth: 1, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2, overflow: "hidden" },
  note: { fontSize: 12, marginTop: 4, lineHeight: 17 },
});
