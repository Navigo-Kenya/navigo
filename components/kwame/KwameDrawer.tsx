// components/kwame/KwameDrawer.tsx
//
// Kwame's conversations, from the left: search (titles and text, on the
// server), pinned chats, then Today, Yesterday, This week, Older. Long-press
// a chat to pin, rename or delete it. At the bottom: you (your photo and
// name, or Sign in), Kwame's settings, and "What Kwame knows".
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Dimensions, Modal, Pressable, SectionList, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { Icon } from "@/components/icons/Icon";
import { ActionSheet, type SheetAction } from "@/components/ui/ActionSheet";
import { useAuthStore } from "@/store/authStore";
import { useKwameStore } from "@/store/kwameStore";
import type { KwameConversationSummary } from "@/services/kwame";
import { ORANGE, type KwamePalette } from "./theme";

const W = Math.min(340, Dimensions.get("window").width * 0.84);

function group(list: KwameConversationSummary[]) {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = 86_400_000;
  const buckets: Record<string, KwameConversationSummary[]> = { Pinned: [], Today: [], Yesterday: [], "This week": [], Older: [] };
  for (const c of list) {
    if (c.pinned) { buckets.Pinned.push(c); continue; }
    const t = c.last_message_at ? new Date(c.last_message_at).getTime() : 0;
    if (t >= start) buckets.Today.push(c);
    else if (t >= start - day) buckets.Yesterday.push(c);
    else if (t >= start - 6 * day) buckets["This week"].push(c);
    else buckets.Older.push(c);
  }
  return Object.entries(buckets).filter(([, d]) => d.length).map(([title, data]) => ({ title, data }));
}

export function KwameDrawer({ visible, C, onClose }: { visible: boolean; C: KwamePalette; onClose: () => void }) {
  const [mounted, setMounted] = useState(visible);
  const x = useSharedValue(-W);
  const shade = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      x.value = withTiming(0, { duration: 240, easing: Easing.out(Easing.cubic) });
      shade.value = withTiming(1, { duration: 220 });
    } else if (mounted) {
      shade.value = withTiming(0, { duration: 180 });
      x.value = withTiming(-W, { duration: 200, easing: Easing.in(Easing.cubic) }, (done) => { if (done) runOnJS(setMounted)(false); });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const panel = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const backdrop = useAnimatedStyle(() => ({ opacity: shade.value }));

  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, s.backdrop, backdrop]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close the conversations" />
      </Animated.View>
      <Animated.View style={[s.panel, { width: W, backgroundColor: C.bg }, panel]}>
        <Content C={C} onClose={onClose} />
      </Animated.View>
    </Modal>
  );
}

function Content({ C, onClose }: { C: KwamePalette; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const user = useAuthStore((st) => st.user);
  const avatarTs = useAuthStore((st) => st.avatarTs);
  const { conversations, conversationId, listLoading, refreshList, open, newChat, setPinned, rename, remove } = useKwameStore();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<KwameConversationSummary[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [menu, setMenu] = useState<KwameConversationSummary | null>(null);
  const [confirm, setConfirm] = useState<KwameConversationSummary | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { refreshList(); }, [refreshList]);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    const term = q.trim();
    if (term.length < 2) { setResults(null); setSearching(false); return; }
    setSearching(true);
    timer.current = setTimeout(async () => {
      const r = await refreshList(term);
      setResults(r);
      setSearching(false);
    }, 300);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [q, refreshList]);

  const sections = useMemo(() => (results ? [{ title: results.length ? "Results" : "", data: results }] : group(conversations)), [results, conversations]);

  const go = (id: string) => {
    Haptics.selectionAsync();
    onClose();
    if (id !== conversationId) open(id);
  };
  const leave = (path: string) => { onClose(); setTimeout(() => router.push(path as any), 200); };

  const actions: SheetAction[] = menu ? [
    { label: menu.pinned ? "Unpin" : "Pin", icon: menu.pinned ? "pin-outline" : "pin", run: () => setPinned(menu.id, !menu.pinned) },
    { label: "Rename", icon: "create-outline", run: () => setRenaming({ id: menu.id, title: menu.title ?? "" }) },
    { label: "Delete", icon: "trash-outline", destructive: true, run: () => setConfirm(menu) },
  ] : [];

  return (
    <View style={{ flex: 1, paddingTop: insets.top + 8 }}>
      <View style={s.searchRow}>
        <View style={[s.search, { backgroundColor: C.field }]}>
          <Icon name="search" size={16} color={C.faint} />
          <TextInput value={q} onChangeText={setQ} placeholder="Search chats" placeholderTextColor={C.faint} style={[s.searchInput, { color: C.text }]} returnKeyType="search" accessibilityLabel="Search your chats" />
          {searching ? <ActivityIndicator size="small" color={C.faint} /> : q ? (
            <Pressable onPress={() => setQ("")} hitSlop={8} accessibilityLabel="Clear search"><Icon name="close-circle" size={16} color={C.faint} /></Pressable>
          ) : null}
        </View>
      </View>

      <Pressable
        onPress={() => { Haptics.selectionAsync(); newChat(); onClose(); }}
        style={({ pressed }) => [s.newChat, pressed && { backgroundColor: C.raised }]}
        accessibilityRole="button"
      >
        <View style={[s.newIcon, { backgroundColor: C.tint }]}><Icon name="create-outline" size={17} color={ORANGE} /></View>
        <Text style={[s.newText, { color: C.text }]}>New chat</Text>
      </Pressable>

      <SectionList
        sections={sections}
        keyExtractor={(c) => c.id}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 12 }}
        renderSectionHeader={({ section }) => (section.title ? <Text style={[s.section, { color: C.faint }]}>{section.title}</Text> : null)}
        ListEmptyComponent={
          listLoading ? <ActivityIndicator color={ORANGE} style={{ marginTop: 24 }} /> : (
            <Text style={[s.empty, { color: C.sub }]}>{results ? "No chats match." : "Your chats with Kwame will be here."}</Text>
          )
        }
        renderItem={({ item }) =>
          renaming?.id === item.id ? (
            <View style={[s.row, { backgroundColor: C.raised }]}>
              <TextInput
                autoFocus
                value={renaming.title}
                onChangeText={(t) => setRenaming({ id: item.id, title: t })}
                onSubmitEditing={() => { rename(item.id, renaming.title); setRenaming(null); }}
                onBlur={() => setRenaming(null)}
                returnKeyType="done"
                maxLength={120}
                style={[s.renameInput, { color: C.text }]}
                accessibilityLabel="New name for this chat"
              />
            </View>
          ) : (
            <Pressable
              onPress={() => go(item.id)}
              onLongPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setMenu(item); }}
              style={({ pressed }) => [s.row, (item.id === conversationId || pressed) && { backgroundColor: C.raised }]}
              accessibilityRole="button"
              accessibilityHint="Hold to pin, rename or delete"
            >
              {item.pinned && <Icon name="pin" size={12} color={ORANGE} />}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[s.rowTitle, { color: C.text }]} numberOfLines={1}>{item.title || item.preview || "New chat"}</Text>
                {!!results && !!item.preview && <Text style={[s.rowSub, { color: C.sub }]} numberOfLines={1}>{item.preview}</Text>}
              </View>
            </Pressable>
          )
        }
      />

      <View style={[s.foot, { borderTopColor: C.line, paddingBottom: insets.bottom + 10 }]}>
        <Pressable onPress={() => leave(user ? "/(account)/profile-details" : "/(auth)/login")} style={s.me} accessibilityRole="button" accessibilityLabel={user ? `${user.name}, your account` : "Sign in"}>
          {user?.avatar ? (
            <Image source={{ uri: `${user.avatar}${user.avatar.includes("?") ? "&" : "?"}v=${avatarTs}` }} style={s.avatar} contentFit="cover" />
          ) : (
            <View style={[s.avatar, s.avatarEmpty, { backgroundColor: C.tint }]}>
              {user?.name ? <Text style={s.initial}>{user.name.trim().charAt(0).toUpperCase()}</Text> : <Icon name="person" size={16} color={ORANGE} />}
            </View>
          )}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[s.meName, { color: C.text }]} numberOfLines={1}>{user?.name ?? "Sign in"}</Text>
            <Text style={[s.meSub, { color: C.sub }]} numberOfLines={1}>{user ? "Your account" : "Keep your chats on every phone"}</Text>
          </View>
        </Pressable>
        <View style={s.links}>
          <Pressable onPress={() => leave("/(account)/kwame-memory")} style={({ pressed }) => [s.link, pressed && { backgroundColor: C.raised }]} accessibilityRole="button">
            <Icon name="sparkles-outline" size={16} color={C.text} />
            <Text style={[s.linkText, { color: C.text }]}>What Kwame knows</Text>
          </Pressable>
          <Pressable onPress={() => leave("/kwame-settings")} style={({ pressed }) => [s.link, pressed && { backgroundColor: C.raised }]} accessibilityRole="button">
            <Icon name="settings-outline" size={16} color={C.text} />
            <Text style={[s.linkText, { color: C.text }]}>{"Kwame's settings"}</Text>
          </Pressable>
        </View>
      </View>

      <ActionSheet visible={!!menu} title={menu?.title ?? "Chat"} actions={actions} onClose={() => setMenu(null)} />
      <ActionSheet
        visible={!!confirm}
        title="Delete this chat?"
        subtitle={confirm?.title ? `“${confirm.title}” will be deleted from all your phones. This can't be undone.` : "It will be deleted from all your phones. This can't be undone."}
        actions={confirm ? [{ label: "Delete chat", icon: "trash-outline", destructive: true, run: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); remove(confirm.id); } }] : []}
        onClose={() => setConfirm(null)}
      />
    </View>
  );
}

const s = StyleSheet.create({
  backdrop: { backgroundColor: "rgba(0,0,0,0.42)" },
  panel: { position: "absolute", left: 0, top: 0, bottom: 0, borderTopRightRadius: 22, borderBottomRightRadius: 22, overflow: "hidden" },
  searchRow: { paddingHorizontal: 12, paddingBottom: 6 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, height: 42, borderRadius: 21, paddingHorizontal: 14 },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 0 },
  newChat: { flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: 8, paddingHorizontal: 8, paddingVertical: 8, borderRadius: 12 },
  newIcon: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  newText: { fontSize: 15, fontWeight: "700" },
  section: { fontSize: 12, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.6, paddingHorizontal: 18, paddingTop: 16, paddingBottom: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 6, marginHorizontal: 8, paddingHorizontal: 10, paddingVertical: 10, borderRadius: 12 },
  rowTitle: { fontSize: 15 },
  rowSub: { fontSize: 12.5, marginTop: 2 },
  renameInput: { flex: 1, fontSize: 15, paddingVertical: 0 },
  empty: { fontSize: 14, textAlign: "center", marginTop: 32, paddingHorizontal: 24 },
  foot: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, paddingHorizontal: 12, gap: 8 },
  me: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 4 },
  avatar: { width: 36, height: 36, borderRadius: 18 },
  avatarEmpty: { alignItems: "center", justifyContent: "center" },
  initial: { color: ORANGE, fontSize: 15, fontWeight: "800" },
  meName: { fontSize: 15, fontWeight: "700" },
  meSub: { fontSize: 12.5 },
  links: { gap: 2 },
  link: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 6, paddingVertical: 9, borderRadius: 10 },
  linkText: { fontSize: 14.5, fontWeight: "600" },
});

