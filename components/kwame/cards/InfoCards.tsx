// components/kwame/cards/InfoCards.tsx
//
// Kwame's smaller cards: stops near a spot (on a map, tap one to ask which
// matatus stop there), the lines at a stop, the weather, a spot on a map,
// and the saved places to choose from when Kwame couldn't tell where "there"
// is. Everything answers inside the chat; only "Open on map" leaves it.
import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { Icon, type IconName } from "@/components/icons/Icon";
import { PressableScale } from "@/components/ui/PressableScale";
import { useMapIntentStore } from "@/store/mapIntentStore";
import { getRouteColor } from "@/utils/mapHelpers";
import type { KwameCard, KwameLine } from "@/services/kwame";
import { KwameMap } from "../map/KwameMap";
import { REPORT_RED, sceneFor, STOP_BLUE } from "../map/scene";
import { distanceLabel, ORANGE, type KwamePalette } from "../theme";

type Card<T extends KwameCard["type"]> = Extract<KwameCard, { type: T }>;

interface MapProps {
  C: KwamePalette;
  width: number;
  live: boolean;
  onActivate?: () => void;
  onExpand?: () => void;
  onTouching?: (t: boolean) => void;
}

function Head({ icon, color, title, sub, C }: { icon: IconName; color: string; title: string; sub?: string | null; C: KwamePalette }) {
  return (
    <View style={s.head}>
      <View style={[s.headIcon, { backgroundColor: `${color}1F` }]}>
        <Icon name={icon} size={16} color={color} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[s.title, { color: C.text }]} numberOfLines={1}>{title}</Text>
        {!!sub && <Text style={[s.sub, { color: C.sub }]} numberOfLines={1}>{sub}</Text>}
      </View>
    </View>
  );
}

// ── Stops ────────────────────────────────────────────────────────────────────

export function StopsCard({ card, onAsk, ...m }: MapProps & { card: Card<"stops">; onAsk: (text: string) => void }) {
  const router = useRouter();
  const scene = useMemo(() => sceneFor(card), [card]);
  const { C } = m;
  if (!card.items.length) return null;
  const openStop = (i: number) => {
    const st = card.items[i];
    if (!st) return;
    Haptics.selectionAsync();
    useMapIntentStore.getState().show({ kind: "stop", stop: { id: st.id, name: st.name, lat: st.lat, lng: st.lng } });
    router.dismissTo("/(tabs)/map" as any);
  };
  return (
    <View style={[s.card, { backgroundColor: C.card, borderColor: C.line }]}>
      <Head icon="bus" color={STOP_BLUE} title="Stops nearby" sub={`${card.items.length} within walking distance`} C={C} />
      {scene && (
        <View style={s.pad}>
          <KwameMap scene={scene} live={m.live} width={m.width - 20} height={150} dark={C.dark} onPressPin={(i) => onAsk(`Which matatus stop at ${card.items[i]?.name}?`)} onActivate={m.onActivate} onExpand={m.onExpand} onTouching={m.onTouching} showUser />
        </View>
      )}
      <View>
        {card.items.map((st, i) => (
          <Pressable
            key={st.id}
            onPress={() => { Haptics.selectionAsync(); onAsk(`Which matatus stop at ${st.name}?`); }}
            style={({ pressed }) => [s.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line }, pressed && { backgroundColor: C.raised }]}
            accessibilityRole="button"
            accessibilityLabel={`${st.name}, ${distanceLabel(st.distance_m) ?? ""} away. Ask which matatus stop here`}
          >
            <View style={[s.stopDot, { borderColor: STOP_BLUE }]} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[s.rowTitle, { color: C.text }]} numberOfLines={1}>{st.name}</Text>
              <Text style={[s.rowSub, { color: C.sub }]}>{distanceLabel(st.distance_m)} · {Math.max(1, Math.round(st.distance_m / 80))} min walk</Text>
            </View>
            <PressableScale onPress={() => openStop(i)} hitSlop={8} style={[s.iconBtn, { backgroundColor: C.raised }]} accessibilityRole="button" accessibilityLabel={`Open ${st.name} on the map`}>
              <Icon name="map-outline" size={15} color={C.text} />
            </PressableScale>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

// ── Lines at a stop ──────────────────────────────────────────────────────────

const lineColor = (l: KwameLine) => {
  const c = String(l.color ?? "").replace(/^#/, "");
  return /^[0-9a-f]{6}$/i.test(c) && c.toLowerCase() !== "ffffff" ? `#${c}` : getRouteColor(l.number ?? l.name ?? "");
};

/** "5 min · 20 min", or why nothing leaves. */
function nextLabel(l: KwameLine): string {
  const d = l.departures ?? [];
  if (d.length) return d.map((x) => (x.in_min < 1 ? "Now" : `${x.in_min} min`)).join(" · ");
  if (l.status === "ended") return "No more today";
  if (l.status === "not_running_today") return "Not running today";
  return "No times";
}

function LineBadge({ l }: { l: KwameLine }) {
  return (
    <View style={[s.lineBadge, { backgroundColor: lineColor(l) }]}>
      <Icon name={l.type === 2 ? "train" : "bus"} size={11} color="#FFFFFF" />
      <Text style={s.lineNum} numberOfLines={1}>{l.number ?? "•"}</Text>
    </View>
  );
}

export function LinesCard({ card, C, onAsk }: { card: Card<"lines">; C: KwamePalette; onAsk: (text: string) => void }) {
  const router = useRouter();
  if (!card.items.length) return null;
  const open = (l: KwameLine) => {
    Haptics.selectionAsync();
    useMapIntentStore.getState().show({ kind: "line", routeId: l.id });
    router.dismissTo("/(tabs)/map" as any);
  };

  // Departures from a stop: a board, the soonest first.
  if (card.departures) {
    const rows = [...card.items].sort((a, b) => (a.departures?.[0]?.in_min ?? 9999) - (b.departures?.[0]?.in_min ?? 9999));
    return (
      <View style={[s.card, { backgroundColor: C.card, borderColor: C.line }]}>
        <Head icon="time-outline" color={ORANGE} title={card.stop?.name ?? "Departures"} sub="Next departures · from timetables, matatus leave when full" C={C} />
        <View>
          {rows.map((l, i) => {
            const d = l.departures ?? [];
            const every = d[0]?.every_min;
            return (
              <Pressable
                key={`${l.id}-${l.direction_id ?? 0}`}
                onPress={() => open(l)}
                onLongPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onAsk(`How often does the ${l.number ?? l.name} run?`); }}
                style={({ pressed }) => [s.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line }, pressed && { backgroundColor: C.raised }]}
                accessibilityRole="button"
                accessibilityLabel={`Line ${l.number ?? ""} towards ${l.headsign ?? l.name ?? ""}: ${nextLabel(l)}. Opens it on the map; hold to ask Kwame`}
              >
                <LineBadge l={l} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[s.rowTitle, { color: C.text }]} numberOfLines={1}>{l.headsign ?? l.name ?? ""}</Text>
                  {(every != null || d[0]) && (
                    <Text style={[s.rowSub, { color: C.sub }]} numberOfLines={1}>
                      {[d[0] ? `at ${d[0].time}` : null, every ? `about every ${every} min` : null].filter(Boolean).join(" · ")}
                    </Text>
                  )}
                </View>
                <Text style={[s.next, { color: d.length ? (d[0].in_min <= 5 ? ORANGE : C.text) : C.faint }]} numberOfLines={1}>{nextLabel(l)}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  }

  // One line in detail: its ends, how often, its hours and fare.
  const one = card.items.length === 1 && card.items[0].ends ? card.items[0] : null;
  if (one) {
    const facts = [
      one.every_min ? { icon: "refresh" as IconName, text: `Every ${one.every_min} min` } : null,
      one.first && one.last ? { icon: "time-outline" as IconName, text: `${one.first}–${one.last}` } : null,
      one.fare ? { icon: "cash-outline" as IconName, text: one.fare } : null,
    ].filter(Boolean) as { icon: IconName; text: string }[];
    return (
      <View style={[s.card, { backgroundColor: C.card, borderColor: C.line }]}>
        <Pressable onPress={() => open(one)} style={s.head} accessibilityRole="button" accessibilityLabel={`Line ${one.number ?? ""}. Open it on the map`}>
          <LineBadge l={one} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[s.title, { color: C.text }]} numberOfLines={1}>{one.name ?? one.number}</Text>
            {!!one.agency && <Text style={[s.sub, { color: C.sub }]} numberOfLines={1}>{one.agency}</Text>}
          </View>
          <Icon name="map-outline" size={16} color={C.sub} />
        </Pressable>
        {(one.ends ?? []).map((e) => (
          <View key={`${e.from}-${e.to}`} style={[s.endRow]}>
            <Icon name="arrow-forward" size={13} color={C.sub} />
            <Text style={[s.rowSub, { color: C.text, flex: 1 }]} numberOfLines={1}>{e.from} → {e.to}</Text>
            <Text style={[s.rowSub, { color: C.faint }]}>{e.stops} stops</Text>
          </View>
        ))}
        {facts.length > 0 && (
          <View style={[s.facts, s.pad]}>
            {facts.map((f) => (
              <View key={f.text} style={[s.fact, { backgroundColor: C.raised }]}>
                <Icon name={f.icon} size={13} color={C.sub} />
                <Text style={[s.factText, { color: C.text }]}>{f.text}</Text>
              </View>
            ))}
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={[s.card, { backgroundColor: C.card, borderColor: C.line }]}>
      <Head icon="git-network-outline" color={ORANGE} title={card.stop ? card.stop.name : "Lines"} sub={`${card.items.length} line${card.items.length > 1 ? "s" : ""} stop here`} C={C} />
      <View style={s.lines}>
        {card.items.map((l) => (
          <PressableScale
            key={l.id}
            onPress={() => open(l)}
            onLongPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onAsk(`Where does the ${l.number ?? l.name} go?`); }}
            style={[s.line, { backgroundColor: C.raised }]}
            accessibilityRole="button"
            accessibilityLabel={`Line ${l.number ?? ""} ${l.name ?? ""}. Opens it on the map; hold to ask Kwame`}
          >
            <LineBadge l={l} />
            {!!l.name && <Text style={[s.lineName, { color: C.text }]} numberOfLines={1}>{l.name}</Text>}
          </PressableScale>
        ))}
      </View>
    </View>
  );
}

// ── Weather ──────────────────────────────────────────────────────────────────

function weatherIcon(condition: string | null, day: boolean | null): IconName {
  const c = (condition ?? "").toLowerCase();
  if (/thunder|storm/.test(c)) return "thunderstorm";
  if (/rain|shower|drizzle/.test(c)) return "rainy";
  if (/cloud|overcast/.test(c)) return day === false ? "cloudy-night" : "partly-sunny";
  if (/fog|mist|haze/.test(c)) return "cloud";
  return day === false ? "moon" : "sunny";
}

export function WeatherCard({ card, C }: { card: Card<"weather">; C: KwamePalette }) {
  const icon = weatherIcon(card.condition, card.is_daytime);
  const wet = (card.rain_chance_pct ?? 0) >= 50;
  const facts: { icon: IconName; text: string }[] = [];
  if (card.feels_like_c != null) facts.push({ icon: "thermometer-outline", text: `Feels ${Math.round(card.feels_like_c)}°` });
  if (card.rain_chance_pct != null) facts.push({ icon: "umbrella-outline", text: `${Math.round(card.rain_chance_pct)}% rain` });
  if (card.wind_kmh != null) facts.push({ icon: "leaf-outline", text: `${Math.round(card.wind_kmh)} km/h` });
  if (card.humidity_pct != null) facts.push({ icon: "water-outline", text: `${Math.round(card.humidity_pct)}%` });
  return (
    <View style={[s.card, s.weather, { backgroundColor: wet ? (C.dark ? "#172033" : "#EEF4FF") : C.tint, borderColor: C.line }]}>
      <View style={s.weatherTop}>
        <Icon name={icon} size={40} color={wet ? "#3B82F6" : ORANGE} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[s.temp, { color: C.text }]}>{card.temperature_c != null ? `${Math.round(card.temperature_c)}°C` : "—"}</Text>
          <Text style={[s.sub, { color: C.sub }]} numberOfLines={1}>{[card.condition, card.location].filter(Boolean).join(" · ")}</Text>
        </View>
      </View>
      {facts.length > 0 && (
        <View style={s.facts}>
          {facts.map((f) => (
            <View key={f.icon} style={[s.fact, { backgroundColor: C.card }]}>
              <Icon name={f.icon} size={13} color={C.sub} />
              <Text style={[s.factText, { color: C.text }]}>{f.text}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

// ── A spot on a map ──────────────────────────────────────────────────────────

export function SpotCard({ card, onAsk, ...m }: MapProps & { card: Card<"map">; onAsk: (text: string) => void }) {
  const scene = useMemo(() => sceneFor(card), [card]);
  const { C } = m;
  if (!scene) return null;
  const reports = card.pins.some((p) => p.kind === "report");
  // A venue's card leads to the venue itself; a single place to that place.
  const one = card.venue ? { name: card.title } : card.pins.length === 1 && !reports ? card.pins[0] : null;
  const sub = reports
    ? `${card.pins.length} report${card.pins.length > 1 ? "s" : ""} from riders and traffic`
    : card.venue ? "Indoor map by Navigo" : card.pins.length > 1 ? `${card.pins.length} spots` : null;
  return (
    <View style={[s.card, { backgroundColor: C.card, borderColor: C.line }]}>
      <Head icon={reports ? "warning-outline" : card.venue ? "business-outline" : "map"} color={reports ? REPORT_RED : ORANGE} title={card.title || one?.name || "On the map"} sub={sub} C={C} />
      <View style={s.pad}>
        <KwameMap scene={scene} live={m.live} width={m.width - 20} height={170} dark={C.dark} onActivate={m.onActivate} onExpand={m.onExpand} onTouching={m.onTouching}
          onPressPin={(i) => {
            const p = card.pins[i];
            if (!p) return;
            onAsk(p.kind === "report" ? `Tell me more about the ${p.name.toLowerCase()} report` : p.kind === "venue" ? `How do I get to ${p.name.split(" · ")[0]} inside ${card.title}?` : `Take me to ${p.name}`);
          }}
          showUser />
      </View>
      {one && (
        <View style={s.pad}>
          <PressableScale onPress={() => { Haptics.selectionAsync(); onAsk(`Take me to ${one.name}`); }} style={[s.primary, { backgroundColor: ORANGE }]} accessibilityRole="button">
            <Icon name="navigate" size={15} color="#FFFFFF" />
            <Text style={s.primaryText}>Directions</Text>
          </PressableScale>
        </View>
      )}
    </View>
  );
}

// ── Which place did you mean? ────────────────────────────────────────────────

const PIN_ICON: Record<string, IconName> = { home: "home", work: "briefcase", school: "school", gym: "barbell", heart: "heart", star: "star" };

export function ChoosePlaceCard({ card, C, onAsk }: { card: Card<"choose_place">; C: KwamePalette; onAsk: (text: string) => void }) {
  const role = card.field === "from" ? "start from" : "go to";
  const pick = (text: string) => { Haptics.selectionAsync(); onAsk(text); };
  return (
    <View style={[s.card, { backgroundColor: C.card, borderColor: C.line }]}>
      <Head icon="help-circle-outline" color={ORANGE} title={`Where did you mean by “${card.unresolved}”?`} sub={`Choose where to ${role}`} C={C} />
      <View style={s.choices}>
        {card.field === "from" && (
          <PressableScale onPress={() => pick("Start from where I am now")} style={[s.choice, { backgroundColor: C.raised }]} accessibilityRole="button">
            <Icon name="locate" size={15} color={ORANGE} />
            <Text style={[s.choiceText, { color: C.text }]}>Where I am</Text>
          </PressableScale>
        )}
        {card.saved_places.map((p) => (
          <PressableScale key={p.id} onPress={() => pick(`I meant my saved place “${p.name}”`)} style={[s.choice, { backgroundColor: C.raised }]} accessibilityRole="button" accessibilityLabel={`${p.name}, saved place`}>
            <Icon name={PIN_ICON[p.pin ?? ""] ?? "bookmark"} size={15} color={ORANGE} />
            <Text style={[s.choiceText, { color: C.text }]} numberOfLines={1}>{p.name}</Text>
          </PressableScale>
        ))}
      </View>
      <Text style={[s.hint, { color: C.faint }]}>Or type the name of the place, a landmark near it, or the estate.</Text>
    </View>
  );
}

const s = StyleSheet.create({
  next: { fontSize: 13.5, fontWeight: "800", maxWidth: 130 },
  endRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14 },
  card: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, paddingVertical: 10, gap: 10, overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12 },
  headIcon: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 15, fontWeight: "800" },
  sub: { fontSize: 12.5, marginTop: 1 },
  pad: { paddingHorizontal: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
  stopDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 3, backgroundColor: "#FFFFFF" },
  rowTitle: { fontSize: 14, fontWeight: "700" },
  rowSub: { fontSize: 12.5, marginTop: 1 },
  iconBtn: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  lines: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 12 },
  line: { flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 4, paddingRight: 10, paddingVertical: 4, borderRadius: 12, maxWidth: 260 },
  lineBadge: { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 7, paddingVertical: 4, borderRadius: 8 },
  lineNum: { color: "#FFFFFF", fontSize: 12.5, fontWeight: "900" },
  lineName: { fontSize: 13, fontWeight: "600", flexShrink: 1 },
  weather: { paddingHorizontal: 14, paddingVertical: 14 },
  weatherTop: { flexDirection: "row", alignItems: "center", gap: 14 },
  temp: { fontSize: 28, fontWeight: "800" },
  facts: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  fact: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 10 },
  factText: { fontSize: 12.5, fontWeight: "700" },
  primary: { height: 40, borderRadius: 20, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  primaryText: { color: "#FFFFFF", fontSize: 14.5, fontWeight: "800" },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 12 },
  choice: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, height: 36, borderRadius: 18, maxWidth: 240 },
  choiceText: { fontSize: 13.5, fontWeight: "700", flexShrink: 1 },
  hint: { fontSize: 12, paddingHorizontal: 14 },
});
