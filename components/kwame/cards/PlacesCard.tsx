// components/kwame/cards/PlacesCard.tsx
//
// Places Kwame found: a map with numbered pins above a carousel of the
// places themselves (photo, kind, distance, rating, open or closed). Swiping
// the carousel brings that pin forward; tapping a pin swipes to its place.
// A place opens in Kwame's own place sheet; Directions asks Kwame for the
// route, so the answer lands in the chat with its map.
import React, { useCallback, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View, type ViewToken } from "react-native";
import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import { Icon } from "@/components/icons/Icon";
import { PoiCategoryGlyph } from "@/components/icons/NavigoIcons";
import { poiCategoryMeta } from "@/components/icons/poiCategories";
import { PressableScale } from "@/components/ui/PressableScale";
import { poiPhotoUrl } from "@/services/poi";
import type { KwameCard, KwamePlace } from "@/services/kwame";
import { KwameMap } from "../map/KwameMap";
import { sceneFor } from "../map/scene";
import { distanceLabel, GREEN, ORANGE, RED, type KwamePalette } from "../theme";

type PlacesCardData = Extract<KwameCard, { type: "places" }>;

const AMBER = "#F59E0B";

export const placeColor = (category: string | null) => (category ? poiCategoryMeta(category).color : ORANGE);

export function placePhoto(p: Pick<KwamePlace, "photo">, width = 480): string | null {
  if (p.photo?.url) return p.photo.url;
  if (p.photo?.name) return poiPhotoUrl(p.photo.name, width);
  return null;
}

export function placeKindLabel(p: Pick<KwamePlace, "kind" | "category">): string | null {
  if (p.kind) return p.kind.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
  return p.category ? poiCategoryMeta(p.category).label : null;
}

export function PlacesCard({ card, C, width, live, onActivate, onExpand, onTouching, onOpenPlace, onAsk }: {
  card: PlacesCardData;
  C: KwamePalette;
  width: number;
  live: boolean;
  onActivate?: () => void;
  onExpand?: () => void;
  onTouching?: (t: boolean) => void;
  onOpenPlace: (place: KwamePlace) => void;
  onAsk: (text: string) => void;
}) {
  const [selected, setSelected] = useState(0);
  const list = useRef<FlatList<KwamePlace>>(null);
  const scene = useMemo(() => sceneFor(card, 0, placeColor), [card]);
  const tileW = Math.min(250, width - 64);

  const onViewable = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const first = viewableItems.find((v) => v.isViewable);
    if (first?.index != null) setSelected(first.index);
  }).current;

  const goTo = useCallback((i: number) => {
    Haptics.selectionAsync();
    setSelected(i);
    list.current?.scrollToIndex({ index: i, animated: true, viewPosition: 0.5 });
  }, []);

  if (!card.items.length) return null;
  const near = card.center?.name;

  return (
    <View style={[s.card, { backgroundColor: C.card, borderColor: C.line }]}>
      <View style={s.head}>
        <View style={[s.headIcon, { backgroundColor: C.tint }]}>
          <Icon name="location" size={16} color={ORANGE} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[s.title, { color: C.text }]} numberOfLines={1}>{card.query ? card.query.replace(/^\w/, (c) => c.toUpperCase()) : "Places"}</Text>
          <Text style={[s.sub, { color: C.sub }]} numberOfLines={1}>
            {card.items.length} place{card.items.length > 1 ? "s" : ""}{near ? ` near ${near}` : ""}
          </Text>
        </View>
      </View>

      {scene && (
        <View style={s.mapWrap}>
          <KwameMap
            scene={scene}
            live={live}
            width={width - 20}
            height={172}
            dark={C.dark}
            selectedPin={selected}
            onPressPin={goTo}
            onActivate={onActivate}
            onExpand={onExpand}
            onTouching={onTouching}
            showUser
          />
        </View>
      )}

      <FlatList
        ref={list}
        horizontal
        data={card.items}
        keyExtractor={(p) => p.id}
        showsHorizontalScrollIndicator={false}
        snapToInterval={tileW + 10}
        decelerationRate="fast"
        contentContainerStyle={{ paddingHorizontal: 10, gap: 10 }}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
        getItemLayout={(_, i) => ({ length: tileW + 10, offset: 10 + i * (tileW + 10), index: i })}
        onScrollToIndexFailed={() => {}}
        renderItem={({ item, index }) => (
          <PlaceTile
            place={item}
            n={index + 1}
            on={index === selected}
            width={tileW}
            C={C}
            onPress={() => onOpenPlace(item)}
            onDirections={() => onAsk(`Take me to ${item.name}`)}
          />
        )}
      />
    </View>
  );
}

export function PlaceTile({ place, n, on, width, C, onPress, onDirections }: {
  place: KwamePlace; n: number; on: boolean; width: number; C: KwamePalette; onPress: () => void; onDirections: () => void;
}) {
  const photo = placePhoto(place);
  const color = placeColor(place.category);
  const kind = placeKindLabel(place);
  const dist = distanceLabel(place.distance_m);
  const [broken, setBroken] = useState(false);
  return (
    <Pressable
      onPress={() => { Haptics.selectionAsync(); onPress(); }}
      style={[s.tile, { width, backgroundColor: C.raised, borderColor: on ? color : "transparent" }]}
      accessibilityRole="button"
      accessibilityLabel={`${n}. ${place.name}${kind ? `, ${kind}` : ""}${dist ? `, ${dist} away` : ""}. Opens details`}
    >
      <View style={s.photo}>
        {photo && !broken ? (
          <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} contentFit="cover" transition={160} onError={() => setBroken(true)} recyclingKey={place.id} />
        ) : (
          <View style={[StyleSheet.absoluteFill, s.photoEmpty, { backgroundColor: `${color}22` }]}>
            <View style={[s.glyph, { backgroundColor: color }]}>
              <PoiCategoryGlyph category={place.category ?? "services"} size={22} color="#FFFFFF" />
            </View>
          </View>
        )}
        <View style={[s.num, { backgroundColor: color }]}>
          <Text style={s.numText}>{n}</Text>
        </View>
        {place.source === "navigo" && (
          <View style={s.ours}>
            <Icon name="checkmark-circle" size={11} color={ORANGE} />
            <Text style={s.oursText}>Navigo</Text>
          </View>
        )}
      </View>
      <View style={s.body}>
        <Text style={[s.name, { color: C.text }]} numberOfLines={1}>{place.name}</Text>
        <Text style={[s.meta, { color: C.sub }]} numberOfLines={1}>{[kind, dist].filter(Boolean).join(" · ") || place.address || " "}</Text>
        <View style={s.facts}>
          {place.rating && place.rating.count > 0 && (
            <View style={s.fact}>
              <Icon name="star" size={12} color={AMBER} />
              <Text style={[s.factText, { color: C.text }]}>{place.rating.avg.toFixed(1)}</Text>
              <Text style={[s.factSub, { color: C.faint }]}>({place.rating.count.toLocaleString()})</Text>
            </View>
          )}
          {place.open_now != null && (
            <Text style={[s.factText, { color: place.open_now ? GREEN : RED }]}>{place.open_now ? "Open" : "Closed"}</Text>
          )}
        </View>
        <View style={s.tileActions}>
          <PressableScale onPress={() => { Haptics.selectionAsync(); onDirections(); }} containerStyle={{ flex: 1 }} style={[s.go, { backgroundColor: ORANGE }]} accessibilityRole="button" accessibilityLabel={`Directions to ${place.name}`}>
            <Icon name="navigate" size={13} color="#FFFFFF" />
            <Text style={s.goText}>Directions</Text>
          </PressableScale>
          <PressableScale onPress={onPress} style={[s.more, { backgroundColor: C.card }]} accessibilityRole="button" accessibilityLabel={`More about ${place.name}`}>
            <Icon name="information-circle-outline" size={16} color={C.text} />
          </PressableScale>
        </View>
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, paddingVertical: 10, gap: 10, overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12 },
  headIcon: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 15, fontWeight: "800" },
  sub: { fontSize: 12.5, marginTop: 1 },
  mapWrap: { paddingHorizontal: 10 },
  tile: { borderRadius: 16, borderWidth: 2, overflow: "hidden" },
  photo: { height: 112, overflow: "hidden" },
  photoEmpty: { alignItems: "center", justifyContent: "center" },
  glyph: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  num: { position: "absolute", top: 8, left: 8, minWidth: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center", paddingHorizontal: 5, borderWidth: 2, borderColor: "#FFFFFF" },
  numText: { color: "#FFFFFF", fontSize: 11.5, fontWeight: "900" },
  ours: { position: "absolute", top: 8, right: 8, flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: "rgba(255,255,255,0.94)", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8 },
  oursText: { fontSize: 10.5, fontWeight: "800", color: "#111827" },
  body: { padding: 10, gap: 3 },
  name: { fontSize: 14.5, fontWeight: "800" },
  meta: { fontSize: 12.5 },
  facts: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 18 },
  fact: { flexDirection: "row", alignItems: "center", gap: 3 },
  factText: { fontSize: 12.5, fontWeight: "700" },
  factSub: { fontSize: 11.5 },
  tileActions: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 },
  go: { height: 34, borderRadius: 17, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5 },
  goText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  more: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
});
