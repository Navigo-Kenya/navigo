// components/app/place/PlaceNavigoContent.tsx
//
// What Navigo itself knows about a place, in the place sheet:
//   - the kind ("University", "Air base") and the two ratings side by side,
//     ours and Google's (attributed, never blended into one number);
//   - "Getting there" first: the gate, the drop-off point, the gate rules,
//     what no other map tells you; then the other details by section;
//   - the price list ("Rooms", "Menu", "Courses");
//   - our reviews, with "Write a review" and "Add a photo".
// Only what's filled in is shown: an empty section never appears.
import React, { useState } from "react";
import { Alert, StyleSheet, Text, View, useColorScheme } from "react-native";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { Icon } from "@/components/icons/Icon";
import { PressableScale } from "@/components/ui/PressableScale";
import { useAuthStore } from "@/store/authStore";
import { showReward } from "@/store/rewardStore";
import { uploadPlacePhoto, type NavigoPlace, type PlaceType } from "@/services/places";
import PlaceReviewSheet from "./PlaceReviewSheet";
import { ContentMenuButton } from "@/components/moderation/ContentMenuButton";
import { useIsHidden } from "@/store/moderationStore";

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
  type, id, name, content, detailsOnly = false,
}: { type: PlaceType; id: string; name: string; content: NavigoPlace; detailsOnly?: boolean }) {
  const C = palette(useColorScheme() === "dark");
  const router = useRouter();
  const qc = useQueryClient();
  const isAuthenticated = useAuthStore((st) => st.isAuthenticated);
  const meId = useAuthStore((st) => st.user?.id);
  const isHidden = useIsHidden();
  const [allDetails, setAllDetails] = useState(false);
  const [allPrices, setAllPrices] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [uploading, setUploading] = useState(false);

  const arrival = content.sections.find((x) => x.key === "arrival");
  const others = content.sections.filter((x) => x.key !== "arrival");
  const shownOthers = allDetails ? others : others.slice(0, 1);
  const priceItems = (content.offerings?.sections ?? []).flatMap((sec) => sec.items.map((it) => ({ ...it, section: sec.name })));
  const shownPrices = allPrices ? priceItems : priceItems.slice(0, 4);

  const needAccount = (then: () => void) => {
    if (isAuthenticated) return then();
    Alert.alert("Sign in to contribute", "Reviews and photos are tied to your Navigo account, and earn you points.", [
      { text: "Not now", style: "cancel" },
      { text: "Sign in", onPress: () => router.push("/(auth)/login" as any) },
    ]);
  };

  const addPhoto = () =>
    needAccount(() =>
      Alert.alert("Add a photo", `A photo of ${name} helps the next rider find it.`, [
        { text: "Take a photo", onPress: () => pick("camera") },
        { text: "Choose from photos", onPress: () => pick("library") },
        { text: "Cancel", style: "cancel" },
      ])
    );

  const pick = async (from: "camera" | "library") => {
    const perm = from === "camera" ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.8, allowsEditing: true, aspect: [4, 3] };
    const res = from === "camera" ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled || !res.assets?.[0]) return;
    setUploading(true);
    try {
      await uploadPlacePhoto(type, id, res.assets[0].uri);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert("Thank you", "Your photo shows on the map once the Navigo team has checked it. You'll get your points then.");
    } catch {
      Alert.alert("Couldn't send the photo", "Check your connection and try again.");
    } finally {
      setUploading(false);
    }
  };

  const summary = content.review_summary;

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

      {!detailsOnly && <View style={s.block}>
        <View style={s.reviewHead}>
          <Text style={[s.blockTitle, { color: C.text }]}>Navigo reviews</Text>
          {summary.count > 0 && (
            <Text style={[s.itemSub, { color: C.sub }]}>★ {summary.avg?.toFixed(1)} · {summary.count}</Text>
          )}
        </View>
        {Object.keys(summary.aspects).length > 0 && (
          <View style={s.aspectRow}>
            {Object.entries(summary.aspects).map(([k, v]) => (
              <View key={k} style={[s.aspectChip, { backgroundColor: C.chip }]}>
                <Text style={[s.aspectText, { color: C.text }]}>{k[0].toUpperCase() + k.slice(1)} {v.toFixed(1)}</Text>
              </View>
            ))}
          </View>
        )}
        {content.reviews.filter((r) => !isHidden("place_review", r.id)).slice(0, 2).map((r) => (
          <View key={r.id} style={[s.review, { borderTopColor: C.line }]}>
            <View style={s.reviewTop}>
              <Text style={[s.itemName, { color: C.text, flex: 1 }]}>
                {"★".repeat(r.rating)}<Text style={{ color: C.line }}>{"★".repeat(5 - r.rating)}</Text>  {r.user?.name ?? "A rider"}
              </Text>
              {r.user?.id !== meId && (
                <ContentMenuButton
                  target={{ type: "place_review", id: String(r.id), noun: "review", authorName: r.user?.name ?? null, authorId: r.user?.id ?? null }}
                  color={C.sub}
                />
              )}
            </View>
            {!!r.text && <Text style={[s.body, { color: C.text }]} numberOfLines={4}>{r.text}</Text>}
          </View>
        ))}
        {summary.count === 0 && <Text style={[s.itemSub, { color: C.sub }]}>No Navigo reviews yet. Be the first.</Text>}
        <View style={s.ctaRow}>
          <PressableScale containerStyle={{ flex: 1 }} onPress={() => needAccount(() => setReviewOpen(true))} style={[s.cta, { backgroundColor: C.chip }]}>
            <Icon name="create-outline" size={16} color={C.text} />
            <Text style={[s.ctaText, { color: C.text }]}>Write a review</Text>
          </PressableScale>
          <PressableScale containerStyle={{ flex: 1 }} onPress={addPhoto} disabled={uploading} style={[s.cta, { backgroundColor: C.chip }]}>
            <Icon name="camera-outline" size={16} color={C.text} />
            <Text style={[s.ctaText, { color: C.text }]}>{uploading ? "Sending…" : "Add a photo"}</Text>
          </PressableScale>
        </View>
      </View>}

      <PlaceReviewSheet
        visible={reviewOpen}
        type={type}
        id={id}
        name={name}
        aspects={content.aspects}
        onClose={() => setReviewOpen(false)}
        onDone={(reward) => {
          qc.invalidateQueries({ queryKey: type === "poi" ? ["poi", id] : ["place", "stop", id] });
          if (reward.points_awarded > 0 || reward.new_badges?.length) {
            showReward({ points: reward.points_awarded, badges: reward.new_badges, streak: reward.streak_days ?? undefined, title: "Review posted", quests: reward.quests_done ?? [] });
          }
        }}
      />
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
  reviewTop: { flexDirection: "row", alignItems: "center", gap: 8 },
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
  reviewHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
  aspectRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  aspectChip: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  aspectText: { fontSize: 12, fontWeight: "600" },
  review: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8, gap: 3 },
  ctaRow: { flexDirection: "row", gap: 10, marginTop: 4 },
  cta: { height: 44, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  ctaText: { fontSize: 14, fontWeight: "700" },
});
