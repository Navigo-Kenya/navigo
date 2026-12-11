// app/(account)/kwame-memory.tsx
//
// What Kwame knows: what he has picked up from the rider's trips and saved
// places (home, work, the trips they make again and again, the lines they
// ride), the places he learned from the trips they took, which the rider
// confirms, renames or says aren't theirs, what they asked him to remember,
// and a switch for each source he may use. A switch that's off is kept on the account and enforced by the
// server; the phone also stops sending its position or calendar. "Forget
// everything" deletes the memories and every chat with Kwame.
import { ScreenHeader } from "@/components/app/ScreenHeader";
import { Icon, type IconName } from "@/components/icons/Icon";
import { ActionSheet, type SheetAction } from "@/components/ui/ActionSheet";
import {
  forgetKwameMemory,
  forgetKwamePlace,
  getAccountKwameSettings,
  getKwameKnows,
  updateKwamePlace,
  type KwameKnows,
  type KwameLearnedPlace,
  type KwameProactiveKey,
  type KwameSourceKey,
} from "@/services/kwame";
import { useAuthStore } from "@/store/authStore";
import { useKwameSettingsStore } from "@/store/kwameSettingsStore";
import { useKwameStore } from "@/store/kwameStore";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  useColorScheme,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const ORANGE = "#FF6F00";
const GREY = "#8E8E93";
const DANGER = "#FF3B30";

function makeC(dark: boolean) {
  return {
    bg:       dark ? "#0F0F0F" : "#F6F7F8",
    card:     dark ? "#1C1C1E" : "#FFFFFF",
    text:     dark ? "#FFFFFF" : "#1C1C1E",
    subText:  dark ? GREY      : "#4B5563",
    hairline: dark ? "#2C2C2E" : "#E5E7EB",
    soft:     dark ? "rgba(255,111,0,0.15)" : "#FFF3E0",
    field:    dark ? "#2C2C2E" : "#F2F2F7",
  };
}
type P = ReturnType<typeof makeC>;

const SOURCES: { key: KwameSourceKey; icon: IconName; label: string; desc: string }[] = [
  { key: "trips",    icon: "time-outline",     label: "Trip history",      desc: "The trips you plan and take, to learn your places, your habits and the lines you ride." },
  { key: "saved",    icon: "bookmark-outline", label: "Saved places",      desc: "Home, work and your lists, so “home” just works." },
  { key: "location", icon: "locate",           label: "Location",          desc: "Where you are when you ask, to plan from here and find what's near." },
  { key: "calendar", icon: "calendar-outline", label: "Calendar",          desc: "Your next day's events, for “get me to my meeting”." },
  { key: "progress", icon: "trophy-outline",   label: "Points and quests", desc: "Your points, league, streak and today's quests." },
  { key: "memories", icon: "sparkles",         label: "Memories",          desc: "What you tell him to remember about how you travel." },
];

/** When Kwame speaks up first (api KwameProactive); every one also needs notifications on. */
const PROACTIVE: { key: KwameProactiveKey; icon: IconName; label: string; desc: string }[] = [
  { key: "trip",     icon: "navigate-outline",     label: "During a trip",    desc: "A jam or a police check reported on the road ahead, or a long wait at the stage." },
  { key: "briefing", icon: "sunny-outline",        label: "Morning briefing", desc: "Weekday mornings at 06:30: the weather, and your usual trip, ready to plan." },
  { key: "commute",  icon: "time-outline",         label: "Slow commute",     desc: "When your usual trip is slower than normal, before you usually leave." },
];

interface Learned { icon: IconName; title: string; sub: string | null; saved?: boolean }

function Section({ title, note, C, children }: { title: string; note?: string; C: P; children: React.ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={[s.sectionTitle, { color: C.subText }]}>{title}</Text>
      <View style={[s.card, { backgroundColor: C.card }]}>{children}</View>
      {note ? <Text style={[s.note, { color: C.subText }]}>{note}</Text> : null}
    </View>
  );
}

function Fact({ icon, title, sub, C, first, onPress, onDelete }: {
  icon: IconName; title: string; sub?: string | null; C: P; first?: boolean; onPress?: () => void; onDelete?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [s.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.hairline }, pressed && onPress ? { backgroundColor: C.field } : null]}
      accessibilityRole={onPress ? "button" : undefined}
    >
      <View style={[s.rowIcon, { backgroundColor: C.soft }]}>
        <Icon name={icon} size={16} color={ORANGE} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[s.rowLabel, { color: C.text }]}>{title}</Text>
        {sub ? <Text style={[s.rowDesc, { color: C.subText }]}>{sub}</Text> : null}
      </View>
      {onDelete ? (
        <Pressable onPress={onDelete} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Forget “${title}”`}>
          <Icon name="trash-outline" size={18} color={DANGER} />
        </Pressable>
      ) : onPress ? (
        <Icon name="chevron-forward" size={16} color={C.subText} />
      ) : null}
    </Pressable>
  );
}

function Empty({ text, C }: { text: string; C: P }) {
  return <Text style={[s.empty, { color: C.subText }]}>{text}</Text>;
}

const LABEL_WORD = { home: "home", work: "work" } as const;

function placeIcon(p: KwameLearnedPlace): IconName {
  return p.label === "home" ? "home" : p.label === "work" ? "briefcase" : "location";
}

/** "Near Kilimani · 24 trips · Is this home?" */
function placeSub(p: KwameLearnedPlace): string {
  const near = p.name !== p.near ? `Near ${p.near}` : null;
  const trips = `${p.trips} ${p.trips === 1 ? "trip" : "trips"}`;
  const state = p.confirmed ? "You confirmed it" : p.label ? `Is this ${LABEL_WORD[p.label]}?` : null;
  return [near, trips, state].filter(Boolean).join(" · ");
}

function PlaceRow({ place, C, first, renaming, onRename, onRenameDone, onPress }: {
  place: KwameLearnedPlace; C: P; first: boolean;
  renaming: string | null; onRename: (text: string) => void; onRenameDone: () => void; onPress: () => void;
}) {
  const guess = !!place.label && !place.confirmed;
  return (
    <Pressable
      onPress={onPress}
      disabled={renaming !== null}
      style={({ pressed }) => [s.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.hairline }, pressed ? { backgroundColor: C.field } : null]}
      accessibilityRole="button"
      accessibilityLabel={`${place.name}. ${placeSub(place)}`}
      accessibilityHint="Confirm, rename, or say it isn't yours"
    >
      <View style={[s.rowIcon, { backgroundColor: C.soft }]}>
        <Icon name={placeIcon(place)} size={16} color={ORANGE} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        {renaming !== null ? (
          <TextInput
            value={renaming}
            onChangeText={onRename}
            onSubmitEditing={onRenameDone}
            onBlur={onRenameDone}
            autoFocus
            maxLength={80}
            returnKeyType="done"
            placeholder={place.near}
            placeholderTextColor={C.subText}
            style={[s.rowLabel, s.renameInput, { color: C.text, borderBottomColor: ORANGE }]}
            accessibilityLabel="Name for this place"
          />
        ) : (
          <Text style={[s.rowLabel, { color: C.text }]} numberOfLines={1}>{place.name}</Text>
        )}
        <Text style={[s.rowDesc, { color: guess ? ORANGE : C.subText }]} numberOfLines={1}>{placeSub(place)}</Text>
      </View>
      {renaming === null ? <Icon name="ellipsis-horizontal" size={16} color={C.subText} /> : null}
    </Pressable>
  );
}

export default function WhatKwameKnowsScreen() {
  const dark = useColorScheme() === "dark";
  const C = makeC(dark);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const signedIn = !!useAuthStore((st) => st.token);
  const sources = useKwameSettingsStore((st) => st.settings.sources);
  const proactive = useKwameSettingsStore((st) => st.settings.proactive);

  const [knows, setKnows] = useState<KwameKnows | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [forgetting, setForgetting] = useState(false);
  const [placeMenu, setPlaceMenu] = useState<KwameLearnedPlace | null>(null);
  const [renaming, setRenaming] = useState<{ id: number; text: string } | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const [k, account] = await Promise.all([getKwameKnows(), getAccountKwameSettings().catch(() => null)]);
      setKnows(k);
      // The account's switches are the truth (another phone may have changed them).
      await useKwameSettingsStore.getState().load();
      useKwameSettingsStore.setState((st) => ({
        settings: { ...st.settings, sources: k.sources, ...(account ? { proactive: account.proactive } : {}) },
      }));
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (signedIn) load();
    else setLoading(false);
  }, [signedIn, load]);

  const toggle = async (key: KwameSourceKey, on: boolean) => {
    try {
      await useKwameSettingsStore.getState().setSource(key, on);
      if (key === "trips" || key === "saved" || key === "memories") load();
    } catch {
      useKwameSettingsStore.setState((st) => ({ settings: { ...st.settings, sources: { ...st.settings.sources, [key]: !on } } }));
      Alert.alert("Couldn't save that", "Check your connection and try again.");
    }
  };

  const toggleProactive = async (key: KwameProactiveKey, on: boolean) => {
    try {
      await useKwameSettingsStore.getState().setProactive(key, on);
    } catch {
      useKwameSettingsStore.setState((st) => ({ settings: { ...st.settings, proactive: { ...st.settings.proactive, [key]: !on } } }));
      Alert.alert("Couldn't save that", "Check your connection and try again.");
    }
  };

    const forgetOne = async (id: number) => {
    if (!knows) return;
    const prev = knows;
    setKnows({ ...knows, memories: knows.memories.filter((m) => m.id !== id) });
    try {
      await forgetKwameMemory(id);
    } catch {
      setKnows(prev);
      Alert.alert("Couldn't forget that", "Check your connection and try again.");
    }
  };

  /** The rider's word on a place. Labels move between places, so the list comes back from the server. */
  const correctPlace = async (place: KwameLearnedPlace, patch: Parameters<typeof updateKwamePlace>[1]) => {
    try {
      await updateKwamePlace(place.id, patch);
      await load();
    } catch {
      Alert.alert("Couldn't save that", "Check your connection and try again.");
    }
  };

  const notMine = async (place: KwameLearnedPlace) => {
    if (!knows) return;
    const prev = knows;
    setKnows({
      ...knows,
      profile: {
        ...knows.profile,
        places: knows.profile.places.filter((x) => x.id !== place.id),
        habits: knows.profile.habits.filter((h) => h.from.id !== place.id && h.to.id !== place.id),
      },
    });
    try {
      await forgetKwamePlace(place.id);
    } catch {
      setKnows(prev);
      Alert.alert("Couldn't forget that", "Check your connection and try again.");
    }
  };

  const finishRename = () => {
    if (!renaming || !knows) return;
    const place = knows.profile.places.find((x) => x.id === renaming.id);
    const text = renaming.text.trim();
    setRenaming(null);
    if (place && text !== (place.custom_name ?? "")) correctPlace(place, { custom_name: text || null });
  };

  const placeActions = (place: KwameLearnedPlace): SheetAction[] => {
    const out: SheetAction[] = [];
    if (place.label && !place.confirmed) {
      out.push({ label: `Yes, it's ${LABEL_WORD[place.label]}`, icon: "checkmark", run: () => correctPlace(place, { confirmed: true }) });
    }
    if (place.label !== "home") out.push({ label: "It's home", icon: "home", run: () => correctPlace(place, { label: "home" }) });
    if (place.label !== "work") out.push({ label: "It's work", icon: "briefcase", run: () => correctPlace(place, { label: "work" }) });
    if (place.label) {
      out.push({ label: `Not ${LABEL_WORD[place.label]}, just a place I go`, icon: "location", run: () => correctPlace(place, { label: null, confirmed: true }) });
    }
    out.push({ label: place.custom_name ? "Rename" : "Give it a name", icon: "create", run: () => setRenaming({ id: place.id, text: place.custom_name ?? "" }) });
    out.push({
      label: "Not a place of mine",
      hint: "He forgets it and won't learn it again",
      icon: "trash-outline",
      destructive: true,
      run: () => notMine(place),
    });
    return out;
  };

  const forgetEverything = () => {
    Alert.alert(
      "Forget everything?",
      "Kwame forgets what you told him to remember and the places and habits he learned, and deletes all your chats with him, with their voice notes and photos. This can't be undone. Your saved places and trips stay.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Forget everything",
          style: "destructive",
          onPress: async () => {
            setForgetting(true);
            try {
              await forgetKwameMemory();
              await useKwameStore.getState().removeAll();
              await load();
            } catch {
              Alert.alert("Couldn't forget everything", "Check your connection and try again.");
            } finally {
              setForgetting(false);
            }
          },
        },
      ],
    );
  };

  const p = knows?.profile;
  const learned: Learned[] = [];
  if (p?.home) learned.push({ icon: "home", title: `Home: ${p.home.name}`, sub: "Say “home” and he knows", saved: true });
  if (p?.work) learned.push({ icon: "briefcase", title: `Work: ${p.work.name}`, sub: "Say “work” and he knows", saved: true });
  if (p?.habits.length) {
    // Habits come from the trips they took, so they beat the trips they planned.
    for (const h of p.habits) {
      learned.push({
        icon: "navigate",
        title: `${h.from.name} → ${h.to.name}`,
        sub: [
          h.days === "weekdays" ? "Weekdays" : h.days === "weekends" ? "Weekends" : null,
          h.leave_at ? `leaves around ${h.leave_at}` : null,
          h.line ? `usually ${h.line}` : null,
          `${h.trips} trips`,
        ].filter(Boolean).join(" · "),
      });
    }
  } else {
    for (const r of p?.routines ?? []) {
      learned.push({
        icon: "navigate",
        title: `${r.from ? `${r.from} → ` : "To "}${r.to}`,
        sub: [`${r.trips} times lately`, r.when, r.via ? `via ${r.via}` : null].filter(Boolean).join(" · "),
      });
    }
  }
  if (p?.lines.length) learned.push({ icon: "bus", title: `Often rides ${p.lines.join(", ")}`, sub: null });

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader title="What Kwame knows" C={C as any} />
      <ScrollView contentContainerStyle={[s.body, { paddingBottom: insets.bottom + 32 }]}>
        <View style={s.introRow}>
          <View style={[s.introIcon, { backgroundColor: C.soft }]}>
            <Icon name="sparkles" size={20} color={ORANGE} />
          </View>
          <Text style={[s.introText, { color: C.subText }]}>
            Kwame uses these to answer like someone who knows how you travel. Switch any of them off and he stops using it straight away.
          </Text>
        </View>

        {!signedIn ? (
          <Section title="Sign in" C={C}>
            <Empty text="Sign in and Kwame can learn your usual trips, use your saved places, and remember what you tell him. You choose what he uses here." C={C} />
          </Section>
        ) : loading ? (
          <ActivityIndicator color={ORANGE} style={{ marginTop: 40 }} />
        ) : failed && !knows ? (
          <Pressable onPress={() => { setLoading(true); load(); }} style={s.retry} accessibilityRole="button">
            <Icon name="refresh" size={16} color={ORANGE} />
            <Text style={[s.retryText, { color: ORANGE }]}>{"Couldn't load. Try again"}</Text>
          </Pressable>
        ) : (
          <>
            <Section
              title="What he's picked up"
              note={!sources.trips || !sources.saved ? "Some sources are off, so he knows less." : "From the trips you plan and the places you save."}
              C={C}
            >
              {learned.length ? learned.map((f, i) => (
                <Fact
                  key={f.title}
                  icon={f.icon}
                  title={f.title}
                  sub={f.sub}
                  C={C}
                  first={i === 0}
                  onPress={f.saved ? () => router.push("/(account)/saved-places" as any) : undefined}
                />
              )) : <Empty text="Nothing yet. Save home and work, and plan a few trips." C={C} />}
            </Section>

            {sources.trips ? (
              <Section
                title="Places he's learned"
                note="From the trips you take with navigation on. A label in orange is his guess: tap a place to put him right."
                C={C}
              >
                {p?.places.length ? p.places.map((place, i) => (
                  <PlaceRow
                    key={place.id}
                    place={place}
                    C={C}
                    first={i === 0}
                    renaming={renaming?.id === place.id ? renaming.text : null}
                    onRename={(text) => setRenaming({ id: place.id, text })}
                    onRenameDone={finishRename}
                    onPress={() => setPlaceMenu(place)}
                  />
                )) : <Empty text="Nothing yet. Take a few trips with navigation on and he learns where you go." C={C} />}
              </Section>
            ) : null}

            <Section title="What you asked him to remember" C={C}>
              {knows?.memories.length ? knows.memories.map((m, i) => (
                <Fact key={m.id} icon="options-outline" title={m.content} sub={new Date(m.created_at).toLocaleDateString()} C={C} first={i === 0} onDelete={() => forgetOne(m.id)} />
              )) : (
                <Empty
                  text={sources.memories ? "Nothing yet. Tell him something lasting, like “I avoid town at night”." : "Memories are off: he doesn't keep anything you tell him."}
                  C={C}
                />
              )}
            </Section>

            <Section title="What Kwame can use" note="Only what a question needs goes into his answer. Your switches follow your account to any phone." C={C}>
              {SOURCES.map((src, i) => (
                <View key={src.key} style={[s.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.hairline }]}>
                  <View style={[s.rowIcon, { backgroundColor: C.field }]}>
                    <Icon name={src.icon} size={16} color={C.text} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[s.rowLabel, { color: C.text }]}>{src.label}</Text>
                    <Text style={[s.rowDesc, { color: C.subText }]}>{src.desc}</Text>
                  </View>
                  <Switch
                    value={sources[src.key]}
                    onValueChange={(v) => toggle(src.key, v)}
                    trackColor={{ true: ORANGE, false: undefined }}
                    thumbColor={Platform.OS === "android" ? "#FFFFFF" : undefined}
                    accessibilityLabel={src.label}
                  />
                </View>
              ))}
            </Section>

            <Section
              title="When Kwame speaks first"
              note="He writes to you in a chat called From Kwame, at most three times a day. These also need notifications on."
              C={C}
            >
              {PROACTIVE.map((p, i) => (
                <View key={p.key} style={[s.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.hairline }]}>
                  <View style={[s.rowIcon, { backgroundColor: C.field }]}>
                    <Icon name={p.icon} size={16} color={C.text} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[s.rowLabel, { color: C.text }]}>{p.label}</Text>
                    <Text style={[s.rowDesc, { color: C.subText }]}>{p.desc}</Text>
                  </View>
                  <Switch
                    value={proactive[p.key]}
                    onValueChange={(v) => toggleProactive(p.key, v)}
                    trackColor={{ true: ORANGE, false: undefined }}
                    thumbColor={Platform.OS === "android" ? "#FFFFFF" : undefined}
                    accessibilityLabel={p.label}
                  />
                </View>
              ))}
            </Section>

            <Pressable onPress={forgetEverything} disabled={forgetting} style={s.forgetAll} accessibilityRole="button">
              {forgetting ? <ActivityIndicator size="small" color={DANGER} /> : <Icon name="trash-outline" size={16} color={DANGER} />}
              <Text style={s.forgetAllText}>Forget everything</Text>
            </Pressable>
          </>
        )}
      </ScrollView>

      <ActionSheet
        visible={!!placeMenu}
        title={placeMenu?.name}
        subtitle={placeMenu ? placeSub(placeMenu) : undefined}
        actions={placeMenu ? placeActions(placeMenu) : []}
        onClose={() => setPlaceMenu(null)}
      />
    </View>
  );
}

const s = StyleSheet.create({
  body:      { paddingHorizontal: 16, paddingTop: 16, gap: 20 },
  introRow:  { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  introIcon: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  introText: { flex: 1, fontSize: 13, lineHeight: 19 },

  sectionTitle: { fontSize: 12.5, fontWeight: "700", letterSpacing: 0.4, textTransform: "uppercase", paddingHorizontal: 4 },
  note:         { fontSize: 12, lineHeight: 17, paddingHorizontal: 4 },
  card:         { borderRadius: 14, overflow: "hidden" },
  row:          { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  rowIcon:      { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  rowLabel:     { fontSize: 14.5, fontWeight: "600", lineHeight: 20 },
  rowDesc:      { fontSize: 12.5, lineHeight: 17, marginTop: 1 },
  empty:        { fontSize: 13, lineHeight: 19, paddingHorizontal: 14, paddingVertical: 14 },
  renameInput:  { paddingVertical: 0, borderBottomWidth: 1.5 },

  retry:     { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 40 },
  retryText: { fontSize: 14, fontWeight: "600" },

  forgetAll:     { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 10 },
  forgetAllText: { color: DANGER, fontSize: 14, fontWeight: "600" },
});
