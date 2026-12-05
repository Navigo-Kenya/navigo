// components/moderation/ModerationSheet.tsx
//
// Report a piece of content or block its author, from the "⋯" next to it
// (ContentMenuButton). One sheet for the whole app, mounted in app/_layout.tsx
// and opened through store/moderationStore. Three steps, all in place:
//   menu    Report this review · Block Wanjiru
//   report  why (one reason), an optional note, Send
//   done    thanks, it's gone for you; and, after a report, "Also block"
// Blocking asks once. The author is never told, and an anonymous author stays
// anonymous (the server finds them; the sheet says "whoever posted this").
import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { useDraggableSheet } from "@/hooks/useDraggableSheet";
import { Icon } from "@/components/icons/Icon";
import { PressableScale } from "@/components/ui/PressableScale";
import { useAuthStore } from "@/store/authStore";
import { useModerationStore } from "@/store/moderationStore";
import { blockAuthor, reasonsFor, reportContent, type ModerationTarget, type ReportReason } from "@/services/moderation";

const ORANGE = "#FF6F00";
const RED = "#DC2626";
const GREEN = "#16A34A";

type Step = "menu" | "report" | "done";

export function ModerationSheet() {
  const target = useModerationStore((s) => s.target);
  const closeStore = useModerationStore((s) => s.close);
  const dark = useColorScheme() === "dark";
  const insets = useSafeAreaInsets();
  const { translateY, backdrop, panHandlers, close } = useDraggableSheet(!!target, closeStore);

  const C = {
    sheet: dark ? "#18181B" : "#FFFFFF",
    text: dark ? "#F4F4F5" : "#111827",
    sub: dark ? "#A1A1AA" : "#6B7280",
    line: dark ? "#27272A" : "#EEF0F3",
    chip: dark ? "#27272A" : "#F3F4F6",
    handle: dark ? "#3F3F46" : "#D1D5DB",
    input: dark ? "#27272A" : "#F9FAFB",
  };

  return (
    <Modal visible={!!target} transparent animationType="none" onRequestClose={() => close()} statusBarTranslucent>
      {target ? (
        <View style={StyleSheet.absoluteFill}>
          <Animated.View style={[StyleSheet.absoluteFill, s.backdrop, { opacity: backdrop }]}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} accessibilityLabel="Close" />
          </Animated.View>
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={s.bottom} pointerEvents="box-none">
            <Animated.View
              style={[s.sheet, { backgroundColor: C.sheet, paddingBottom: Math.max(insets.bottom, 14), transform: [{ translateY }] }]}
            >
              <View {...panHandlers} style={s.handleArea}>
                <View style={[s.handle, { backgroundColor: C.handle }]} />
              </View>
              {/* Keyed by target: a new item starts at the menu. */}
              <Body key={`${target.type}:${target.id}`} target={target} C={C} close={close} />
            </Animated.View>
          </KeyboardAvoidingView>
        </View>
      ) : null}
    </Modal>
  );
}

type Palette = { sheet: string; text: string; sub: string; line: string; chip: string; handle: string; input: string };

function Body({ target, C, close }: { target: ModerationTarget; C: Palette; close: (then?: () => void) => void }) {
  const router = useRouter();
  const qc = useQueryClient();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const hide = useModerationStore((s) => s.hide);
  const blocked = useModerationStore((s) => s.blocked);

  const [step, setStep] = useState<Step>("menu");
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ title: string; message: string; offerBlock: boolean } | null>(null);

  const reasons = useMemo(() => reasonsFor(target.type), [target.type]);
  const who = target.type === "user" ? target.authorName ?? "this rider" : target.authorName ?? null;
  const blockLabel = who ? `Block ${who}` : "Block whoever posted this";

  const send = async () => {
    if (!reason || busy) return;
    setBusy(true);
    setError(null);
    try {
      const message = await reportContent(target, reason, details);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      hide(target);
      setDone({ title: "Thanks for telling us", message, offerBlock: target.type !== "user" });
      setStep("done");
    } catch (e: any) {
      setError(e?.message ?? "Couldn't send the report. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const doBlock = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await blockAuthor(target);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      blocked(target);
      // Everything loaded may contain their content: load it again without it.
      qc.invalidateQueries();
      setDone({ title: who ? `${who} is blocked` : "Blocked", message: res.message, offerBlock: false });
      setStep("done");
    } catch (e: any) {
      setError(e?.message ?? "Couldn't block. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const confirmBlock = () => {
    Haptics.selectionAsync();
    Alert.alert(
      who ? `Block ${who}?` : "Block whoever posted this?",
      `You won't see their reviews, photos or reports any more, and they won't be told.${who ? "" : " They stay anonymous."} You can unblock in Privacy & security.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Block", style: "destructive", onPress: doBlock },
      ]
    );
  };

  // ── Not signed in ─────────────────────────────────────────────────────────
  if (!isAuthenticated) {
    return (
      <View style={s.guest}>
        <View style={[s.disc, { backgroundColor: ORANGE + "1F" }]}>
          <Icon name="flag" size={24} color={ORANGE} />
        </View>
        <Text style={[s.guestTitle, { color: C.text }]}>Sign in to report or block</Text>
        <Text style={[s.guestSub, { color: C.sub }]}>
          {"It's how we know a report is real, and how we keep what you blocked hidden on every phone."}
        </Text>
        <PressableScale onPress={() => close(() => router.push("/(auth)/login" as any))} style={[s.primary, { backgroundColor: ORANGE }]}>
          <Text style={s.primaryText}>Sign in</Text>
        </PressableScale>
      </View>
    );
  }

  // ── Done ──────────────────────────────────────────────────────────────────
  if (step === "done" && done) {
    return (
      <View style={s.guest}>
        <View style={[s.disc, { backgroundColor: GREEN + "1F" }]}>
          <Icon name="checkmark" size={26} color={GREEN} />
        </View>
        <Text style={[s.guestTitle, { color: C.text }]}>{done.title}</Text>
        <Text style={[s.guestSub, { color: C.sub }]}>{done.message}</Text>
        {!!error && <Text style={[s.error, { color: RED }]}>{error}</Text>}
        <View style={s.doneRow}>
          {done.offerBlock && (
            <PressableScale containerStyle={{ flex: 1 }} onPress={confirmBlock} disabled={busy} style={[s.secondary, { backgroundColor: C.chip }]}>
              {busy ? <ActivityIndicator color={C.text} /> : <Text style={[s.secondaryText, { color: RED }]}>{who ? `Also block ${who}` : "Also block them"}</Text>}
            </PressableScale>
          )}
          <PressableScale containerStyle={{ flex: 1 }} onPress={() => close()} style={[s.primary, { backgroundColor: ORANGE, marginTop: 0 }]}>
            <Text style={s.primaryText}>Done</Text>
          </PressableScale>
        </View>
      </View>
    );
  }

  // ── Report: why ───────────────────────────────────────────────────────────
  if (step === "report") {
    return (
      <View>
        <View style={s.head}>
          <PressableScale onPress={() => { setError(null); setStep("menu"); }} hitSlop={10} style={[s.round, { backgroundColor: C.chip }]} accessibilityLabel="Back">
            <Icon name="chevron-back" size={18} color={C.text} />
          </PressableScale>
          <View style={{ flex: 1 }}>
            <Text style={[s.title, { color: C.text }]}>Report this {target.noun}</Text>
            <Text style={[s.sub, { color: C.sub }]}>{"What's wrong with it?"}</Text>
          </View>
        </View>
        <ScrollView style={{ maxHeight: 420 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {reasons.map((r) => {
            const on = reason === r.key;
            return (
              <Pressable
                key={r.key}
                onPress={() => { Haptics.selectionAsync(); setReason(r.key); }}
                style={[s.reason, { borderBottomColor: C.line }]}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${r.label}. ${r.hint}`}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[s.reasonLabel, { color: C.text }]}>{r.label}</Text>
                  <Text style={[s.reasonHint, { color: C.sub }]}>{r.hint}</Text>
                </View>
                <View style={[s.radio, { borderColor: on ? ORANGE : C.handle }]}>
                  {on && <View style={s.radioDot} />}
                </View>
              </Pressable>
            );
          })}
          <TextInput
            value={details}
            onChangeText={setDetails}
            placeholder={reason === "other" ? "Tell us what's wrong" : "Anything that helps us decide (optional)"}
            placeholderTextColor={C.sub}
            multiline
            maxLength={500}
            style={[s.input, { backgroundColor: C.input, color: C.text, borderColor: C.line }]}
            accessibilityLabel="Details"
          />
        </ScrollView>
        {!!error && <Text style={[s.error, { color: RED }]}>{error}</Text>}
        <PressableScale
          onPress={send}
          disabled={!reason || busy || (reason === "other" && !details.trim())}
          style={[s.primary, { backgroundColor: ORANGE, opacity: !reason || (reason === "other" && !details.trim()) ? 0.45 : 1 }]}
          accessibilityRole="button"
          accessibilityState={{ disabled: !reason || busy, busy }}
        >
          {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={s.primaryText}>Send report</Text>}
        </PressableScale>
        <Text style={[s.fine, { color: C.sub }]}>
          {`We review every report within 24 hours. The ${target.type === "user" ? "rider" : "author"} isn't told who reported it.`}
        </Text>
      </View>
    );
  }

  // ── Menu ──────────────────────────────────────────────────────────────────
  return (
    <View>
      <Text style={[s.title, { color: C.text, marginBottom: 6 }]}>
        {target.type === "user" ? who : `This ${target.noun}`}
      </Text>
      <MenuRow
        icon="flag-outline"
        label={target.type === "user" ? "Report this profile" : `Report this ${target.noun}`}
        desc={target.type === "user" ? "An offensive name or photo" : "Offensive, false, spam or personal information"}
        C={C}
        onPress={() => { Haptics.selectionAsync(); setError(null); setStep("report"); }}
      />
      <MenuRow
        icon="ban-outline"
        label={blockLabel}
        desc={who ? "Hide everything they post, for you only" : "Hide everything they post, for you only. They stay anonymous."}
        C={C}
        danger
        busy={busy}
        onPress={confirmBlock}
      />
      {!!error && <Text style={[s.error, { color: RED }]}>{error}</Text>}
      <PressableScale onPress={() => close()} style={[s.secondary, { backgroundColor: C.chip, marginTop: 12 }]}>
        <Text style={[s.secondaryText, { color: C.text }]}>Cancel</Text>
      </PressableScale>
    </View>
  );
}

function MenuRow({ icon, label, desc, C, onPress, danger, busy }: {
  icon: string; label: string; desc: string; C: Palette; onPress: () => void; danger?: boolean; busy?: boolean;
}) {
  return (
    <Pressable onPress={onPress} disabled={busy} style={[s.menuRow, { borderBottomColor: C.line }]} accessibilityRole="button" accessibilityLabel={label}>
      <View style={[s.menuIcon, { backgroundColor: (danger ? RED : ORANGE) + "1A" }]}>
        <Icon name={icon as any} size={18} color={danger ? RED : ORANGE} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[s.menuLabel, { color: danger ? RED : C.text }]}>{label}</Text>
        <Text style={[s.menuDesc, { color: C.sub }]}>{desc}</Text>
      </View>
      {busy ? <ActivityIndicator color={C.sub} /> : <Icon name="chevron-forward" size={16} color={C.sub} />}
    </Pressable>
  );
}

const s = StyleSheet.create({
  backdrop: { backgroundColor: "rgba(0,0,0,0.38)" },
  bottom: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: -4 },
    elevation: 20,
  },
  handleArea: { paddingTop: 14, paddingBottom: 10, alignItems: "center" },
  handle: { width: 42, height: 4, borderRadius: 2 },
  head: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 8 },
  round: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 20, fontWeight: "800", letterSpacing: -0.4 },
  sub: { fontSize: 13, marginTop: 2 },
  menuRow: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  menuIcon: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  menuLabel: { fontSize: 16, fontWeight: "700" },
  menuDesc: { fontSize: 12.5, marginTop: 2 },
  reason: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  reasonLabel: { fontSize: 15.5, fontWeight: "600" },
  reasonHint: { fontSize: 12.5, marginTop: 1 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: ORANGE },
  input: { minHeight: 72, marginTop: 12, borderRadius: 14, borderWidth: 1, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 10, fontSize: 15, textAlignVertical: "top" },
  error: { fontSize: 13, marginTop: 10, textAlign: "center" },
  primary: { marginTop: 14, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", paddingHorizontal: 28 },
  primaryText: { color: "#FFFFFF", fontSize: 15.5, fontWeight: "800" },
  secondary: { height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", paddingHorizontal: 20 },
  secondaryText: { fontSize: 15, fontWeight: "700" },
  fine: { fontSize: 12, textAlign: "center", marginTop: 10, lineHeight: 17 },
  guest: { alignItems: "center", gap: 10, paddingVertical: 14 },
  disc: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  guestTitle: { fontSize: 18, fontWeight: "800", textAlign: "center" },
  guestSub: { fontSize: 14, textAlign: "center", lineHeight: 20, maxWidth: 320 },
  doneRow: { flexDirection: "row", gap: 10, alignSelf: "stretch", marginTop: 10 },
});
