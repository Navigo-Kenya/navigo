// components/kwame/KwamePlaceSheet.tsx
//
// A place, opened from Kwame's answer, without leaving the chat: photos,
// kind and distance, ratings (ours and Google's, never blended), open now
// and the week, what Navigo knows (getting there, details, prices), our
// reviews, and the actions: Directions (Kwame plans it, in the chat), Call,
// Website, Save, Share, and Open on map. Ours come with everything
// (GET /pois/{id}); Google's show what the card carried.
import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  FlatList,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { Icon, type IconName } from "@/components/icons/Icon";
import { PoiCategoryGlyph } from "@/components/icons/NavigoIcons";
import { PressableScale } from "@/components/ui/PressableScale";
import { PlaceHours } from "@/components/app/place/PlaceHours";
import {
  InfoCard,
  InfoItem,
  PlaceDetailCards,
  PlaceIntro,
  PlacePrices,
  PlaceRatings,
  placePalette,
} from "@/components/app/place/PlaceNavigoContent";
import { SaveToListSheet } from "@/components/saved/SaveToListSheet";
import { useDraggableSheet } from "@/hooks/useDraggableSheet";
import { poiPhotoUrl, usePoiDetails } from "@/services/poi";
import type { KwamePlace } from "@/services/kwame";
import type { SaveTarget } from "@/store/savedStore";
import { nextChange, openNow, weekFromGoogle, weekFromRules } from "@/utils/placeHours";
import { openPlaceOnMap } from "@/utils/openPlaceOnMap";
import { placeLink, shareLink } from "@/utils/shareLinks";
import { placeColor, placeKindLabel, placePhoto } from "./cards/PlacesCard";
import { distanceLabel, ORANGE, type KwamePalette } from "./theme";

const SCREEN_H = Dimensions.get("window").height;
const AMBER = "#F59E0B";

interface Photo { key: string; uri: string; credit: string | null }

export function KwamePlaceSheet({ place, C, onClose, onAsk }: {
  /** null hides the sheet. */
  place: KwamePlace | null;
  C: KwamePalette;
  onClose: () => void;
  onAsk: (text: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const { translateY, backdrop, panHandlers, close } = useDraggableSheet(!!place, onClose);
  return (
    <Modal visible={!!place} transparent animationType="none" onRequestClose={() => close()} statusBarTranslucent>
      {place ? (
        <View style={StyleSheet.absoluteFill}>
          <Animated.View style={[StyleSheet.absoluteFill, s.backdrop, { opacity: backdrop }]}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} accessibilityLabel="Close" />
          </Animated.View>
          <View style={s.bottom} pointerEvents="box-none">
            <Animated.View style={[s.sheet, { backgroundColor: C.bg, maxHeight: SCREEN_H * 0.9, paddingBottom: Math.max(insets.bottom, 12), transform: [{ translateY }] }]}>
              <View {...panHandlers} style={s.handleArea}>
                <View style={[s.handle, { backgroundColor: C.line }]} />
              </View>
              <Body place={place} C={C} close={close} onAsk={onAsk} />
            </Animated.View>
          </View>
        </View>
      ) : null}
    </Modal>
  );
}

function Body({ place, C, close, onAsk }: { place: KwamePlace; C: KwamePalette; close: (after?: () => void) => void; onAsk: (text: string) => void }) {
  const router = useRouter();
  const P = placePalette(C.dark);
  const poiId = place.id.startsWith("poi:") ? place.id.slice(4) : place.poi_id;
  const q = usePoiDetails(poiId ?? null);
  const d = q.data;
  const navigo = d?.navigo;
  const google = d?.google ?? null;
  const [save, setSave] = useState<SaveTarget | null>(null);
  const color = placeColor(d?.category ?? place.category);

  const photos = useMemo<Photo[]>(() => {
    const out: Photo[] = [];
    for (const p of navigo?.photos ?? []) {
      const uri = p.url ?? (p.name ? poiPhotoUrl(p.name, 800) : null);
      if (uri) out.push({ key: `${p.source}:${p.id ?? p.name ?? uri}`, uri, credit: p.source === "google" ? (p.attributions?.[0]?.name ?? "Google") : p.author ?? null });
    }
    if (!navigo) {
      for (const p of google?.photos ?? []) out.push({ key: p.name, uri: p.url ?? poiPhotoUrl(p.name, 800), credit: p.attributions?.[0]?.name ?? "Google" });
    }
    if (!out.length) {
      const uri = placePhoto(place, 800);
      if (uri) out.push({ key: "card", uri, credit: place.photo?.credit ?? null });
    }
    return out.slice(0, 10);
  }, [navigo, google, place]);

  const week = useMemo(() => weekFromRules(navigo?.hours ?? place.hours) ?? weekFromGoogle(google?.weekday_hours), [navigo, google, place.hours]);
  const ours = !!weekFromRules(navigo?.hours ?? place.hours);
  const open = ours ? openNow(week) : (google?.open_now ?? place.open_now);
  const change = ours ? nextChange(week) : null;

  const name = d?.name ?? place.name;
  const kind = navigo?.kind_label ?? placeKindLabel(place);
  const dist = distanceLabel(place.distance_m);
  const address = d?.address ?? google?.short_address ?? place.address;
  const phone = d?.phone ?? google?.phone ?? place.phone ?? null;
  const website = d?.website ?? google?.website ?? place.website ?? null;
  const closedForGood = google?.business_status === "CLOSED_PERMANENTLY";

  const target: SaveTarget = { name, lat: place.lat, lng: place.lng, type: "location", place_id: place.id, category: d?.category ?? place.category ?? undefined } as SaveTarget;

  const actions: { icon: IconName; label: string; run: () => void; primary?: boolean }[] = [
    { icon: "navigate", label: "Directions", primary: true, run: () => close(() => onAsk(`Take me to ${name}`)) },
    ...(phone ? [{ icon: "call" as IconName, label: "Call", run: () => Linking.openURL(`tel:${phone.replace(/\s+/g, "")}`).catch(() => {}) }] : []),
    ...(website ? [{ icon: "globe-outline" as IconName, label: "Website", run: () => Linking.openURL(/^https?:\/\//.test(website) ? website : `https://${website}`).catch(() => {}) }] : []),
    { icon: "bookmark-outline", label: "Save", run: () => setSave(target) },
    {
      icon: "share-outline", label: "Share",
      run: async () => shareLink(name, await placeLink({ id: place.id, name, lat: place.lat, lng: place.lng, address, category: place.category })),
    },
    {
      icon: "map-outline", label: "On map",
      run: () => close(() => {
        openPlaceOnMap({ id: place.id, name, lat: place.lat, lng: place.lng, address: address ?? undefined, category: place.category ?? undefined } as any);
        router.dismissTo("/(tabs)/map" as any);
      }),
    },
  ];

  return (
    <>
      <ScrollView contentContainerStyle={{ paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
        <Photos photos={photos} color={color} category={d?.category ?? place.category} C={C} />

        <View style={s.pad}>
          <Text style={[s.name, { color: C.text }]} accessibilityRole="header">{name}</Text>
          <Text style={[s.meta, { color: C.sub }]} numberOfLines={2}>
            {[kind, dist ? `${dist} away` : null, place.source === "navigo" ? "On Navigo" : null].filter(Boolean).join(" · ")}
          </Text>
          {closedForGood && <Text style={[s.closed]}>Closed permanently</Text>}

          <View style={{ marginTop: 8 }}>
            {navigo ? (
              <PlaceRatings navigo={navigo.rating.navigo} google={navigo.rating.google} />
            ) : place.rating && place.rating.count > 0 ? (
              <View style={s.rating}>
                <Icon name="star" size={13} color={AMBER} />
                <Text style={[s.ratingNum, { color: C.text }]}>{place.rating.avg.toFixed(1)}</Text>
                <Text style={[s.ratingWho, { color: C.sub }]}>{place.rating.source === "google" ? "Google" : "Navigo"} ({place.rating.count.toLocaleString()})</Text>
              </View>
            ) : null}
          </View>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.actions}>
          {actions.map((a) => (
            <PressableScale
              key={a.label}
              onPress={() => { Haptics.selectionAsync(); a.run(); }}
              style={[s.action, { backgroundColor: a.primary ? ORANGE : C.raised }]}
              accessibilityRole="button"
              accessibilityLabel={a.label}
            >
              <Icon name={a.icon} size={16} color={a.primary ? "#FFFFFF" : C.text} />
              <Text style={[s.actionText, { color: a.primary ? "#FFFFFF" : C.text }]}>{a.label}</Text>
            </PressableScale>
          ))}
        </ScrollView>

        <View style={[s.pad, { gap: 14 }]}>
          {q.isLoading && poiId ? <ActivityIndicator color={ORANGE} style={{ marginVertical: 12 }} /> : null}

          {navigo && <PlaceIntro content={navigo} />}

          {(week || address || phone || website) && (
            <InfoCard title="Hours and contact" icon="time-outline" C={P}>
              {week && <PlaceHours week={week} open={open} change={change} first C={P} />}
              {!!address && <InfoItem icon="location-outline" label="Address" value={address} first={!week} C={P} />}
              {!!phone && <InfoItem icon="call-outline" label="Phone" value={phone} onPress={() => Linking.openURL(`tel:${phone.replace(/\s+/g, "")}`).catch(() => {})} C={P} />}
              {!!website && <InfoItem icon="globe-outline" label="Website" value={website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")} onPress={() => Linking.openURL(/^https?:\/\//.test(website) ? website : `https://${website}`).catch(() => {})} C={P} />}
            </InfoCard>
          )}

          {navigo && <PlaceDetailCards content={navigo} exclude={["phone", "website"]} />}
          {navigo && <PlacePrices content={navigo} />}

          {!!navigo?.reviews?.length && (
            <InfoCard title="What riders say" icon="chatbubbles-outline" C={P}>
              {navigo.reviews.slice(0, 3).map((r, i) => (
                <View key={r.id} style={[s.review, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: P.line }]}>
                  <View style={s.reviewHead}>
                    <Text style={[s.reviewer, { color: C.text }]} numberOfLines={1}>{r.user?.name ?? "A rider"}</Text>
                    <View style={s.stars}>
                      {[1, 2, 3, 4, 5].map((n) => <Icon key={n} name={n <= r.rating ? "star" : "star-outline"} size={11} color={AMBER} />)}
                    </View>
                  </View>
                  {!!r.text && <Text style={[s.reviewText, { color: C.text }]} numberOfLines={4}>{r.text}</Text>}
                </View>
              ))}
            </InfoCard>
          )}

          {!navigo && place.source === "google" && (
            <Text style={[s.note, { color: C.faint }]}>{"Details from Google. Navigo doesn't hold this place yet."}</Text>
          )}
        </View>
      </ScrollView>
      <SaveToListSheet target={save} onClose={() => setSave(null)} />
    </>
  );
}

function Photos({ photos, color, category, C }: { photos: Photo[]; color: string; category: string | null | undefined; C: KwamePalette }) {
  const [index, setIndex] = useState(0);
  const w = Dimensions.get("window").width;
  if (!photos.length) {
    return (
      <View style={[s.photoEmpty, { backgroundColor: `${color}1A` }]}>
        <View style={[s.glyph, { backgroundColor: color }]}>
          <PoiCategoryGlyph category={category ?? "services"} size={28} color="#FFFFFF" />
        </View>
      </View>
    );
  }
  return (
    <View>
      <FlatList
        horizontal
        pagingEnabled
        data={photos}
        keyExtractor={(p) => p.key}
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / w))}
        renderItem={({ item }) => (
          <View style={{ width: w, height: 220 }}>
            <Image source={{ uri: item.uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={180} />
          </View>
        )}
      />
      {photos.length > 1 && (
        <View style={s.dots}>
          {photos.map((p, i) => <View key={p.key} style={[s.dot, { opacity: i === index ? 1 : 0.5, width: i === index ? 16 : 6 }]} />)}
        </View>
      )}
      {!!photos[index]?.credit && (
        <View style={s.credit}><Text style={s.creditText} numberOfLines={1}>{photos[index].credit}</Text></View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  backdrop: { backgroundColor: "rgba(0,0,0,0.45)" },
  bottom: { flex: 1, justifyContent: "flex-end" },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: "hidden" },
  handleArea: { alignItems: "center", paddingVertical: 10 },
  handle: { width: 40, height: 5, borderRadius: 3 },
  pad: { paddingHorizontal: 16, paddingTop: 12 },
  name: { fontSize: 22, fontWeight: "800", letterSpacing: -0.3 },
  meta: { fontSize: 14, marginTop: 3 },
  closed: { color: "#DC2626", fontWeight: "800", marginTop: 4 },
  rating: { flexDirection: "row", alignItems: "center", gap: 4 },
  ratingNum: { fontWeight: "800", fontSize: 14 },
  ratingWho: { fontSize: 12.5 },
  actions: { gap: 8, paddingHorizontal: 16, paddingVertical: 14 },
  action: { height: 40, paddingHorizontal: 14, borderRadius: 20, flexDirection: "row", alignItems: "center", gap: 6 },
  actionText: { fontSize: 14, fontWeight: "700" },
  photoEmpty: { height: 140, alignItems: "center", justifyContent: "center" },
  glyph: { width: 60, height: 60, borderRadius: 30, alignItems: "center", justifyContent: "center" },
  dots: { position: "absolute", bottom: 10, alignSelf: "center", flexDirection: "row", gap: 4 },
  dot: { height: 6, borderRadius: 3, backgroundColor: "#FFFFFF" },
  credit: { position: "absolute", bottom: 8, right: 8, backgroundColor: "rgba(0,0,0,0.5)", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, maxWidth: 180 },
  creditText: { color: "#FFFFFF", fontSize: 10.5 },
  review: { paddingVertical: 10, gap: 4 },
  reviewHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  reviewer: { fontSize: 13.5, fontWeight: "700", flexShrink: 1 },
  stars: { flexDirection: "row", gap: 1 },
  reviewText: { fontSize: 13.5, lineHeight: 19 },
  note: { fontSize: 12 },
});
