// app/(account)/notification-inbox.tsx
//
// The inbox: every notification, newest first, in Today / This week /
// Earlier. Each row: a tinted tile for its kind (trips, service alerts,
// points, Navigo), the title and how long ago, two lines of text, and an
// orange dot while it's new. Chips filter by kind. A tap opens what it's
// about (an app screen or a Navigo link) and marks it read; one with nowhere
// to go opens up to show all its text. Hold one for its actions. Pull to refresh.
// Reached from the bell on the map.
import { ScreenHeader } from "@/components/app/ScreenHeader";
import ApiClient from "@/services/apiClient";
import { CacheService, CACHE_KEYS, CACHE_TTL } from "@/services/cache";
import {
  KIND_META,
  KIND_ORDER,
  kindOf,
  ago,
  sectionOf,
  statusLine,
  type NotifKind,
} from "@/services/inAppNotifications";
import { useNotificationStore } from "@/store/notificationStore";
import { useActionSheet } from "@/components/ui/ActionSheet";
import { PressableScale } from "@/components/ui/PressableScale";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/icons/Icon";
import { appPathOf } from "@/utils/appPath";
import { openAppPath } from "@/utils/openAppPath";

const ORANGE = "#FF6F00";

interface ApiNotification {
  id: number;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown> | null;
  read_at: string | null;
  created_at: string;
}

interface PaginatedResponse {
  data: ApiNotification[];
  current_page: number;
  last_page: number;
}

type Filter = "all" | NotifKind;

function makeC(dark: boolean) {
  return {
    dark,
    bg: dark ? "#0F0F10" : "#FFFFFF",
    text: dark ? "#F4F4F5" : "#111827",
    sub: dark ? "#A1A1AA" : "#6B7280",
    line: dark ? "#232326" : "#F1F2F4",
    chip: dark ? "#232326" : "#F3F4F6",
    pressed: dark ? "#1C1C1F" : "#F7F7F8",
  };
}
type Palette = ReturnType<typeof makeC>;

/** Where a tap goes: an app screen, or a Navigo link (a campaign's), as its app path. */
const screenOf = (n: ApiNotification) => appPathOf(n.data?.screen) ?? appPathOf(n.data?.url);

// ── A row ────────────────────────────────────────────────────────────────────

function Row({ n, C, expanded, onPress, onLongPress }: {
  n: ApiNotification;
  C: Palette;
  expanded: boolean;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const kind = kindOf(n.type);
  const meta = KIND_META[kind];
  const unread = n.read_at === null;
  const opens = !!screenOf(n);

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      style={({ pressed }) => [s.row, { backgroundColor: pressed ? C.pressed : "transparent" }]}
      accessibilityRole="button"
      accessibilityLabel={`${unread ? "New. " : ""}${meta.label}. ${n.title}. ${n.body}`}
      accessibilityHint={opens ? "Opens it" : undefined}
    >
      <View style={[s.tile, { backgroundColor: meta.color + (C.dark ? "33" : "1A") }]}>
        <Icon name={meta.icon} size={20} color={meta.color} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={s.head}>
          <Text style={[s.title, { color: C.text, fontWeight: unread ? "700" : "500" }]} numberOfLines={1}>{n.title}</Text>
          <Text style={[s.time, { color: unread ? ORANGE : C.sub, fontWeight: unread ? "700" : "500" }]}>{ago(n.created_at)}</Text>
        </View>
        {n.body ? (
          <Text style={[s.body, { color: C.sub }]} numberOfLines={expanded ? undefined : 2}>{n.body}</Text>
        ) : null}
        {opens ? (
          <View style={s.openRow}>
            <Text style={[s.openText, { color: meta.color }]}>Open</Text>
            <Icon name="chevron-forward" size={13} color={meta.color} />
          </View>
        ) : null}
      </View>
      {/* New: a dot, like a message waiting. */}
      <View style={[s.dot, { backgroundColor: unread ? ORANGE : "transparent" }]} />
    </Pressable>
  );
}

// ── Screen ───────────────────────────────────────────────────────────────────

export default function NotificationInbox() {
  const insets = useSafeAreaInsets();
  const dark = useColorScheme() === "dark";
  const C = makeC(dark);
  const router = useRouter();
  const sheet = useActionSheet();
  const setUnreadCount = useNotificationStore((st) => st.setUnreadCount);

  const [items, setItems] = useState<ApiNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [expanded, setExpanded] = useState<number | null>(null);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  const keep = useCallback((list: ApiNotification[]) => {
    setItems(list);
    setUnreadCount(list.filter((n) => n.read_at === null).length);
    CacheService.set(CACHE_KEYS.NOTIFICATIONS_INBOX, list);
  }, [setUnreadCount]);

  const load = useCallback(async () => {
    try {
      const res = await ApiClient.get<PaginatedResponse>("/auth/notifications");
      if (mounted.current) keep(res.data.data);
    } catch {
      // The cached list stays.
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [keep]);

  useEffect(() => {
    CacheService.get<ApiNotification[]>(CACHE_KEYS.NOTIFICATIONS_INBOX, CACHE_TTL.NOTIFICATIONS_INBOX).then((cached) => {
      if (cached && mounted.current) {
        setItems(cached);
        setLoading(false);
      }
    });
    load();
  }, [load]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    if (mounted.current) setRefreshing(false);
  };

  const markRead = useCallback((id: number) => {
    const n = items.find((x) => x.id === id);
    if (!n || n.read_at) return;
    keep(items.map((x) => (x.id === id ? { ...x, read_at: new Date().toISOString() } : x)));
    ApiClient.patch(`/auth/notifications/${id}/read`).catch(() => {});
  }, [items, keep]);

  const markAllRead = async () => {
    const before = items;
    const now = new Date().toISOString();
    keep(items.map((n) => ({ ...n, read_at: n.read_at ?? now })));
    Haptics.selectionAsync();
    try {
      await ApiClient.post("/auth/notifications/mark-all-read");
    } catch {
      keep(before);
      Alert.alert("Couldn't mark them read", "Check your connection and try again.");
    }
  };

  const open = (n: ApiNotification) => {
    markRead(n.id);
    const to = screenOf(n);
    if (to) openAppPath(to);
    else setExpanded((e) => (e === n.id ? null : n.id));
  };

  const actions = (n: ApiNotification) => {
    const kind = kindOf(n.type);
    sheet.open(n.title, [
      ...(screenOf(n) ? [{ label: "Open", icon: "open-outline" as const, run: () => open(n) }] : []),
      ...(n.read_at === null ? [{ label: "Mark as read", icon: "checkmark-done" as const, run: () => markRead(n.id) }] : []),
      {
        label: `${KIND_META[kind].label} settings`,
        icon: "options-outline" as const,
        hint: "Choose which of these reach you",
        run: () => router.push("/(account)/notifications" as any),
      },
    ], statusLine(kind, n.read_at === null, n.created_at));
  };

  const unreadBy = useMemo(() => {
    const m: Record<string, number> = { all: 0 };
    for (const n of items) {
      if (n.read_at !== null) continue;
      m.all += 1;
      const k = kindOf(n.type);
      m[k] = (m[k] ?? 0) + 1;
    }
    return m;
  }, [items]);

  const shown = filter === "all" ? items : items.filter((n) => kindOf(n.type) === filter);
  const kindsPresent = KIND_ORDER.filter((k) => items.some((n) => kindOf(n.type) === k));
  const sections = useMemo(() => {
    const out: { title: string; rows: ApiNotification[] }[] = [];
    for (const n of shown) {
      const t = sectionOf(n.created_at);
      const last = out[out.length - 1];
      if (last?.title === t) last.rows.push(n);
      else out.push({ title: t, rows: [n] });
    }
    return out;
  }, [shown]);

  return (
    <View style={[s.root, { backgroundColor: C.bg }]}>
      <ScreenHeader
        title="Notifications"
        C={{ bg: C.bg, text: C.text, hairline: C.line }}
        rightNode={
          <Pressable onPress={() => router.push("/(account)/notifications" as any)} hitSlop={10} accessibilityLabel="Notification settings">
            <Icon name="settings-outline" size={21} color={C.text} />
          </Pressable>
        }
      />

      {items.length > 0 ? (
        <View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
            {(["all", ...kindsPresent] as Filter[]).map((f) => {
              const on = f === filter;
              const count = unreadBy[f] ?? 0;
              return (
                <PressableScale
                  key={f}
                  onPress={() => { Haptics.selectionAsync(); setFilter(f); }}
                  style={[s.chip, on ? { backgroundColor: C.text, borderColor: C.text } : { backgroundColor: "transparent", borderColor: C.line }]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={[s.chipText, { color: on ? C.bg : C.text }]}>{f === "all" ? "All" : KIND_META[f].label}</Text>
                  {count > 0 ? <Text style={[s.chipCount, { color: on ? C.bg : ORANGE }]}>{count}</Text> : null}
                </PressableScale>
              );
            })}
          </ScrollView>
          {unreadBy.all > 0 ? (
            <Pressable onPress={markAllRead} style={s.markAll} hitSlop={6} accessibilityRole="button">
              <Icon name="checkmark-done" size={15} color={ORANGE} />
              <Text style={s.markAllText}>Mark all {unreadBy.all} as read</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {loading && items.length === 0 ? (
        <View style={s.center}><ActivityIndicator color={ORANGE} /></View>
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: insets.bottom + 24, flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={ORANGE} />}
          showsVerticalScrollIndicator={false}
        >
          {shown.length === 0 ? (
            <Empty C={C} filter={filter} onSettings={() => router.push("/(account)/notifications" as any)} />
          ) : (
            sections.map((sec) => (
              <View key={sec.title}>
                <Text style={[s.section, { color: C.sub }]}>{sec.title}</Text>
                {sec.rows.map((n, i) => (
                  <View key={n.id}>
                    {i > 0 ? <View style={[s.sep, { backgroundColor: C.line }]} /> : null}
                    <Row n={n} C={C} expanded={expanded === n.id} onPress={() => open(n)} onLongPress={() => { Haptics.selectionAsync(); actions(n); }} />
                  </View>
                ))}
              </View>
            ))
          )}
        </ScrollView>
      )}
      {sheet.element}
    </View>
  );
}

function Empty({ C, filter, onSettings }: { C: Palette; filter: Filter; onSettings: () => void }) {
  const meta = filter === "all" ? null : KIND_META[filter];
  return (
    <View style={s.empty}>
      <View style={[s.emptyTile, { backgroundColor: C.chip }]}>
        <Icon name={meta?.icon ?? "notifications-outline"} size={26} color={meta?.color ?? C.sub} />
      </View>
      <Text style={[s.emptyTitle, { color: C.text }]}>{meta ? `No ${meta.label.toLowerCase()} yet` : "You're all caught up"}</Text>
      <Text style={[s.emptySub, { color: C.sub }]}>
        Trip updates, alerts on your roads, your points and news from Navigo show up here.
      </Text>
      <PressableScale onPress={onSettings} style={[s.emptyBtn, { borderColor: C.line }]} accessibilityRole="button">
        <Text style={[s.emptyBtnText, { color: C.text }]}>Choose what you get</Text>
      </PressableScale>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },

  chips: { gap: 8, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, height: 32, paddingHorizontal: 13, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth },
  chipText: { fontSize: 13.5, fontWeight: "600" },
  chipCount: { fontSize: 12.5, fontWeight: "800" },
  markAll: { flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", paddingHorizontal: 16, paddingVertical: 6 },
  markAllText: { color: ORANGE, fontSize: 13, fontWeight: "600" },

  section: { fontSize: 13, fontWeight: "600", paddingHorizontal: 16, paddingTop: 18, paddingBottom: 4 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingLeft: 16, paddingRight: 12, paddingVertical: 12 },
  tile: { width: 42, height: 42, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  head: { flexDirection: "row", alignItems: "baseline", gap: 8 },
  title: { flex: 1, fontSize: 15.5, letterSpacing: -0.1 },
  time: { fontSize: 12.5 },
  body: { fontSize: 14, lineHeight: 19.5, marginTop: 3 },
  openRow: { flexDirection: "row", alignItems: "center", gap: 2, marginTop: 6 },
  openText: { fontSize: 13, fontWeight: "700" },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 7 },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 70 },

  empty: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 40, paddingBottom: 60, gap: 8 },
  emptyTile: { width: 60, height: 60, borderRadius: 18, alignItems: "center", justifyContent: "center", marginBottom: 8 },
  emptyTitle: { fontSize: 18, fontWeight: "700" },
  emptySub: { fontSize: 14, textAlign: "center", lineHeight: 20 },
  emptyBtn: { height: 40, paddingHorizontal: 16, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, alignItems: "center", justifyContent: "center", marginTop: 10 },
  emptyBtnText: { fontSize: 14, fontWeight: "600" },
});
