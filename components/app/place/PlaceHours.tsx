// components/app/place/PlaceHours.tsx
//
// Opening hours in the place sheet's "Hours and contact" card, the same way
// for ours and Google's (utils/placeHours): "Open · until 5:00 PM" (or
// "Closed · opens 8:00 AM"), today's hours under it, and the whole week a tap
// away, today in bold. Ours win; Google's only show when we have none.
import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Icon } from "@/components/icons/Icon";
import { PressableScale } from "@/components/ui/PressableScale";
import { todayIndex, type DayHours } from "@/utils/placeHours";
import type { PlacePalette } from "./PlaceNavigoContent";

const GREEN = "#16A34A";
const RED = "#DC2626";

export function PlaceHours({ week, open, change, first, C }: {
  week: DayHours[];
  /** Open now? null: unknown (no times, only labels). */
  open: boolean | null | undefined;
  /** "until 5:00 PM", "opens Tue 8:00 AM" (ours only). */
  change?: string | null;
  first?: boolean;
  C: PlacePalette;
}) {
  const [expanded, setExpanded] = useState(false);
  const t = todayIndex();
  const today = week[t] ?? week[0];
  const status = open == null ? null : open ? "Open" : "Closed";
  return (
    <PressableScale
      onPress={() => { Haptics.selectionAsync(); setExpanded((v) => !v); }}
      accessibilityRole="button"
      accessibilityLabel={`${status ? `${status}. ` : ""}Today ${today.text}. ${expanded ? "Hide" : "Show"} the week`}
    >
      <View style={[s.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line }]}>
        <View style={[s.icon, { backgroundColor: C.tile }]}>
          <Icon name="time" size={16} color={open == null ? C.text : open ? GREEN : RED} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={[s.value, { color: C.text }]}>
            {status && <Text style={{ color: open ? GREEN : RED, fontWeight: "800" }}>{status}</Text>}
            {status && change ? <Text style={{ color: C.text }}>{` · ${change}`}</Text> : null}
            {!status && <Text>Opening hours</Text>}
          </Text>
          <Text style={[s.label, { color: C.sub }]}>Today: {today.text}</Text>
          {expanded && (
            <View style={s.week}>
              {week.map((d, i) => (
                <View key={d.name} style={s.dayRow}>
                  <Text style={[s.day, { color: i === t ? C.text : C.sub, fontWeight: i === t ? "800" : "500" }]}>{d.name}</Text>
                  <Text style={[s.hours, { color: i === t ? C.text : C.sub, fontWeight: i === t ? "800" : "500" }]}>{d.text}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
        <Icon name={expanded ? "chevron-up" : "chevron-down"} size={14} color={C.sub} style={{ alignSelf: "flex-start", marginTop: 4 }} />
      </View>
    </PressableScale>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 10 },
  icon: { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  value: { fontSize: 14.5, lineHeight: 20, fontWeight: "600" },
  label: { fontSize: 12.5, lineHeight: 17 },
  week: { gap: 6, marginTop: 8 },
  dayRow: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  day: { fontSize: 13 },
  hours: { fontSize: 13, textAlign: "right", flexShrink: 1 },
});
