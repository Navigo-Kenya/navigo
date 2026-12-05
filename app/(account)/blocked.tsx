// app/(account)/blocked.tsx
//
// Blocked riders: whose reviews, photos and reports you don't see. Opened from
// Privacy & security. Unblocking brings their content back from the next load.
// Riders blocked from an anonymous post stay anonymous here.
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, RefreshControl, ScrollView, StyleSheet, Text, View, useColorScheme } from "react-native";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { ScreenHeader } from "@/components/app/ScreenHeader";
import { Icon } from "@/components/icons/Icon";
import { PressableScale } from "@/components/ui/PressableScale";
import { listBlocks, unblock, type BlockedRider } from "@/services/moderation";
import { useModerationStore } from "@/store/moderationStore";

const ORANGE = "#FF6F00";
const RED = "#DC2626";

function palette(dark: boolean) {
  return {
    bg: dark ? "#0F0F10" : "#F6F7F8",
    card: dark ? "#1C1C1F" : "#FFFFFF",
    text: dark ? "#F4F4F5" : "#111827",
    sub: dark ? "#A1A1AA" : "#6B7280",
    line: dark ? "#2A2A2F" : "#EEF0F3",
    chip: dark ? "#27272A" : "#F3F4F6",
  };
}

function since(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return `Blocked ${d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`;
}

export default function BlockedRiders() {
  const insets = useSafeAreaInsets();
  const C = palette(useColorScheme() === "dark");
  const qc = useQueryClient();
  const version = useModerationStore((s) => s.version);
  const [rows, setRows] = useState<BlockedRider[] | null>(null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await listBlocks());
      setError(false);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, version]);

  const confirmUnblock = (b: BlockedRider) => {
    const who = b.user?.name ?? "this rider";
    Haptics.selectionAsync();
    Alert.alert(`Unblock ${who}?`, "You'll see their reviews, photos and reports again. They won't be told.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Unblock",
        onPress: async () => {
          setBusy(b.id);
          try {
            await unblock(b.id);
            setRows((r) => (r ?? []).filter((x) => x.id !== b.id));
            // Lists loaded without them: load again, with them.
            qc.invalidateQueries();
          } catch (e: any) {
            Alert.alert("Couldn't unblock", e?.message ?? "Check your connection and try again.");
          } finally {
            setBusy(null);
          }
        },
      },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader title="Blocked riders" C={{ bg: C.bg, text: C.text, hairline: C.line }} />
      <ScrollView
        contentContainerStyle={[s.body, { paddingBottom: insets.bottom + 32 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      >
        <Text style={[s.note, { color: C.sub }]}>
          {"You don't see what blocked riders post: their reviews, photos and reports. They aren't told, and they can still use Navigo."}
        </Text>

        {rows === null && !error ? (
          <View style={s.center}><ActivityIndicator color={ORANGE} /></View>
        ) : error && !rows ? (
          <PressableScale onPress={load} style={[s.card, s.empty, { backgroundColor: C.card }]}>
            <Icon name="cloud-offline-outline" size={28} color={C.sub} />
            <Text style={[s.emptyTitle, { color: C.text }]}>{"Couldn't load your blocked riders"}</Text>
            <Text style={[s.emptySub, { color: C.sub }]}>Tap to try again.</Text>
          </PressableScale>
        ) : rows && rows.length === 0 ? (
          <View style={[s.card, s.empty, { backgroundColor: C.card }]}>
            <Icon name="people-outline" size={28} color={C.sub} />
            <Text style={[s.emptyTitle, { color: C.text }]}>No one blocked</Text>
            <Text style={[s.emptySub, { color: C.sub }]}>
              To block someone, tap ⋯ next to their review, photo, report or name.
            </Text>
          </View>
        ) : (
          <View style={[s.card, { backgroundColor: C.card }]}>
            {(rows ?? []).map((b, i) => (
              <View key={b.id}>
                {i > 0 && <View style={[s.sep, { backgroundColor: C.line }]} />}
                <View style={s.row}>
                  {b.user?.avatar ? (
                    <Image source={{ uri: b.user.avatar }} style={s.avatar} />
                  ) : (
                    <View style={[s.avatar, { backgroundColor: C.chip, alignItems: "center", justifyContent: "center" }]}>
                      <Icon name={b.anonymous ? "eye-off-outline" : "person"} size={18} color={C.sub} />
                    </View>
                  )}
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[s.name, { color: C.text }]} numberOfLines={1}>
                      {b.anonymous ? "An anonymous rider" : b.user?.name ?? "A rider"}
                    </Text>
                    <Text style={[s.sub, { color: C.sub }]} numberOfLines={1}>
                      {b.anonymous ? "Blocked from an anonymous post · " : ""}{since(b.created_at)}
                    </Text>
                  </View>
                  <PressableScale
                    onPress={() => confirmUnblock(b)}
                    disabled={busy === b.id}
                    style={[s.unblock, { backgroundColor: C.chip }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Unblock ${b.anonymous ? "this anonymous rider" : b.user?.name ?? "this rider"}`}
                  >
                    {busy === b.id ? <ActivityIndicator size="small" color={RED} /> : <Text style={[s.unblockText, { color: RED }]}>Unblock</Text>}
                  </PressableScale>
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  body: { padding: 14, gap: 14 },
  note: { fontSize: 13, lineHeight: 18, paddingHorizontal: 6 },
  center: { padding: 30, alignItems: "center" },
  card: { borderRadius: 18, overflow: "hidden" },
  empty: { alignItems: "center", gap: 6, paddingVertical: 28, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 16, fontWeight: "800", textAlign: "center" },
  emptySub: { fontSize: 13, textAlign: "center", lineHeight: 18 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 12 },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  name: { fontSize: 15.5, fontWeight: "600" },
  sub: { fontSize: 12.5, marginTop: 2 },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 64 },
  unblock: { paddingHorizontal: 14, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  unblockText: { fontSize: 13.5, fontWeight: "700" },
});
