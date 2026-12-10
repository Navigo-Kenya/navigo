// components/kwame/KwameMapModal.tsx
//
// A card's map, full screen, still inside Kwame: the routes with their
// options along the bottom (choose one, the map follows; Start hands it to
// navigation), the places with their carousel (swipe, the pin follows; tap
// for the place sheet), or the stops and spots. Close returns to the chat
// where it was.
import React, { useMemo, useRef, useState } from "react";
import { Dimensions, FlatList, Modal, StyleSheet, Text, View, type ViewToken } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { Icon } from "@/components/icons/Icon";
import { PressableScale } from "@/components/ui/PressableScale";
import type { KwameCard, KwamePlace } from "@/services/kwame";
import { KwameMap } from "./map/KwameMap";
import { sceneFor } from "./map/scene";
import { OptionPill, shareJourney, useStartJourney } from "./cards/RoutesCard";
import { PlaceTile, placeColor } from "./cards/PlacesCard";
import { KwamePlaceSheet } from "./KwamePlaceSheet";
import { ORANGE, type KwamePalette } from "./theme";

const { width: W, height: H } = Dimensions.get("window");

export function KwameMapModal({ card, C, onClose, onAsk }: {
  /** null hides it. */
  card: KwameCard | null;
  C: KwamePalette;
  onClose: () => void;
  onAsk: (text: string) => void;
}) {
  return (
    <Modal visible={!!card} animationType="slide" onRequestClose={onClose} statusBarTranslucent presentationStyle="fullScreen">
      {card ? <Full key={card.id} card={card} C={C} onClose={onClose} onAsk={onAsk} /> : null}
    </Modal>
  );
}

function Full({ card, C, onClose, onAsk }: { card: KwameCard; C: KwamePalette; onClose: () => void; onAsk: (t: string) => void }) {
  const insets = useSafeAreaInsets();
  // The place sheet opens inside this modal (iOS shows one modal at a time).
  const [place, setPlace] = useState<KwamePlace | null>(null);
  const startJourney = useStartJourney();
  const [chosen, setChosen] = useState(0);
  const [pin, setPin] = useState(0);
  const list = useRef<FlatList<KwamePlace>>(null);
  const scene = useMemo(() => sceneFor(card, chosen, placeColor), [card, chosen]);
  const tileW = Math.min(260, W - 72);
  const panel = card.type === "routes" ? 196 : card.type === "places" ? 250 : 0;

  const onViewable = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const first = viewableItems.find((v) => v.isViewable);
    if (first?.index != null) setPin(first.index);
  }).current;

  const title =
    card.type === "routes" ? `To ${card.to.name}` :
    card.type === "places" ? (card.query || "Places") :
    card.type === "stops" ? "Stops nearby" :
    card.type === "map" ? card.title : "";

  const close = () => { Haptics.selectionAsync(); onClose(); };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {scene && (
        <KwameMap
          scene={scene}
          live
          width={W}
          height={H}
          dark={C.dark}
          rounded={false}
          showUser
          bottomInset={panel + insets.bottom}
          selectedPin={card.type === "places" ? pin : null}
          onPressOther={(i) => { Haptics.selectionAsync(); setChosen(i); }}
          onPressPin={(i) => {
            Haptics.selectionAsync();
            if (card.type === "places") {
              setPin(i);
              list.current?.scrollToIndex({ index: i, animated: true, viewPosition: 0.5 });
            } else if (card.type === "stops" && card.items[i]) {
              onClose();
              onAsk(`Which matatus stop at ${card.items[i].name}?`);
            }
          }}
        />
      )}

      <View style={[s.top, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
        <PressableScale onPress={close} style={[s.round, { backgroundColor: C.card, shadowColor: C.shadow }]} accessibilityRole="button" accessibilityLabel="Back to the chat">
          <Icon name="chevron-down" size={20} color={C.text} />
        </PressableScale>
        {!!title && (
          <View style={[s.titlePill, { backgroundColor: C.card, shadowColor: C.shadow }]}>
            <Text style={[s.title, { color: C.text }]} numberOfLines={1}>{title}</Text>
          </View>
        )}
      </View>

      {card.type === "routes" && card.journeys[chosen] && (
        <View style={[s.panel, { backgroundColor: C.card, paddingBottom: insets.bottom + 12 }]}>
          <FlatList
            horizontal
            data={card.journeys}
            keyExtractor={(_, i) => String(i)}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 12, gap: 8 }}
            renderItem={({ item, index }) => (
              <OptionPill journey={item} on={index === chosen} C={C} onPress={() => { Haptics.selectionAsync(); setChosen(index); }} />
            )}
          />
          <View style={s.actions}>
            <PressableScale onPress={() => startJourney(card, card.journeys[chosen])} containerStyle={{ flex: 1 }} style={[s.primary, { backgroundColor: ORANGE }]} accessibilityRole="button">
              <Icon name="navigate" size={16} color="#FFFFFF" />
              <Text style={s.primaryText}>Start</Text>
            </PressableScale>
            <PressableScale onPress={() => shareJourney(card)} style={[s.round, { backgroundColor: C.raised }]} accessibilityRole="button" accessibilityLabel="Share this trip">
              <Icon name="share-outline" size={17} color={C.text} />
            </PressableScale>
          </View>
        </View>
      )}

      {card.type === "places" && (
        <View style={[s.carousel, { paddingBottom: insets.bottom + 12 }]} pointerEvents="box-none">
          <FlatList
            ref={list}
            horizontal
            data={card.items}
            keyExtractor={(p) => p.id}
            showsHorizontalScrollIndicator={false}
            snapToInterval={tileW + 10}
            decelerationRate="fast"
            contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}
            onViewableItemsChanged={onViewable}
            viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
            getItemLayout={(_, i) => ({ length: tileW + 10, offset: 16 + i * (tileW + 10), index: i })}
            onScrollToIndexFailed={() => {}}
            renderItem={({ item, index }) => (
              <View style={[s.tileShadow, { shadowColor: C.shadow }]}>
                <PlaceTile
                  place={item}
                  n={index + 1}
                  on={index === pin}
                  width={tileW}
                  C={{ ...C, raised: C.card }}
                  onPress={() => setPlace(item)}
                  onDirections={() => { onClose(); onAsk(`Take me to ${item.name}`); }}
                />
              </View>
            )}
          />
        </View>
      )}

      <KwamePlaceSheet place={place} C={C} onClose={() => setPlace(null)} onAsk={(t) => { onClose(); onAsk(t); }} />
    </View>
  );
}

const s = StyleSheet.create({
  top: { position: "absolute", left: 0, right: 0, top: 0, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14 },
  round: {
    width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center",
    shadowOpacity: 0.16, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 4,
  },
  titlePill: {
    flexShrink: 1, height: 44, borderRadius: 22, paddingHorizontal: 16, justifyContent: "center",
    shadowOpacity: 0.16, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 4,
  },
  title: { fontSize: 15, fontWeight: "800" },
  panel: { position: "absolute", left: 0, right: 0, bottom: 0, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingTop: 14, gap: 12 },
  actions: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12 },
  primary: { height: 48, borderRadius: 24, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  primaryText: { color: "#FFFFFF", fontSize: 16, fontWeight: "800" },
  carousel: { position: "absolute", left: 0, right: 0, bottom: 0 },
  tileShadow: { borderRadius: 16, shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 5 },
});
