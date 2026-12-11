// app/journey-complete.tsx
//
// The trip's summary, as ride apps end a trip: arrived, or ended by the rider
// on the way. Where and when (start → end, how long against the plan, how
// far), the way they went on a map, the journey as it went (walk → 46 →
// walk), then a rating; once rated, what was paid and what stood out. One tap
// sends it, to the feedback and to the trip in "My trips".
//
// Safe by construction: it reads a snapshot taken at arrival
// (store/postJourneyStore, utils/journeySummary), never the live journey,
// which is cleared underneath it. Every way out (Send, close, Android back)
// goes through one guarded close; with no snapshot it goes straight back to
// the map. The fare is a stepper, so there's no keyboard to fight.
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, Image, ScrollView, StyleSheet, Text, View, useColorScheme, useWindowDimensions } from "react-native";
import Animated, {
  FadeIn,
  FadeInDown,
  ZoomIn,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, type IconName } from "@/components/icons/Icon";
import { PressableScale } from "@/components/ui/PressableScale";
import { FeedbackService } from "@/services/feedback";
import { maybeAskForReview } from "@/services/storeReview";
import { TripsService } from "@/services/trips";
import { tripMapUrl } from "@/utils/staticMap";
import { usePostJourneyStore } from "@/store/postJourneyStore";
import type { FinishedJourney, FinishedLeg } from "@/utils/journeySummary";

const ORANGE = "#FF6F00";
const GREEN = "#16A34A";
const STAR_WORDS = ["", "Terrible", "Poor", "Okay", "Good", "Excellent"];
const FARE_STEP = 10;

type Tag = { id: string; label: string; icon: IconName };
const RIDE_GOOD: Tag[] = [
  { id: "on_time", label: "On time", icon: "time-outline" },
  { id: "safe", label: "Safe driver", icon: "shield-checkmark-outline" },
  { id: "clean", label: "Clean", icon: "sparkles-outline" },
  { id: "value", label: "Fair fare", icon: "pricetag-outline" },
  { id: "helpful", label: "Helpful conductor", icon: "person-outline" },
  { id: "comfortable", label: "Comfortable", icon: "happy-outline" },
];
const RIDE_BAD: Tag[] = [
  { id: "late", label: "Long wait", icon: "hourglass-outline" },
  { id: "crowded", label: "Crowded", icon: "people-outline" },
  { id: "unsafe", label: "Reckless driving", icon: "warning-outline" },
  { id: "overcharge", label: "Overcharged", icon: "cash-outline" },
  { id: "loud", label: "Loud music", icon: "volume-high-outline" },
  { id: "dirty", label: "Dirty", icon: "trash-outline" },
  { id: "rude", label: "Rude crew", icon: "sad-outline" },
  { id: "wrong_route", label: "Changed route", icon: "git-branch-outline" },
];
const WALK_GOOD: Tag[] = [
  { id: "clear_directions", label: "Easy to follow", icon: "navigate-outline" },
  { id: "felt_safe", label: "Felt safe", icon: "shield-checkmark-outline" },
];
const WALK_BAD: Tag[] = [
  { id: "directions_off", label: "Directions were off", icon: "navigate-outline" },
  { id: "took_longer", label: "Took longer", icon: "hourglass-outline" },
  { id: "felt_unsafe", label: "Felt unsafe", icon: "warning-outline" },
];

const MODE_ICON: Record<FinishedLeg["mode"], IconName> = {
  WALK: "walk", BUS: "bus", BRT: "bus", TRAM: "train", SUBWAY: "subway", RAIL: "train",
  FERRY: "boat", BICYCLE: "bicycle", CAR: "car", MOTORBIKE: "bicycle",
};

function palette(dark: boolean) {
  return {
    bg: dark ? "#0F0F0F" : "#FFFFFF",
    card: dark ? "#1C1C1E" : "#F6F7F8",
    text: dark ? "#FFFFFF" : "#111827",
    sub: dark ? "rgba(235,235,245,0.62)" : "#6B7280",
    faint: dark ? "rgba(235,235,245,0.35)" : "#9CA3AF",
    line: dark ? "#2C2C2E" : "#E5E7EB",
    chip: dark ? "#2C2C2E" : "#F2F2F7",
    chipOn: dark ? "rgba(255,111,0,0.18)" : "#FFF3E0",
  };
}
type Palette = ReturnType<typeof palette>;

const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const km = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 10_000 ? 1 : 0)} km`);

export default function JourneyComplete() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const dark = useColorScheme() === "dark";
  const C = palette(dark);

  // The snapshot, read once: the store is cleared on the way out.
  const [f] = useState<FinishedJourney | null>(() => usePostJourneyStore.getState().finished);
  const [rating, setRating] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [fare, setFare] = useState<number>(() => f?.fare?.amount ?? 50);
  const [fareTouched, setFareTouched] = useState(false);
  const [thanks, setThanks] = useState(false);

  const closing = useRef(false);
  const sent = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const close = useCallback((how: "sent" | "skipped") => {
    if (closing.current) return;
    closing.current = true;
    if (how === "skipped" && f) {
      FeedbackService.submit({ status: "dismissed", to_name: f.toName, route_summary: f.summary }).catch(() => {});
    }
    usePostJourneyStore.getState().setFinished(null);
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/map");
    // Back on the map, maybe the store's own review dialog (services/storeReview).
    if (f) setTimeout(() => { maybeAskForReview("journey").catch(() => {}); }, 900);
  }, [f, router]);

  // Nothing to show (opened without an arrival): back to the map.
  useEffect(() => {
    if (!f) close("skipped");
  }, [f, close]);

  // Android's back button is "close".
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      close(sent.current ? "sent" : "skipped");
      return true;
    });
    return () => sub.remove();
  }, [close]);

  const send = useCallback(() => {
    if (!f || sent.current) return;
    sent.current = true;
    const estimate = f.fare?.amount ?? null;
    const paid = fareTouched ? fare : null;
    FeedbackService.submit({
      status: "submitted",
      rating: rating || null,
      fare_choice: paid !== null && estimate !== null ? (paid === estimate ? "matched" : paid > estimate ? "more" : "less") : null,
      custom_fare: paid !== null && paid !== estimate ? paid : null,
      estimated_fare: estimate,
      currency: f.fare?.currency ?? "KES",
      tags: tags.length ? tags : undefined,
      to_name: f.toName,
      route_summary: f.summary,
    }).catch(() => {}); // never holds the screen up
    if (f.trip) {
      TripsService.rateJustFinished(f.trip.client_id, { rating: rating || null, ...(paid !== null ? { fare_amount: paid } : {}) }).catch(() => {});
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setThanks(true);
    timers.current.push(setTimeout(() => close("sent"), 1400));
  }, [f, rating, tags, fare, fareTouched, close]);

  if (!f) return <View style={{ flex: 1, backgroundColor: C.bg }} />;

  const rated = rating > 0;
  const ended = f.status === "ended";
  const took = f.minutes
    ? `${f.minutes} min${f.plannedMinutes && Math.abs(f.minutes - f.plannedMinutes) >= 2 ? ` (planned ${f.plannedMinutes})` : ""}`
    : null;
  const span = f.startedAt ? `${clock(f.startedAt)} → ${clock(f.arrivedAt)}` : clock(f.arrivedAt);
  const far = f.travelledM ?? f.distanceM;
  const tagSet = f.transit ? (rating >= 4 ? RIDE_GOOD : RIDE_BAD) : (rating >= 4 ? WALK_GOOD : WALK_BAD);
  const meta = [span, took, far ? km(far) : null].filter(Boolean).join("  ·  ");

  if (thanks) {
    return (
      <View style={[st.fill, st.center, { backgroundColor: C.bg, paddingHorizontal: 32 }]}>
        <Animated.View entering={ZoomIn.springify().damping(14)} style={[st.bigCheck, { backgroundColor: "rgba(22,163,74,0.12)" }]}>
          <Icon name="checkmark" size={44} color={GREEN} />
        </Animated.View>
        <Animated.Text entering={FadeInDown.delay(120).duration(260)} style={[st.thanksTitle, { color: C.text }]}>
          Thank you
        </Animated.Text>
        <Animated.Text entering={FadeInDown.delay(180).duration(260)} style={[st.thanksSub, { color: C.sub }]}>
          {f.transit ? "What you tell us keeps fares and times right for the next rider." : "It helps us give better directions."}
        </Animated.Text>
      </View>
    );
  }

  return (
    <View style={[st.fill, { backgroundColor: C.bg }]}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + 6, paddingBottom: insets.bottom + 110, paddingHorizontal: 20 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={st.topBar}>
          <PressableScale
            onPress={() => close("skipped")}
            accessibilityRole="button"
            accessibilityLabel="Close"
            hitSlop={12}
            style={[st.closeBtn, { backgroundColor: C.chip }]}
          >
            <Icon name="close" size={20} color={C.text} />
          </PressableScale>
        </View>

        {/* Arrival */}
        <Animated.View entering={FadeInDown.duration(320)} style={st.hero}>
          <Animated.View entering={ZoomIn.delay(80).springify().damping(12)} style={[st.check, { backgroundColor: ended ? "rgba(255,111,0,0.12)" : "rgba(22,163,74,0.12)" }]}>
            <Icon name={ended ? "flag" : "checkmark"} size={30} color={ended ? ORANGE : GREEN} />
          </Animated.View>
          <Text style={[st.kicker, { color: ended ? ORANGE : GREEN }]}>{ended ? "Trip ended" : "You've arrived"}</Text>
          <Text style={[st.dest, { color: C.text }]} numberOfLines={2}>{f.toName}</Text>
          {!!meta && <Text style={[st.meta, { color: C.sub }]}>{meta}</Text>}
        </Animated.View>

        {/* The way they went */}
        {f.path.length >= 2 && <TripMap path={f.path} dark={dark} C={C} />}

        {/* The journey as it went */}
        {f.legs.length > 0 && (
          <Animated.View entering={FadeInDown.delay(90).duration(320)} style={[st.card, { backgroundColor: C.card }]}>
            <View style={st.legs}>
              {f.legs.map((l, i) => (
                <View key={i} style={st.legWrap}>
                  {i > 0 && <Icon name="chevron-forward" size={14} color={C.faint} />}
                  <LegPill leg={l} C={C} />
                </View>
              ))}
            </View>
            {f.fare && (
              <Text style={[st.fareNote, { color: C.sub }]}>
                Fare estimate <Text style={{ color: C.text, fontWeight: "700" }}>{f.fare.currency} {f.fare.amount}</Text>
              </Text>
            )}
          </Animated.View>
        )}

        {/* Rating */}
        <Animated.View entering={FadeInDown.delay(160).duration(320)} style={st.section}>
          <Text style={[st.question, { color: C.text }]}>{f.transit ? "How was the ride?" : "How was the trip?"}</Text>
          <View style={st.stars} accessibilityRole="radiogroup" accessibilityLabel="Rating">
            {[1, 2, 3, 4, 5].map((n) => (
              <Star
                key={n}
                n={n}
                on={n <= rating}
                selected={n === rating}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  if ((n >= 4) !== (rating >= 4)) setTags([]); // the tags change with the mood
                  setRating(n);
                }}
              />
            ))}
          </View>
          <Text style={[st.starWord, { color: rated ? ORANGE : "transparent" }]}>{STAR_WORDS[rating] || " "}</Text>
        </Animated.View>

        {rated && (
          <Animated.View entering={FadeInDown.duration(280)}>
            {f.transit && (
              <View style={[st.card, { backgroundColor: C.card }]}>
                <Text style={[st.label, { color: C.sub }]}>What did you pay?</Text>
                <View style={st.fareRow}>
                  <StepButton icon="remove" C={C} disabled={fare <= FARE_STEP} label="Less"
                    onPress={() => { setFare((v) => Math.max(FARE_STEP, v - FARE_STEP)); setFareTouched(true); }} />
                  <Text style={[st.fareValue, { color: C.text }]} accessibilityLiveRegion="polite">
                    {f.fare?.currency ?? "KES"} {fare}
                  </Text>
                  <StepButton icon="add" C={C} disabled={fare >= 5000} label="More"
                    onPress={() => { setFare((v) => Math.min(5000, v + FARE_STEP)); setFareTouched(true); }} />
                </View>
                {f.fare && !fareTouched ? (
                  <PressableScale onPress={() => setFareTouched(true)} style={[st.thatsRight, { borderColor: C.line }]}>
                    <Text style={[st.thatsRightText, { color: C.text }]}>That&apos;s what I paid</Text>
                  </PressableScale>
                ) : (
                  <Text style={[st.fareHint, { color: C.sub }]}>
                    {fareTouched
                      ? f.fare && fare !== f.fare.amount
                        ? `${Math.abs(fare - f.fare.amount)} ${fare > f.fare.amount ? "more" : "less"} than we estimated`
                        : "Thanks, noted"
                      : "Tap − or + to set what you paid"}
                  </Text>
                )}
              </View>
            )}

            <View style={st.section}>
              <Text style={[st.label, { color: C.sub }]}>{rating >= 4 ? "What went well?" : "What went wrong?"}</Text>
              <View style={st.tags}>
                {tagSet.map((t) => {
                  const on = tags.includes(t.id);
                  return (
                    <PressableScale
                      key={t.id}
                      onPress={() => setTags((p) => (on ? p.filter((x) => x !== t.id) : [...p, t.id]))}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      style={[st.tag, { backgroundColor: on ? C.chipOn : C.chip, borderColor: on ? ORANGE : "transparent" }]}
                    >
                      <Icon name={t.icon} size={14} color={on ? ORANGE : C.sub} />
                      <Text style={[st.tagText, { color: on ? ORANGE : C.text }]}>{t.label}</Text>
                    </PressableScale>
                  );
                })}
              </View>
            </View>
          </Animated.View>
        )}
      </ScrollView>

      {/* One button, always in reach */}
      <Animated.View
        entering={FadeIn.delay(200)}
        style={[st.bottom, { backgroundColor: C.bg, borderTopColor: C.line, paddingBottom: Math.max(insets.bottom, 14) }]}
      >
        <PressableScale
          onPress={rated ? send : () => close("skipped")}
          accessibilityRole="button"
          style={[st.primary, { backgroundColor: rated ? ORANGE : C.chip }]}
        >
          <Text style={[st.primaryText, { color: rated ? "#FFFFFF" : C.text }]}>{rated ? "Send" : "Done"}</Text>
        </PressableScale>
      </Animated.View>
    </View>
  );
}

/** The way the rider went, on a small map (a static image: nothing live to load). */
function TripMap({ path, dark, C }: { path: [number, number][]; dark: boolean; C: Palette }) {
  const { width } = useWindowDimensions();
  const w = Math.max(200, width - 40);
  const h = Math.round(w * 0.5);
  const uri = tripMapUrl(path, { width: w, height: h, dark });
  if (!uri) return null;
  return (
    <Animated.View entering={FadeInDown.delay(60).duration(320)} style={[st.mapWrap, { backgroundColor: C.card, height: h }]}>
      <Image source={{ uri }} style={{ width: w, height: h }} accessibilityLabel="The way you went" />
    </Animated.View>
  );
}

function LegPill({ leg, C }: { leg: FinishedLeg; C: Palette }) {
  const ride = !!leg.line || !["WALK", "BICYCLE", "CAR", "MOTORBIKE"].includes(leg.mode);
  return (
    <View style={st.leg}>
      {ride ? (
        <View style={[st.lineBadge, { backgroundColor: leg.color ?? "#2563EB" }]}>
          <Icon name={MODE_ICON[leg.mode] ?? "bus"} size={13} color="#FFFFFF" />
          {!!leg.line && <Text style={st.lineText} numberOfLines={1}>{leg.line}</Text>}
        </View>
      ) : (
        <Icon name={MODE_ICON[leg.mode] ?? "walk"} size={17} color={C.sub} />
      )}
      <Text style={[st.legMin, { color: C.sub }]}>{leg.minutes} min</Text>
    </View>
  );
}

function Star({ n, on, selected, onPress }: { n: number; on: boolean; selected: boolean; onPress: () => void }) {
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <PressableScale
      onPress={() => {
        scale.value = withSequence(withTiming(1.3, { duration: 90 }), withSpring(1, { damping: 9, stiffness: 220 }));
        onPress();
      }}
      pressedScale={0.9}
      hitSlop={6}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${n} ${n === 1 ? "star" : "stars"}, ${STAR_WORDS[n]}`}
    >
      <Animated.View style={style}>
        <Icon name={on ? "star" : "star-outline"} size={44} color={on ? ORANGE : "rgba(142,142,147,0.4)"} />
      </Animated.View>
    </PressableScale>
  );
}

function StepButton({ icon, onPress, disabled, label, C }: {
  icon: IconName; onPress: () => void; disabled: boolean; label: string; C: Palette;
}) {
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[st.step, { backgroundColor: C.bg, opacity: disabled ? 0.4 : 1 }]}
    >
      <Icon name={icon} size={22} color={C.text} />
    </PressableScale>
  );
}

const st = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  topBar: { flexDirection: "row", justifyContent: "flex-end", marginBottom: 4 },
  closeBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },

  hero: { alignItems: "center", paddingTop: 4, paddingBottom: 22, gap: 6 },
  check: { width: 60, height: 60, borderRadius: 30, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  kicker: { fontSize: 13, fontWeight: "700", letterSpacing: 0.4, textTransform: "uppercase" },
  dest: { fontSize: 26, fontWeight: "700", textAlign: "center", lineHeight: 32 },
  meta: { fontSize: 14, textAlign: "center" },

  card: { borderRadius: 18, padding: 16, marginBottom: 18, gap: 12 },
  mapWrap: { borderRadius: 18, overflow: "hidden", marginBottom: 14 },
  legs: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", rowGap: 10 },
  legWrap: { flexDirection: "row", alignItems: "center", gap: 6, marginRight: 6 },
  leg: { flexDirection: "row", alignItems: "center", gap: 6 },
  lineBadge: { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 7, paddingHorizontal: 7, paddingVertical: 3, maxWidth: 120 },
  lineText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  legMin: { fontSize: 13, fontWeight: "500" },
  fareNote: { fontSize: 13 },

  section: { marginBottom: 18, gap: 10 },
  question: { fontSize: 19, fontWeight: "700", textAlign: "center" },
  stars: { flexDirection: "row", justifyContent: "center", gap: 10, paddingVertical: 4 },
  starWord: { fontSize: 15, fontWeight: "600", textAlign: "center" },
  label: { fontSize: 12, fontWeight: "700", letterSpacing: 0.5, textTransform: "uppercase" },

  fareRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  step: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  fareValue: { fontSize: 26, fontWeight: "700", fontVariant: ["tabular-nums"] },
  fareHint: { fontSize: 13, textAlign: "center" },
  thatsRight: { alignSelf: "center", borderWidth: 1, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 },
  thatsRightText: { fontSize: 14, fontWeight: "600" },

  tags: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tag: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, borderWidth: 1.5, paddingHorizontal: 13, paddingVertical: 9 },
  tagText: { fontSize: 14, fontWeight: "500" },

  bottom: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  primary: { borderRadius: 16, paddingVertical: 16, alignItems: "center" },
  primaryText: { fontSize: 17, fontWeight: "700" },

  bigCheck: { width: 88, height: 88, borderRadius: 44, alignItems: "center", justifyContent: "center", marginBottom: 18 },
  thanksTitle: { fontSize: 24, fontWeight: "700", marginBottom: 8 },
  thanksSub: { fontSize: 15, textAlign: "center", lineHeight: 22 },
});
