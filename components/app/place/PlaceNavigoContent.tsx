// components/app/place/PlaceNavigoContent.tsx
//
// What Navigo itself knows about a place, in the place sheet, in pieces the
// overview lays out (MapSearchContextSheet):
//   - PlaceRatings: ours and Google's side by side (never blended);
//   - PlaceIntro: the kind ("University", "Police post") and the description;
//   - PlaceDetailCards: "Getting there" first (the gate, the drop-off point,
//     the rules: what no other map tells you), then a card per section, each
//     detail with its icon (placeIcons);
//   - PlacePrices: the price list ("Rooms", "Menu", "Courses");
//   - InfoCard / InfoItem: the card and row everything is drawn with (the
//     overview's "Hours and contact" card uses them too).
// The default export puts them together (a stop's Info tab). Only what's
// filled in shows: an empty section never appears.
import React, { useState } from "react";
import { Linking, StyleSheet, Text, View, useColorScheme } from "react-native";
import * as Haptics from "expo-haptics";
import { Icon, type IconName } from "@/components/icons/Icon";
import { PressableScale } from "@/components/ui/PressableScale";
import type { NavigoPlace, PlaceSectionItem, PlaceType } from "@/services/places";
import { fieldIcon, sectionIcon } from "./placeIcons";

const ORANGE = "#FF6F00";
const AMBER = "#F59E0B";
const BLUE = "#2563EB";

export function placePalette(dark: boolean) {
  return {
    text: dark ? "#F4F4F5" : "#111827",
    sub: dark ? "#A1A1AA" : "#6B7280",
    line: dark ? "#2A2A2F" : "#EEF0F3",
    card: dark ? "#18181B" : "#FFFFFF",
    cardBorder: dark ? "#2A2A2F" : "#E9ECF1",
    tile: dark ? "#27272A" : "#F3F4F6",
    chip: dark ? "#27272A" : "#F1F5F9",
    warm: dark ? "rgba(255,111,0,0.10)" : "#FFF7F0",
    warmBorder: dark ? "rgba(255,111,0,0.28)" : "#FFE2CC",
  };
}
export type PlacePalette = ReturnType<typeof placePalette>;

/** Details that belong in the contact card, not in their section. */
export const CONTACT_FIELDS = ["whatsapp", "email", "booking_url"];

/** "★ 4.4 Navigo (12) · ★ 4.1 Google (870)". */
export function PlaceRatings({ navigo, google }: { navigo: NavigoPlace["rating"]["navigo"]; google: NavigoPlace["rating"]["google"] }) {
  const C = placePalette(useColorScheme() === "dark");
  if (!navigo && !google) return null;
  const one = (r: { avg: number; count: number }, who: string, key: string) => (
    <View key={key} style={s.ratingChip} accessibilityLabel={`${r.avg.toFixed(1)} out of 5 on ${who}, ${r.count} reviews`}>
      <Icon name="star" size={13} color={AMBER} />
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

/** The kind, then the description (three lines, "More" for the rest). */
export function PlaceIntro({ content }: { content: NavigoPlace }) {
  const C = placePalette(useColorScheme() === "dark");
  const [more, setMore] = useState(false);
  if (!content.kind_label && !content.description) return null;
  const long = (content.description?.length ?? 0) > 160;
  return (
    <View style={{ gap: 8 }}>
      {content.kind_label && (
        <View style={[s.kindChip, { backgroundColor: C.chip }]}>
          <Text style={[s.kindText, { color: C.text }]}>{content.kind_label}</Text>
        </View>
      )}
      {!!content.description && (
        <View style={{ gap: 2 }}>
          <Text style={[s.body, { color: C.text }]} numberOfLines={more ? undefined : 3}>{content.description}</Text>
          {long && <TextButton label={more ? "Less" : "More"} onPress={() => setMore((v) => !v)} />}
        </View>
      )}
    </View>
  );
}

/** "Getting there" first, highlighted; then up to two more sections, "All details" for the rest. */
export function PlaceDetailCards({ content, exclude = [] }: { content: NavigoPlace; exclude?: string[] }) {
  const C = placePalette(useColorScheme() === "dark");
  const [all, setAll] = useState(false);
  const sections = content.sections
    .map((sec) => ({ ...sec, items: sec.items.filter((it) => !exclude.includes(it.key)) }))
    .filter((sec) => sec.items.length > 0);
  const arrival = sections.find((x) => x.key === "arrival");
  const others = sections.filter((x) => x.key !== "arrival");
  const shown = all ? others : others.slice(0, 2);
  const hidden = others.slice(2).reduce((n, x) => n + x.items.length, 0);
  if (!arrival && !others.length) return null;
  return (
    <View style={{ gap: 12 }}>
      {arrival && (
        <InfoCard title={arrival.label} icon={sectionIcon("arrival")} C={C} warm>
          {arrival.items.map((it, i) => <DetailItem key={it.key} item={it} section="arrival" first={i === 0} C={C} />)}
        </InfoCard>
      )}
      {shown.map((sec) => (
        <InfoCard key={sec.key} title={sec.label} icon={sectionIcon(sec.key)} C={C}>
          {sec.items.map((it, i) => <DetailItem key={it.key} item={it} section={sec.key} first={i === 0} C={C} />)}
        </InfoCard>
      ))}
      {hidden > 0 && (
        <TextButton label={all ? "Fewer details" : `All details (${hidden} more)`} onPress={() => setAll((v) => !v)} />
      )}
    </View>
  );
}

/** The price list, four lines then "All prices". */
export function PlacePrices({ content }: { content: NavigoPlace }) {
  const C = placePalette(useColorScheme() === "dark");
  const [all, setAll] = useState(false);
  const items = (content.offerings?.sections ?? []).flatMap((sec) => sec.items.map((it) => ({ ...it, section: sec.name })));
  if (!items.length) return null;
  const shown = all ? items : items.slice(0, 4);
  return (
    <InfoCard title={content.offerings?.label ?? "Prices"} icon="pricetag" C={C}>
      {shown.map((it, i) => (
        <View key={it.id} style={[s.priceRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line }]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[s.itemName, { color: C.text }]} numberOfLines={2}>{it.name}</Text>
            {(it.section || it.description) && (
              <Text style={[s.itemSub, { color: C.sub }]} numberOfLines={1}>{[it.section, it.description].filter(Boolean).join(" · ")}</Text>
            )}
          </View>
          <Text style={[s.price, { color: C.text }]}>{it.display ?? "Ask"}</Text>
        </View>
      ))}
      {items.length > 4 && <TextButton label={all ? "Fewer" : `All ${items.length} prices`} onPress={() => setAll((v) => !v)} />}
      <Text style={[s.note, { color: C.sub }]}>Prices from the place, checked by Navigo. They may have changed.</Text>
    </InfoCard>
  );
}

export default function PlaceNavigoContent({
  content, detailsOnly = false,
}: { type: PlaceType; id: string; name: string; content: NavigoPlace; detailsOnly?: boolean }) {
  return (
    <View style={s.wrap}>
      <PlaceIntro content={content} />
      <PlaceDetailCards content={content} />
      {!detailsOnly && <PlacePrices content={content} />}
    </View>
  );
}

// ─── The card and its rows ───────────────────────────────────────────────────

export function InfoCard({ title, icon, C, warm, children }: {
  title?: string; icon?: IconName; C: PlacePalette; warm?: boolean; children: React.ReactNode;
}) {
  return (
    <View style={[s.card, { backgroundColor: warm ? C.warm : C.card, borderColor: warm ? C.warmBorder : C.cardBorder }]}>
      {!!title && (
        <View style={s.cardHead}>
          {icon && <Icon name={icon} size={17} color={warm ? ORANGE : C.text} />}
          <Text style={[s.cardTitle, { color: C.text }]}>{title}</Text>
        </View>
      )}
      {children}
    </View>
  );
}

/** One line of a card: its icon, a small label over the value, tappable when it's a link. */
export function InfoItem({ icon, label, value, sub, valueColor, onPress, first, C, trailing }: {
  icon: IconName; label?: string; value: string; sub?: string | null; valueColor?: string;
  onPress?: () => void; first?: boolean; C: PlacePalette; trailing?: React.ReactNode;
}) {
  const body = (
    <View style={[s.item, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line }]}>
      <View style={[s.itemIcon, { backgroundColor: C.tile }]}>
        <Icon name={icon} size={16} color={onPress ? BLUE : C.text} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        {!!label && <Text style={[s.itemLabel, { color: C.sub }]}>{label}</Text>}
        <Text style={[s.itemValue, { color: valueColor ?? (onPress ? BLUE : C.text) }]}>{value}</Text>
        {!!sub && <Text style={[s.itemLabel, { color: C.sub, marginTop: 2 }]}>{sub}</Text>}
      </View>
      {trailing ?? (onPress ? <Icon name="chevron-forward" size={14} color={C.sub} /> : null)}
    </View>
  );
  return onPress ? (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={label ? `${label}: ${value}` : value}>{body}</PressableScale>
  ) : body;
}

/** A detail from the api, with its icon; links open (phone, email, web). */
function DetailItem({ item, section, first, C }: { item: PlaceSectionItem; section: string; first: boolean; C: PlacePalette }) {
  return <InfoItem icon={fieldIcon(item.key, section)} label={item.label} value={item.display} onPress={linkFor(item)} first={first} C={C} />;
}

/** What tapping a detail does: call, mail, open the site or WhatsApp. Nothing for plain details. */
export function linkFor(item: { key: string; type: string; value: unknown; display: string }): (() => void) | undefined {
  const v = String(item.value ?? item.display ?? "").trim();
  if (!v) return undefined;
  const open = (url: string) => () => Linking.openURL(url).catch(() => {});
  if (item.key === "whatsapp") return open(`https://wa.me/${v.replace(/[^\d]/g, "").replace(/^0/, "254")}`);
  if (item.type === "phone") return open(`tel:${v.replace(/\s+/g, "")}`);
  if (item.type === "email") return open(`mailto:${v}`);
  if (item.type === "url") return open(/^https?:\/\//.test(v) ? v : `https://${v}`);
  return undefined;
}

function TextButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <PressableScale onPress={() => { Haptics.selectionAsync(); onPress(); }} hitSlop={8} style={{ alignSelf: "flex-start", paddingVertical: 4 }}>
      <Text style={{ color: ORANGE, fontWeight: "700", fontSize: 13.5 }}>{label}</Text>
    </PressableScale>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 14, paddingTop: 4, paddingBottom: 8 },
  ratingRow: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  ratingChip: { flexDirection: "row", alignItems: "center", gap: 4 },
  ratingNum: { fontWeight: "800", fontSize: 14 },
  ratingWho: { fontSize: 12.5 },
  kindChip: { alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  kindText: { fontSize: 12.5, fontWeight: "700" },
  body: { fontSize: 14.5, lineHeight: 21 },
  card: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 6 },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 7, paddingBottom: 6 },
  cardTitle: { fontSize: 15, fontWeight: "800", letterSpacing: -0.2 },
  item: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  itemIcon: { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  itemLabel: { fontSize: 12, lineHeight: 16 },
  itemValue: { fontSize: 14.5, lineHeight: 20, fontWeight: "600" },
  priceRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 9 },
  itemName: { fontSize: 14.5, fontWeight: "600" },
  itemSub: { fontSize: 12.5, marginTop: 1 },
  price: { fontSize: 14, fontWeight: "800" },
  note: { fontSize: 11.5, paddingVertical: 6 },
});
