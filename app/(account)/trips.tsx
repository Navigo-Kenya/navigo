// app/(account)/trips.tsx
//
// My trips: every trip taken with navigation on, newest first, grouped by
// day. Filter by mode, by how it ended, or search a place or a line. The
// header sums what's shown (trips, time, distance, fares). Opening the
// screen first sends any trip still waiting in the outbox.
import { ScreenHeader } from "@/components/app/ScreenHeader";
import { Icon, type IconName } from "@/components/icons/Icon";
import { TripsService, type Trip, type TripFilters, type TripPage } from "@/services/trips";
import { useAuthStore } from "@/store/authStore";
import {
  TRIP_MODES,
  formatDistance,
  formatFare,
  formatMinutes,
  formatTime,
  groupByDay,
  modeIcon,
} from "@/utils/tripFormat";
import type { TripMode, TripStatus } from "@/utils/tripTypes";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
} from "react-native";

const ORANGE = "#FF6F00";
const GREY = "#8E8E93";

function makeC(dark: boolean) {
  return {
    bg: dark ? "#0F0F0F" : "#F6F7F8",
    card: dark ? "#1C1C1E" : "#FFFFFF",
    text: dark ? "#FFFFFF" : "#1C1C1E",
    sub: dark ? GREY : "#6B7280",
    hairline: dark ? "#2C2C2E" : "#E5E7EB",
    pill: dark ? "#2C2C2E" : "#F3F4F6",
    pillActive: dark ? ORANGE + "22" : "#FFF3E0",
  };
}
type Palette = ReturnType<typeof makeC>;

type Row = ReturnType<typeof groupByDay<Trip>>[number];

export default function MyTripsScreen() {
  const dark = useColorScheme() === "dark";
  const C = makeC(dark);
  const router = useRouter();
  const signedIn = !!useAuthStore((st) => st.token);

  const [mode, setMode] = useState<TripMode | null>(null);
  const [status, setStatus] = useState<TripStatus | null>(null);
  const [query, setQuery] = useState("");
  const [q, setQ] = useState("");

  const [trips, setTrips] = useState<Trip[]>([]);
  const [totals, setTotals] = useState<TripPage["totals"] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  /** Only the newest request may fill the list (filters change fast). */
  const reqId = useRef(0);

  // Search waits for the typing to stop.
  useEffect(() => {
    const t = setTimeout(() => setQ(query.trim()), 350);
    return () => clearTimeout(t);
  }, [query]);

  const filters = useMemo<TripFilters>(
    () => ({ mode: mode ?? undefined, status: status ?? undefined, q: q || undefined }),
    [mode, status, q],
  );

  const load = useCallback(async () => {
    if (!signedIn) return;
    const id = ++reqId.current;
    setFailed(false);
    try {
      await TripsService.flush().catch(() => {});
      const page = await TripsService.list(filters);
      if (id !== reqId.current) return;
      setTrips(page.data);
      setTotals(page.totals);
      setCursor(page.next_cursor);
    } catch {
      if (id === reqId.current) setFailed(true);
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, [filters, signedIn]);

  // On open, when a filter changes, and on coming back from a trip (it may
  // have been deleted or rated there).
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const loadMore = async () => {
    if (!cursor || more) return;
    const id = reqId.current;
    setMore(true);
    try {
      const page = await TripsService.list(filters, cursor);
      if (id !== reqId.current) return;
      setTrips((prev) => [...prev, ...page.data]);
      setCursor(page.next_cursor);
    } catch {
      // The next scroll tries again.
    } finally {
      setMore(false);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const openMenu = () => {
    Alert.alert("My trips", undefined, [
      {
        text: "Forget the ways I went",
        onPress: () =>
          Alert.alert(
            "Forget every way you went?",
            "Your trips stay, without the lines on their maps. This can't be undone.",
            [
              { text: "Cancel", style: "cancel" },
              { text: "Forget", style: "destructive", onPress: () => TripsService.clear("paths").then(load).catch(() => Alert.alert("Couldn't do that", "Try again in a moment.")) },
            ],
          ),
      },
      {
        text: "Delete all trips",
        style: "destructive",
        onPress: () =>
          Alert.alert("Delete all your trips?", "Every trip and its map goes. This can't be undone.", [
            { text: "Cancel", style: "cancel" },
            { text: "Delete all", style: "destructive", onPress: () => TripsService.clear().then(load).catch(() => Alert.alert("Couldn't do that", "Try again in a moment.")) },
          ]),
      },
      { text: "Cancel", style: "cancel" },
    ]);
  };

  const rows = useMemo(() => groupByDay(trips), [trips]);
  const filtered = !!(mode || status || q);

  if (!signedIn) {
    return (
      <View style={[s.root, { backgroundColor: C.bg }]}>
        <ScreenHeader title="My trips" C={{ bg: C.bg, text: C.text, hairline: C.hairline }} />
        <View style={s.empty}>
          <Icon name="map-outline" size={44} color={C.sub} />
          <Text style={[s.emptyText, { color: C.text }]}>Sign in to keep your trips</Text>
          <Text style={[s.emptySub, { color: C.sub }]}>Trips you take with navigation on show up here.</Text>
        </View>
      </View>
    );
  }

  const header = (
    <View>
      <View style={[s.search, { backgroundColor: C.card, borderColor: C.hairline }]}>
        <Icon name="search" size={16} color={C.sub} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="A place or a line"
          placeholderTextColor={C.sub}
          style={[s.searchInput, { color: C.text }]}
          returnKeyType="search"
          autoCorrect={false}
          clearButtonMode="while-editing"
        />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
        <Chip C={C} label="All" active={!mode && !status} onPress={() => { setMode(null); setStatus(null); }} />
        {TRIP_MODES.map((m) => (
          <Chip
            key={m.key}
            C={C}
            icon={m.icon as IconName}
            label={m.label}
            active={mode === m.key}
            onPress={() => setMode(mode === m.key ? null : m.key)}
          />
        ))}
        <View style={[s.chipGap, { backgroundColor: C.hairline }]} />
        <Chip C={C} label="Arrived" active={status === "arrived"} onPress={() => setStatus(status === "arrived" ? null : "arrived")} />
        <Chip C={C} label="Ended early" active={status === "ended"} onPress={() => setStatus(status === "ended" ? null : "ended")} />
      </ScrollView>

      {totals && totals.trips > 0 && (
        <View style={[s.totals, { backgroundColor: C.card }]}>
          <Total C={C} value={String(totals.trips)} label={totals.trips === 1 ? "trip" : "trips"} />
          <Total C={C} value={formatMinutes(totals.minutes)} label="on the way" />
          <Total C={C} value={formatDistance(totals.km * 1000) ?? "0 km"} label="travelled" />
          {totals.fares > 0 && <Total C={C} value={formatFare(totals.fares)} label="in fares" />}
        </View>
      )}
    </View>
  );

  const renderItem = ({ item }: { item: Row }) => {
    if (item.kind === "day") {
      return <Text style={[s.day, { color: C.sub }]}>{item.title}</Text>;
    }
    return <TripRow trip={item.trip} C={C} onPress={() => router.push({ pathname: "/(account)/trip" as any, params: { id: String(item.trip.id) } })} />;
  };

  return (
    <View style={[s.root, { backgroundColor: C.bg }]}>
      <ScreenHeader
        title="My trips"
        C={{ bg: C.bg, text: C.text, hairline: C.hairline }}
        rightNode={
          trips.length > 0 || filtered ? (
            <Pressable onPress={openMenu} hitSlop={10} accessibilityLabel="More">
              <Icon name="ellipsis-horizontal" size={22} color={C.text} />
            </Pressable>
          ) : undefined
        }
      />
      <FlatList
        data={rows}
        keyExtractor={(r) => (r.kind === "trip" ? `t${r.trip.id}` : r.key)}
        renderItem={renderItem}
        ListHeaderComponent={header}
        contentContainerStyle={[s.list, rows.length === 0 && { flexGrow: 1 }]}
        keyboardShouldPersistTaps="handled"
        refreshing={refreshing}
        onRefresh={onRefresh}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListFooterComponent={more ? <ActivityIndicator style={{ marginVertical: 16 }} color={ORANGE} /> : null}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={{ marginTop: 48 }} color={ORANGE} />
          ) : (
            <View style={s.empty}>
              <Icon name={failed ? "cloud-offline-outline" : "map-outline"} size={44} color={C.sub} />
              <Text style={[s.emptyText, { color: C.text }]}>
                {failed ? "Couldn't load your trips" : filtered ? "No trips match" : "No trips yet"}
              </Text>
              <Text style={[s.emptySub, { color: C.sub }]}>
                {failed
                  ? "Pull down to try again."
                  : filtered
                    ? "Try another filter."
                    : "Start navigation on your next journey and it will show up here, with the way you went."}
              </Text>
            </View>
          )
        }
      />
    </View>
  );
}

function Chip({ C, label, icon, active, onPress }: { C: Palette; label: string; icon?: IconName; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={[s.chip, { backgroundColor: active ? C.pillActive : C.pill, borderColor: active ? ORANGE : "transparent" }]}
    >
      {icon && <Icon name={icon} size={14} color={active ? ORANGE : C.sub} />}
      <Text style={[s.chipText, { color: active ? ORANGE : C.sub }]}>{label}</Text>
    </Pressable>
  );
}

function Total({ C, value, label }: { C: Palette; value: string; label: string }) {
  return (
    <View style={s.total}>
      <Text style={[s.totalValue, { color: C.text }]} numberOfLines={1}>{value}</Text>
      <Text style={[s.totalLabel, { color: C.sub }]}>{label}</Text>
    </View>
  );
}

function TripRow({ trip, C, onPress }: { trip: Trip; C: Palette; onPress: () => void }) {
  const ended = trip.status === "ended";
  const color = ended ? GREY : ORANGE;
  const meta = [
    formatTime(trip.started_at),
    formatMinutes(trip.minutes),
    formatDistance(trip.travelled_m ?? trip.distance_m),
  ].filter(Boolean).join(" · ");

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [s.row, { backgroundColor: pressed ? C.pill : C.card, borderBottomColor: C.hairline }]}
      accessibilityRole="button"
      accessibilityLabel={`Trip to ${trip.to.name}, ${meta}`}
    >
      <View style={[s.rowIcon, { backgroundColor: color + "18" }]}>
        <Icon name={modeIcon(trip.mode) as IconName} size={18} color={color} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[s.rowTitle, { color: C.text }]} numberOfLines={1}>
          {trip.from.name ? `${trip.from.name} → ${trip.to.name}` : `To ${trip.to.name}`}
        </Text>
        <Text style={[s.rowMeta, { color: C.sub }]} numberOfLines={1}>{meta}</Text>
        {(trip.lines.length > 0 || ended || trip.rating) && (
          <View style={s.rowTags}>
            {trip.lines.slice(0, 3).map((l) => (
              <View key={l} style={[s.tag, { backgroundColor: C.pill }]}>
                <Text style={[s.tagText, { color: C.text }]}>{l}</Text>
              </View>
            ))}
            {ended && (
              <View style={[s.tag, { backgroundColor: C.pill }]}>
                <Text style={[s.tagText, { color: C.sub }]}>Ended early</Text>
              </View>
            )}
            {!!trip.rating && (
              <View style={s.rating}>
                <Icon name="star" size={11} color="#F59E0B" />
                <Text style={[s.tagText, { color: C.sub }]}>{trip.rating}</Text>
              </View>
            )}
          </View>
        )}
      </View>
      {trip.fare && <Text style={[s.fare, { color: C.text }]}>{formatFare(trip.fare.amount, trip.fare.currency)}</Text>}
      <Icon name="chevron-forward" size={16} color={C.sub} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  list: { paddingBottom: 40 },

  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    marginTop: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    height: 42,
  },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 0 },

  chips: { gap: 8, paddingHorizontal: 16, paddingVertical: 12, alignItems: "center" },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  chipText: { fontSize: 13, fontWeight: "600" },
  chipGap: { width: StyleSheet.hairlineWidth, height: 20, marginHorizontal: 2 },

  totals: {
    flexDirection: "row",
    marginHorizontal: 16,
    marginBottom: 4,
    paddingVertical: 14,
    paddingHorizontal: 8,
    borderRadius: 14,
  },
  total: { flex: 1, alignItems: "center", gap: 2 },
  totalValue: { fontSize: 16, fontWeight: "700" },
  totalLabel: { fontSize: 11, fontWeight: "500" },

  day: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.4,
    textTransform: "uppercase",
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 6,
  },

  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowIcon: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  rowTitle: { fontSize: 14, fontWeight: "600", marginBottom: 2 },
  rowMeta: { fontSize: 12 },
  rowTags: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6, flexWrap: "wrap" },
  tag: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  tagText: { fontSize: 11, fontWeight: "700" },
  rating: { flexDirection: "row", alignItems: "center", gap: 2 },
  fare: { fontSize: 13, fontWeight: "700" },

  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8, padding: 40 },
  emptyText: { fontSize: 16, fontWeight: "600", textAlign: "center" },
  emptySub: { fontSize: 13, textAlign: "center", lineHeight: 19 },
});
