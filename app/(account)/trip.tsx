// app/(account)/trip.tsx?id=
//
// One trip from My trips: the way the rider went on a map (kept 90 days),
// when and how long, the legs, what was paid and how it was. The rider can
// rate it, say what they paid, plan it again, forget the way, or delete it.
import { ScreenHeader } from "@/components/app/ScreenHeader";
import { Icon, type IconName } from "@/components/icons/Icon";
import { TripsService, type Trip } from "@/services/trips";
import { tripMapUrl } from "@/utils/staticMap";
import {
  dayHeading,
  formatDistance,
  formatMinutes,
  formatTime,
  modeIcon,
  modeLabel,
} from "@/utils/tripFormat";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const ORANGE = "#FF6F00";
const GREY = "#8E8E93";
const RED = "#EF4444";
const STAR = "#F59E0B";

function makeC(dark: boolean) {
  return {
    bg: dark ? "#0F0F0F" : "#F6F7F8",
    card: dark ? "#1C1C1E" : "#FFFFFF",
    text: dark ? "#FFFFFF" : "#1C1C1E",
    sub: dark ? GREY : "#6B7280",
    hairline: dark ? "#2C2C2E" : "#E5E7EB",
    pill: dark ? "#2C2C2E" : "#F3F4F6",
  };
}
type Palette = ReturnType<typeof makeC>;

const LEG_ICON: Record<string, IconName> = {
  WALK: "walk", BUS: "bus", BRT: "bus", TRAM: "train", SUBWAY: "subway", RAIL: "train",
  FERRY: "boat", BICYCLE: "bicycle", CAR: "car", MOTORBIKE: "motorbike", AIRPLANE: "airplane",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function shortDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export default function TripScreen() {
  const dark = useColorScheme() === "dark";
  const C = makeC(dark);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [trip, setTrip] = useState<Trip | null>(null);
  const [failed, setFailed] = useState(false);
  const [fareText, setFareText] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const t = await TripsService.get(Number(id));
      setTrip(t);
      setFareText(t.fare ? String(Math.round(t.fare.amount)) : "");
    } catch {
      setFailed(true);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const save = async (patch: { rating?: number | null; fare_amount?: number }) => {
    if (!trip) return;
    const before = trip;
    // Show it now; put it back if the server says no.
    setTrip({
      ...trip,
      ...(patch.rating !== undefined ? { rating: patch.rating } : {}),
      ...(patch.fare_amount !== undefined
        ? { fare: { amount: patch.fare_amount, currency: trip.fare?.currency ?? "KES", confirmed: true } }
        : {}),
    });
    try {
      setTrip(await TripsService.update(trip.id, patch));
    } catch {
      setTrip(before);
      Alert.alert("Couldn't save that", "Try again in a moment.");
    }
  };

  const saveFare = () => {
    const amount = Number(fareText.replace(/[^\d.]/g, ""));
    if (!trip || !Number.isFinite(amount) || amount <= 0) return;
    if (trip.fare?.confirmed && Math.round(trip.fare.amount) === Math.round(amount)) return;
    save({ fare_amount: Math.round(amount) });
  };

  const forgetWay = () =>
    Alert.alert("Forget the way you went?", "The trip stays, without its line on the map. This can't be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Forget",
        style: "destructive",
        onPress: async () => {
          if (!trip) return;
          setBusy(true);
          try {
            setTrip(await TripsService.forgetPath(trip.id));
          } catch {
            Alert.alert("Couldn't do that", "Try again in a moment.");
          } finally {
            setBusy(false);
          }
        },
      },
    ]);

  const remove = () =>
    Alert.alert("Delete this trip?", "It goes from My trips, with its map. This can't be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          if (!trip) return;
          setBusy(true);
          try {
            await TripsService.remove(trip.id);
            router.back();
          } catch {
            setBusy(false);
            Alert.alert("Couldn't delete it", "Try again in a moment.");
          }
        },
      },
    ]);

  const planAgain = () => {
    if (!trip || trip.to.lat == null || trip.to.lng == null) return;
    const params: Record<string, string> = {
      tLat: String(trip.to.lat),
      tLng: String(trip.to.lng),
      tName: trip.to.name,
    };
    if (trip.from.lat != null && trip.from.lng != null) {
      params.fLat = String(trip.from.lat);
      params.fLng = String(trip.from.lng);
      if (trip.from.name) params.fName = trip.from.name;
    }
    router.push({ pathname: "/route" as any, params });
  };

  const headerC = { bg: C.bg, text: C.text, hairline: C.hairline };

  if (!trip) {
    return (
      <View style={[s.root, { backgroundColor: C.bg }]}>
        <ScreenHeader title="Trip" C={headerC} />
        <View style={s.center}>
          {failed ? (
            <>
              <Text style={[s.emptyText, { color: C.text }]}>{"Couldn't load this trip"}</Text>
              <Pressable onPress={load} style={[s.retry, { backgroundColor: C.pill }]}>
                <Text style={[s.retryText, { color: C.text }]}>Try again</Text>
              </Pressable>
            </>
          ) : (
            <ActivityIndicator color={ORANGE} />
          )}
        </View>
      </View>
    );
  }

  const mapW = Math.max(200, width - 32);
  const mapH = Math.round(mapW * 0.62);
  const mapUri = trip.path && trip.path.length >= 2 ? tripMapUrl(trip.path, { width: mapW, height: mapH, dark }) : null;
  const ended = trip.status === "ended";
  const distance = formatDistance(trip.travelled_m ?? trip.distance_m);
  const planned =
    trip.planned_minutes != null && Math.abs(trip.planned_minutes - trip.minutes) >= 2
      ? formatMinutes(trip.planned_minutes)
      : null;

  return (
    <View style={[s.root, { backgroundColor: C.bg }]}>
      <ScreenHeader title={`${dayHeading(trip.started_at)} · ${formatTime(trip.started_at)}`} C={headerC} />
      <ScrollView contentContainerStyle={[s.body, { paddingBottom: insets.bottom + 32 }]} keyboardShouldPersistTaps="handled">
        {mapUri ? (
          <View style={[s.map, { backgroundColor: C.card, height: mapH }]}>
            <Image source={{ uri: mapUri }} style={{ width: mapW, height: mapH }} accessibilityLabel="The way you went" />
          </View>
        ) : (
          <View style={[s.noMap, { backgroundColor: C.card }]}>
            <Icon name={modeIcon(trip.mode) as IconName} size={22} color={C.sub} />
            <Text style={[s.noMapText, { color: C.sub }]}>
              {trip.has_path ? "The map couldn't load." : "The way you went isn't kept for this trip."}
            </Text>
          </View>
        )}

        {/* From → to */}
        <View style={[s.card, { backgroundColor: C.card }]}>
          <Stop C={C} dot={ORANGE} time={formatTime(trip.started_at)} name={trip.from.name ?? "Where you started"} />
          <View style={[s.stopLine, { backgroundColor: C.hairline }]} />
          <Stop C={C} dot={ended ? GREY : "#10B981"} time={formatTime(trip.ended_at)} name={trip.to.name} note={ended ? "You ended the trip before getting there" : undefined} />
        </View>

        {/* Numbers */}
        <View style={[s.stats, { backgroundColor: C.card }]}>
          <Stat C={C} value={formatMinutes(trip.minutes)} label={planned ? `planned ${planned}` : "on the way"} />
          {distance && <Stat C={C} value={distance} label="travelled" />}
          <Stat C={C} value={modeLabel(trip.mode)} label="by" />
        </View>

        {/* Legs */}
        {trip.legs.length > 0 && (
          <View style={[s.card, { backgroundColor: C.card }]}>
            <Text style={[s.section, { color: C.sub }]}>The journey</Text>
            {trip.legs.map((leg, i) => (
              <View key={i} style={s.leg}>
                <View style={[s.legIcon, { backgroundColor: leg.line ? (leg.color ?? "#2563EB") : C.pill }]}>
                  <Icon name={LEG_ICON[leg.mode] ?? "bus"} size={14} color={leg.line ? "#FFFFFF" : C.sub} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[s.legTitle, { color: C.text }]} numberOfLines={1}>
                    {leg.line ? leg.line : leg.mode === "WALK" ? "Walk" : leg.mode.charAt(0) + leg.mode.slice(1).toLowerCase()}
                    {leg.to ? ` to ${leg.to}` : ""}
                  </Text>
                  {!!leg.from && <Text style={[s.legSub, { color: C.sub }]} numberOfLines={1}>From {leg.from}</Text>}
                </View>
                {leg.minutes != null && <Text style={[s.legMin, { color: C.sub }]}>{formatMinutes(leg.minutes)}</Text>}
              </View>
            ))}
          </View>
        )}

        {/* Fare */}
        <View style={[s.card, { backgroundColor: C.card }]}>
          <Text style={[s.section, { color: C.sub }]}>{trip.fare?.confirmed ? "You paid" : trip.fare ? "Expected fare" : "What did you pay?"}</Text>
          <View style={s.fareRow}>
            <Text style={[s.fareCur, { color: C.sub }]}>{trip.fare?.currency ?? "KES"}</Text>
            <TextInput
              value={fareText}
              onChangeText={setFareText}
              onEndEditing={saveFare}
              keyboardType="number-pad"
              placeholder="0"
              placeholderTextColor={C.sub}
              style={[s.fareInput, { color: C.text, borderColor: C.hairline }]}
              returnKeyType="done"
              maxLength={6}
              accessibilityLabel="What you paid"
            />
            {trip.fare?.confirmed && <Icon name="checkmark-circle" size={18} color="#10B981" />}
          </View>
          {!trip.fare?.confirmed && trip.fare && (
            <Text style={[s.hint, { color: C.sub }]}>Say what you paid: it keeps fares right for everyone.</Text>
          )}
        </View>

        {/* Rating */}
        <View style={[s.card, { backgroundColor: C.card }]}>
          <Text style={[s.section, { color: C.sub }]}>How was it?</Text>
          <View style={s.stars}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable
                key={n}
                onPress={() => save({ rating: trip.rating === n ? null : n })}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={`${n} star${n > 1 ? "s" : ""}`}
                accessibilityState={{ selected: (trip.rating ?? 0) >= n }}
              >
                <Icon name={(trip.rating ?? 0) >= n ? "star" : "star-outline"} size={30} color={(trip.rating ?? 0) >= n ? STAR : C.sub} />
              </Pressable>
            ))}
          </View>
        </View>

        {/* Actions */}
        <View style={[s.card, s.actions, { backgroundColor: C.card }]}>
          {trip.to.lat != null && (
            <Action C={C} icon="navigate-outline" label="Plan this trip again" onPress={planAgain} />
          )}
          {trip.has_path && (
            <Action
              C={C}
              icon="eye-off-outline"
              label="Forget the way I went"
              sub={trip.path_kept_until ? `Otherwise kept until ${shortDate(trip.path_kept_until)}` : undefined}
              onPress={forgetWay}
              disabled={busy}
            />
          )}
          <Action C={C} icon="trash-outline" label="Delete trip" color={RED} onPress={remove} disabled={busy} last />
        </View>
      </ScrollView>
    </View>
  );
}

function Stop({ C, dot, time, name, note }: { C: Palette; dot: string; time: string; name: string; note?: string }) {
  return (
    <View style={s.stop}>
      <View style={[s.dot, { backgroundColor: dot }]} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[s.stopName, { color: C.text }]} numberOfLines={2}>{name}</Text>
        {!!note && <Text style={[s.stopNote, { color: C.sub }]}>{note}</Text>}
      </View>
      <Text style={[s.stopTime, { color: C.sub }]}>{time}</Text>
    </View>
  );
}

function Stat({ C, value, label }: { C: Palette; value: string; label: string }) {
  return (
    <View style={s.stat}>
      <Text style={[s.statValue, { color: C.text }]} numberOfLines={1}>{value}</Text>
      <Text style={[s.statLabel, { color: C.sub }]} numberOfLines={1}>{label}</Text>
    </View>
  );
}

function Action({
  C, icon, label, sub, color, onPress, disabled, last,
}: { C: Palette; icon: IconName; label: string; sub?: string; color?: string; onPress: () => void; disabled?: boolean; last?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [s.action, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.hairline }, (pressed || disabled) && { opacity: 0.5 }]}
      accessibilityRole="button"
    >
      <Icon name={icon} size={19} color={color ?? C.text} />
      <View style={{ flex: 1 }}>
        <Text style={[s.actionText, { color: color ?? C.text }]}>{label}</Text>
        {!!sub && <Text style={[s.actionSub, { color: C.sub }]}>{sub}</Text>}
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  body: { padding: 16, gap: 12 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 40 },
  emptyText: { fontSize: 16, fontWeight: "600" },
  retry: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 999 },
  retryText: { fontSize: 14, fontWeight: "600" },

  map: { borderRadius: 18, overflow: "hidden" },
  noMap: { borderRadius: 18, padding: 18, flexDirection: "row", alignItems: "center", gap: 12 },
  noMapText: { flex: 1, fontSize: 13, lineHeight: 18 },

  card: { borderRadius: 16, padding: 16 },
  section: { fontSize: 12, fontWeight: "700", letterSpacing: 0.4, textTransform: "uppercase", marginBottom: 10 },

  stop: { flexDirection: "row", alignItems: "center", gap: 12 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  stopLine: { width: 2, height: 18, marginLeft: 4, marginVertical: 4 },
  stopName: { fontSize: 15, fontWeight: "600" },
  stopNote: { fontSize: 12, marginTop: 2 },
  stopTime: { fontSize: 14, fontWeight: "600", fontVariant: ["tabular-nums"] },

  stats: { borderRadius: 16, paddingVertical: 14, flexDirection: "row" },
  stat: { flex: 1, alignItems: "center", gap: 2, paddingHorizontal: 6 },
  statValue: { fontSize: 16, fontWeight: "700" },
  statLabel: { fontSize: 11, fontWeight: "500" },

  leg: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 7 },
  legIcon: { width: 28, height: 28, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  legTitle: { fontSize: 14, fontWeight: "600" },
  legSub: { fontSize: 12, marginTop: 1 },
  legMin: { fontSize: 13, fontVariant: ["tabular-nums"] },

  fareRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  fareCur: { fontSize: 15, fontWeight: "600" },
  fareInput: {
    minWidth: 96,
    fontSize: 22,
    fontWeight: "700",
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  hint: { fontSize: 12, marginTop: 8 },

  stars: { flexDirection: "row", gap: 10 },

  actions: { paddingVertical: 0 },
  action: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14 },
  actionText: { fontSize: 15, fontWeight: "600" },
  actionSub: { fontSize: 12, marginTop: 2 },
});
