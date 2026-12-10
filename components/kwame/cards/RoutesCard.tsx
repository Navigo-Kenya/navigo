// components/kwame/cards/RoutesCard.tsx
//
// Routes Kwame found: the map with the chosen option's lines (the others
// greyed out under it, tap one to choose it), the options side by side, the
// steps a tap away, then Start (the app's navigation) or Share.
import React, { useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { Icon, type IconName } from "@/components/icons/Icon";
import { PressableScale } from "@/components/ui/PressableScale";
import { useJourneyStore } from "@/store/journeyStore";
import { journeyLink, shareLink } from "@/utils/shareLinks";
import type { KwameCard, KwameJourney, KwameSegment } from "@/services/kwame";
import { KwameMap } from "../map/KwameMap";
import { isRide, journeyScene, segmentColor } from "../map/scene";
import { clockLabel, distanceLabel, minutesLabel, ORANGE, type KwamePalette } from "../theme";

type RoutesCardData = Extract<KwameCard, { type: "routes" }>;

const MODE_ICON: Record<string, IconName> = {
  WALK: "walk", BUS: "bus", RAIL: "train", TRAM: "train", SUBWAY: "subway", FERRY: "boat", CAR: "car", MOTORBIKE: "bicycle", BICYCLE: "bicycle",
};

export function legVerb(seg: KwameSegment): string {
  const mode = String(seg.mode ?? "").toUpperCase();
  const line = seg.route_name ? ` ${seg.route_name}` : "";
  switch (mode) {
    case "WALK": return "Walk";
    case "CAR": return "Drive";
    case "MOTORBIKE": return "Ride a boda";
    case "BICYCLE": return "Cycle";
    case "RAIL": return `Take the${line} train`;
    case "TRAM": return `Take the${line} tram`;
    case "FERRY": return `Take the${line} ferry`;
    default: return seg.route_type === 3 || mode === "BUS" ? `Board the${line} matatu` : `Board the${line}`;
  }
}

function fareText(j: KwameJourney): string | null {
  const f = j.fare;
  if (f && (f.min != null || f.max != null)) {
    const lo = Math.round(f.min ?? f.max ?? 0);
    const hi = Math.round(f.max ?? lo);
    return lo === hi ? `KSh ${lo}` : `KSh ${lo}–${hi}`;
  }
  let lo = 0;
  let hi = 0;
  let any = false;
  for (const s of j.segments ?? []) {
    const v = s.fare?.min ?? s.fare?.amount;
    if (v != null) {
      lo += v;
      hi += s.fare?.max ?? v;
      any = true;
    }
  }
  if (!any) return null;
  return Math.round(lo) === Math.round(hi) ? `KSh ${Math.round(lo)}` : `KSh ${Math.round(lo)}–${Math.round(hi)}`;
}

/** Hands a journey to the app's navigation (the map screen takes it from there). */
export function useStartJourney() {
  const router = useRouter();
  const setJourney = useJourneyStore((s) => s.setJourney);
  return (card: RoutesCardData, j: KwameJourney) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const segs = j.segments ?? [];
    const from = segs[0]?.from ?? card.from;
    const to = segs[segs.length - 1]?.to ?? card.to;
    setJourney(
      { _type: "location", id: card.from.id ?? card.from.name, name: card.from.name, lat: from.lat, lng: from.lng } as any,
      { _type: "location", id: card.to.id ?? card.to.name, name: card.to.name, lat: to.lat, lng: to.lng } as any,
      j as any,
    );
    router.dismissTo("/(tabs)/map" as any);
  };
}

export async function shareJourney(card: RoutesCardData) {
  const url = await journeyLink(card.from, card.to, card.mode);
  await shareLink(`From ${card.from.name} to ${card.to.name} on Navigo`, url);
}

export function RoutesCard({ card, C, width, live, full, onActivate, onExpand, onTouching }: {
  card: RoutesCardData;
  C: KwamePalette;
  width: number;
  live: boolean;
  /** Inside the full-screen map: no map here (it's behind), only the options. */
  full?: boolean;
  onActivate?: () => void;
  onExpand?: () => void;
  onTouching?: (t: boolean) => void;
}) {
  const startJourney = useStartJourney();
  const [chosen, setChosen] = useState(0);
  const [steps, setSteps] = useState(false);
  const scene = useMemo(() => journeyScene(card.journeys, chosen, card.from, card.to), [card, chosen]);
  const j = card.journeys[chosen];
  if (!j) return null;

  const choose = (i: number) => {
    if (i === chosen) return;
    Haptics.selectionAsync();
    setChosen(i);
  };

  const start = () => startJourney(card, j);
  const share = () => shareJourney(card);

  return (
    <View style={[s.card, !full && { backgroundColor: C.card, borderColor: C.line }]}>
      {!full && (
        <View style={s.head}>
          <View style={[s.headIcon, { backgroundColor: C.tint }]}>
            <Icon name={MODE_ICON[card.mode === "transit" ? "BUS" : card.mode.toUpperCase()] ?? "navigate"} size={16} color={ORANGE} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[s.title, { color: C.text }]} numberOfLines={1}>To {card.to.name}</Text>
            <Text style={[s.sub, { color: C.sub }]} numberOfLines={1}>From {card.from.name} · {card.journeys.length} option{card.journeys.length > 1 ? "s" : ""}</Text>
          </View>
        </View>
      )}

      {!full && (
        <View style={s.mapWrap}>
          <KwameMap
            scene={scene}
            live={live}
            width={width - 20}
            height={196}
            dark={C.dark}
            onPressOther={choose}
            onActivate={onActivate}
            onExpand={onExpand}
            onTouching={onTouching}
            showUser
          />
        </View>
      )}

      <FlatList
        horizontal
        data={card.journeys}
        keyExtractor={(_, i) => String(i)}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 10, gap: 8 }}
        renderItem={({ item, index }) => (
          <OptionPill journey={item} on={index === chosen} C={C} onPress={() => choose(index)} />
        )}
      />

      {steps && <Steps journey={j} C={C} />}

      <View style={s.actions}>
        <PressableScale onPress={start} containerStyle={{ flex: 1 }} style={[s.primary, { backgroundColor: ORANGE }]} accessibilityRole="button" accessibilityLabel="Start this route">
          <Icon name="navigate" size={15} color="#FFFFFF" />
          <Text style={s.primaryText}>Start</Text>
        </PressableScale>
        <PressableScale onPress={() => { Haptics.selectionAsync(); setSteps((v) => !v); }} style={[s.secondary, { backgroundColor: C.raised }]} accessibilityRole="button">
          <Icon name={steps ? "chevron-up" : "list"} size={15} color={C.text} />
          <Text style={[s.secondaryText, { color: C.text }]}>{steps ? "Hide steps" : "Steps"}</Text>
        </PressableScale>
        <PressableScale onPress={share} style={[s.round, { backgroundColor: C.raised }]} accessibilityRole="button" accessibilityLabel="Share this trip">
          <Icon name="share-outline" size={16} color={C.text} />
        </PressableScale>
      </View>
    </View>
  );
}

export function OptionPill({ journey, on, C, onPress }: { journey: KwameJourney; on: boolean; C: KwamePalette; onPress: () => void }) {
  const segs = journey.segments ?? [];
  const dep = clockLabel(journey.departure_time ?? segs[0]?.start_time);
  const arr = clockLabel(journey.arrival_time ?? segs[segs.length - 1]?.end_time);
  const fare = fareText(journey);
  const walk = distanceLabel(journey.total_walk_distance);
  return (
    <Pressable
      onPress={onPress}
      style={[s.pill, { borderColor: on ? ORANGE : C.line, backgroundColor: on ? C.tint : C.raised }]}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={`${minutesLabel(journey.total_duration)}${journey.summary ? `, ${journey.summary}` : ""}`}
    >
      <View style={s.pillTop}>
        <Text style={[s.dur, { color: C.text }]}>{minutesLabel(journey.total_duration)}</Text>
        {!!journey.route_badge && (
          <View style={[s.badge, { backgroundColor: on ? ORANGE : C.line }]}>
            <Text style={[s.badgeText, { color: on ? "#FFFFFF" : C.sub }]} numberOfLines={1}>{journey.route_badge}</Text>
          </View>
        )}
      </View>
      {!!(dep && arr) && <Text style={[s.times, { color: C.sub }]}>{dep} – {arr}</Text>}
      <View style={s.chain}>
        {segs.map((seg, i) => (
          <React.Fragment key={i}>
            {i > 0 && <Icon name="chevron-forward" size={10} color={C.faint} />}
            {isRide(seg) ? (
              <View style={[s.lineChip, { backgroundColor: segmentColor(seg) }]}>
                <Icon name={MODE_ICON[String(seg.mode).toUpperCase()] ?? "bus"} size={11} color="#FFFFFF" />
                {!!seg.route_name && <Text style={s.lineText} numberOfLines={1}>{seg.route_name}</Text>}
              </View>
            ) : (
              <Icon name="walk" size={14} color={C.sub} />
            )}
          </React.Fragment>
        ))}
      </View>
      <Text style={[s.meta, { color: C.sub }]} numberOfLines={1}>
        {[walk ? `${walk} walk` : null, journey.transfer_count ? `${journey.transfer_count} change${journey.transfer_count > 1 ? "s" : ""}` : null, fare].filter(Boolean).join(" · ")}
      </Text>
    </Pressable>
  );
}

function Steps({ journey, C }: { journey: KwameJourney; C: KwamePalette }) {
  const segs = journey.segments ?? [];
  return (
    <View style={s.steps}>
      {segs.map((seg, i) => {
        const ride = isRide(seg);
        const color = segmentColor(seg);
        const mins = seg.duration ? minutesLabel(seg.duration) : null;
        const dist = distanceLabel(seg.distance);
        const to = seg.to?.name;
        const from = seg.from?.name;
        const title = ride ? `${legVerb(seg)}${from ? ` at ${from}` : ""}` : `Walk${dist ? ` ${dist}` : ""}${to ? ` to ${to}` : ""}`;
        const detail = ride
          ? [seg.headsign ? `towards ${seg.headsign}` : null, seg.stop_count ? `${seg.stop_count} stop${seg.stop_count > 1 ? "s" : ""}` : null, to ? `get off at ${to}` : null].filter(Boolean).join(" · ")
          : mins;
        return (
          <View key={i} style={s.step}>
            <View style={s.rail}>
              <View style={[s.node, { borderColor: ride ? color : C.faint }]} />
              {i < segs.length - 1 && <View style={[s.bar, ride ? { backgroundColor: color } : { borderColor: C.faint, borderLeftWidth: 2, borderStyle: "dotted" }]} />}
            </View>
            <View style={{ flex: 1, paddingBottom: 12 }}>
              <Text style={[s.stepTitle, { color: C.text }]}>{title}</Text>
              {!!detail && <Text style={[s.stepSub, { color: C.sub }]}>{detail}{ride && mins ? ` · ${mins}` : ""}</Text>}
            </View>
          </View>
        );
      })}
      <View style={s.step}>
        <View style={s.rail}><Icon name="flag" size={13} color={ORANGE} /></View>
        <Text style={[s.stepTitle, { color: C.text }]}>{segs[segs.length - 1]?.to?.name ?? "Arrive"}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, paddingVertical: 10, gap: 10, overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12 },
  headIcon: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 15, fontWeight: "800" },
  sub: { fontSize: 12.5, marginTop: 1 },
  mapWrap: { paddingHorizontal: 10 },
  pill: { width: 196, borderRadius: 14, borderWidth: 1.5, padding: 10, gap: 4 },
  pillTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  dur: { fontSize: 17, fontWeight: "800" },
  badge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, maxWidth: 96 },
  badgeText: { fontSize: 10.5, fontWeight: "800" },
  times: { fontSize: 12, fontWeight: "600" },
  chain: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 4, marginTop: 2 },
  lineChip: { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, maxWidth: 90 },
  lineText: { color: "#FFFFFF", fontSize: 11, fontWeight: "800" },
  meta: { fontSize: 11.5, marginTop: 2 },
  steps: { paddingHorizontal: 14, paddingTop: 4 },
  step: { flexDirection: "row", gap: 10 },
  rail: { width: 16, alignItems: "center" },
  node: { width: 12, height: 12, borderRadius: 6, borderWidth: 3, backgroundColor: "#FFFFFF", marginTop: 3 },
  bar: { flex: 1, width: 3, marginVertical: 2, borderRadius: 2 },
  stepTitle: { fontSize: 14, fontWeight: "700" },
  stepSub: { fontSize: 12.5, marginTop: 2 },
  actions: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10 },
  primary: { flex: 1, height: 42, borderRadius: 21, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  primaryText: { color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  secondary: { height: 42, paddingHorizontal: 14, borderRadius: 21, flexDirection: "row", alignItems: "center", gap: 6 },
  secondaryText: { fontSize: 14, fontWeight: "700" },
  round: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
});
