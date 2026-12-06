// components/app/place/PlaceNavigoContent.tsx
//
// What Navigo itself knows about a place, in the place sheet:
//   - the kind ("University", "Air base") and the two ratings side by side,
//     ours and Google's (attributed, never blended into one number);
//   - "Getting there" first: the gate, the drop-off point, the gate rules,
//     what no other map tells you; then the other details by section;
//   - the price list ("Rooms", "Menu", "Courses").
// Reviews and photos have their own tabs in the place sheet (PlaceReviewsTab,
// the add-photo screen). Only what's filled in is shown: an empty section
// never appears.
import React, { useState } from "react";
import { StyleSheet, Text, View, useColorScheme } from "react-native";
import * as Haptics from "expo-haptics";
import { Icon } from "@/components/icons/Icon";
import { PressableScale } from "@/components/ui/PressableScale";
import type { NavigoPlace, PlaceType } from "@/services/places";

const ORANGE = "#FF6F00";
const AMBER = "#F59E0B";

function palette(dark: boolean) {
  return {
    text: dark ? "#F4F4F5" : "#111827",
    sub: dark ? "#A1A1AA" : "#6B7280",
    line: dark ? "#27272A" : "#EEF0F3",
    card: dark ? "#1C1C1F" : "#F7F8FA",
    chip: dark ? "#27272A" : "#F1F5F9",
  };
}

/** "★ 4.4 Navigo (12) · ★ 4.1 Google (870)". */
export function PlaceRatings({ navigo, google }: { navigo: NavigoPlace["rating"]["navigo"]; google: NavigoPlace["rating"]["google"] }) {
  const C = palette(useColorScheme() === "dark");
  if (!navigo && !google) return null;
  const one = (r: { avg: number; count: number }, who: string, key: string) => (
    <View key={key} style={s.ratingChip} accessibilityLabel={`${r.avg.toFixed(1)} out of 5 on ${who}, ${r.count} reviews`}>
      <Icon name="star" size={12} color={AMBER} />
      <Text style={[s.ratingNum, { color: C.text }]}>{r.avg.toFixed(1)}</Text>
      <Text style={[s.ratingWho, { color: C.sub }]}>{who} ({r.count.toLocaleString()})</Text>
    </View>
  );
  return (
    <View style={s.ratingRow}>
      {navigo && one(navigo, "Navigo", "n")}
      {google && one(google, "Google", "g")}
    </View>
  );
}

export default function PlaceNavigoContent({
  content, detailsOnly = false,
}: { type: PlaceType; id: string; name: string; content: NavigoPlace; detailsOnly?: boolean }) {
  const C = palette(useColorScheme() === "dark");
  const [allDetails, setAllDetails] = useState(false);
  const [allPrices, setAllPrices] = useState(false);

  const arrival = content.sections.find((x) => x.key === "arrival");
  const others = content.sections.filter((x) => x.key !== "arrival");
  const shownOthers = allDetails ? others : others.slice(0, 1);
  const priceItems = (content.offerings?.sections ?? []).flatMap((sec) => sec.items.map((it) => ({ ...it, section: sec.name })));
  const shownPrices = allPrices ? priceItems : priceItems.slice(0, 4);

  return (
    <View style={s.wrap}>
      {(content.kind_label || content.description) && (
        <View style={{ gap: 6 }}>
          {content.kind_label && (
            <View style={[s.kindChip, { backgroundColor: C.chip }]}>
              <Text style={[s.kindText, { color: C.text }]}>{content.kind_label}</Text>
            </View>
          )}
          {content.description && (
            <Text style={[s.body, { color: C.text }]} numberOfLines={allDetails ? undefined : 3}>{content.description}</Text>
          )}
        </View>
      )}

      {arrival && <Section title={arrival.label} items={arrival.items} C={C} highlight />}
      {shownOthers.map((sec) => <Section key={sec.key} title={sec.label} items={sec.items} C={C} />)}
      {(others.length > 1 || (!!content.description && content.description.length > 160)) && (
        <TextButton label={allDetails ? "Fewer details" : `All details (${others.reduce((n, x) => n + x.items.length, 0)})`} onPress={() => setAllDetails((v) => !v)} />
      )}

      {!detailsOnly && priceItems.length > 0 && (
        <View style={s.block}>
          <Text style={[s.blockTitle, { color: C.text }]}>{content.offerings?.label ?? "Prices"}</Text>
          {shownPrices.map((it, i) => (
            <View key={it.id} style={[s.priceRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line }]}>
              <View style={{ flex: 1 }}>
                <Text style={[s.itemName, { color: C.text }]} numberOfLines={2}>{it.name}</Text>
                {(it.section || it.description) && (
                  <Text style={[s.itemSub, { color: C.sub }]} numberOfLines={1}>{[it.section, it.description].filter(Boolean).join(" · ")}</Text>
                )}
              </View>
              <Text style={[s.price, { color: C.text }]}>{it.display ?? "Ask"}</Text>
            </View>
          ))}
          {priceItems.length > 4 && <TextButton label={allPrices ? "Fewer" : `All ${priceItems.length} prices`} onPress={() => setAllPrices((v) => !v)} />}
          <Text style={[s.note, { color: C.sub }]}>Prices from the place, checked by Navigo. They may have changed.</Text>
        </View>
      )}
    </View>
  );
}

function Section({ title, items, C, highlight }: {
  title: string; items: NavigoPlace["sections"][number]["items"]; C: ReturnType<typeof palette>; highlight?: boolean;
}) {
  return (
    <View style={[s.block, highlight && { backgroundColor: C.card, borderRadius: 14, padding: 12 }]}>
      <View style={s.sectionHead}>
        {highlight && <Icon name="navigate-circle-outline" size={16} color={ORANGE} />}
        <Text style={[s.blockTitle, { color: C.text }]}>{title}</Text>
      </View>
      {items.map((it) => (
        <View key={it.key} style={s.factRow}>
          <Text style={[s.factLabel, { color: C.sub }]}>{it.label}</Text>
          <Text style={[s.factValue, { color: C.text }]}>{it.display}</Text>
        </View>
      ))}
    </View>
  );
}

function TextButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <PressableScale onPress={() => { Haptics.selectionAsync(); onPress(); }} hitSlop={8} style={{ alignSelf: "flex-start", paddingVertical: 4 }}>
      <Text style={{ color: ORANGE, fontWeight: "700", fontSize: 13.5 }}>{label}</Text>
    </PressableScale>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 16, paddingTop: 4, paddingBottom: 8 },
  ratingRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  ratingChip: { flexDirection: "row", alignItems: "center", gap: 4 },
  ratingNum: { fontWeight: "800", fontSize: 13.5 },
  ratingWho: { fontSize: 12.5 },
  kindChip: { alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  kindText: { fontSize: 12.5, fontWeight: "700" },
  body: { fontSize: 14.5, lineHeight: 20 },
  block: { gap: 8 },
  blockTitle: { fontSize: 15, fontWeight: "800" },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  factRow: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  factLabel: { width: 118, fontSize: 13, lineHeight: 18 },
  factValue: { flex: 1, fontSize: 14, lineHeight: 19, fontWeight: "600" },
  priceRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
  itemName: { fontSize: 14.5, fontWeight: "600" },
  itemSub: { fontSize: 12.5, marginTop: 1 },
  price: { fontSize: 14, fontWeight: "800" },
  note: { fontSize: 11.5 },
});
