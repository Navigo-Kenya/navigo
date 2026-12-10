// components/kwame/dock/KwameMiniSheet.tsx
//
// Kwame without leaving the screen: the dock's tap. A plain draggable sheet
// with Kwame's last answer (as it's written, with what he's doing), chips
// that fit the moment (the trip's questions during a journey), a quick
// composer and the mic (voice mode). ⤢ opens the full chat on the same
// conversation; an answer with routes or a map says so and opens it there.
import React, { useMemo, useState } from "react";
import {
  Animated as RNAnimated, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useColorScheme, View,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { Icon } from "@/components/icons/Icon";
import { useDraggableSheet } from "@/hooks/useDraggableSheet";
import { kwameExtras, onTrip } from "@/services/kwameContext";
import { useKwameStore } from "@/store/kwameStore";
import { useKwameVoice } from "@/store/kwameVoiceStore";
import { useNavStateStore } from "@/store/navStateStore";
import { stop as stopAudio } from "../audio";
import { KwameMarkdown } from "../KwameMarkdown";
import { kwamePalette, ORANGE, type KwamePalette } from "../theme";

const TRIP_CHIPS = ["How many stops left?", "Where do I get off?", "Is there a faster way?", "When will I get there?"];
const CHIPS = ["What's near me?", "Take me home", "Next matatu from here", "Any jams around me?"];

export function KwameMiniSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const dark = useColorScheme() === "dark";
  const C = useMemo(() => kwamePalette(dark), [dark]);
  const { translateY, backdrop, panHandlers, close } = useDraggableSheet(visible, onClose);
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={() => close()} statusBarTranslucent>
      <RNAnimated.View style={[StyleSheet.absoluteFill, s.backdrop, { opacity: backdrop }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} accessibilityLabel="Close Kwame" />
      </RNAnimated.View>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={s.place} pointerEvents="box-none">
        <RNAnimated.View style={[s.sheet, { backgroundColor: C.card, transform: [{ translateY }] }]}>
          <View {...panHandlers} style={s.grab}><View style={[s.handle, { backgroundColor: C.line }]} /></View>
          {visible ? <Body C={C} close={close} /> : null}
        </RNAnimated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Body({ C, close }: { C: KwamePalette; close: (after?: () => void) => void }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState("");
  const streaming = useKwameStore((st) => st.streaming);
  const failure = useKwameStore((st) => st.failure);
  const messages = useKwameStore((st) => st.messages);
  const trip = useNavStateStore((st) => onTrip(st.snapshot));
  const lastAnswer = useMemo(() => [...messages].reverse().find((m) => m.role === "assistant"), [messages]);
  const lastQuestion = useMemo(() => [...messages].reverse().find((m) => m.role === "user"), [messages]);
  const answering = !!streaming && streaming.id === lastAnswer?.id;
  const chips = trip ? TRIP_CHIPS : CHIPS;

  const ask = (t: string) => {
    const clean = t.trim();
    if (!clean || streaming) return;
    Haptics.selectionAsync();
    stopAudio();
    useKwameStore.getState().send({ text: clean }, kwameExtras());
    setText("");
  };
  const openChat = () => close(() => router.push("/kwame"));
  const talk = () => close(() => useKwameVoice.getState().start({ expanded: true }));
  const cardsNote = lastAnswer?.cards.length
    ? lastAnswer.cards.some((c) => c.type === "routes") ? "See the routes in the chat" : "See it in the chat"
    : null;

  return (
    <View style={{ paddingBottom: Math.max(insets.bottom, 12) }}>
      <View style={s.head}>
        <View style={s.brand}>
          <View style={s.mark}><Icon name="kwame" size={16} color="#FFFFFF" /></View>
          <Text style={[s.title, { color: C.text }]}>Kwame</Text>
          {trip && <Text style={[s.badge, { color: ORANGE, backgroundColor: C.tint }]}>On your trip</Text>}
        </View>
        <Pressable onPress={openChat} hitSlop={8} style={s.headBtn} accessibilityRole="button" accessibilityLabel="Open the full chat">
          <Icon name="open" size={20} color={C.sub} />
        </Pressable>
      </View>

      {lastAnswer || answering ? (
        <ScrollView style={s.answerBox} contentContainerStyle={s.answerInner}>
          {!!lastQuestion?.text && <Text style={[s.question, { color: C.sub }]} numberOfLines={2}>{lastQuestion.text}</Text>}
          {answering && streaming?.tool && <Text style={[s.tool, { color: ORANGE }]}>{streaming.tool}</Text>}
          {!!lastAnswer?.text && <KwameMarkdown text={lastAnswer.text} C={C} size={15} />}
          {answering && !lastAnswer?.text && !streaming?.tool && <Text style={[s.tool, { color: C.sub }]}>Thinking…</Text>}
          {!answering && cardsNote && (
            <Pressable onPress={openChat} style={s.cardsLink} accessibilityRole="button">
              <Text style={[s.cardsText, { color: ORANGE }]}>{cardsNote}</Text>
              <Icon name="chevron-forward" size={15} color={ORANGE} />
            </Pressable>
          )}
        </ScrollView>
      ) : (
        <Text style={[s.empty, { color: C.sub }]}>{trip ? "Ask me anything about this trip." : "Ask me anything about getting around."}</Text>
      )}
      {!!failure && !answering && <Text style={[s.failure, { color: C.sub }]}>{failure.message}</Text>}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips} keyboardShouldPersistTaps="handled">
        {chips.map((c) => (
          <Pressable key={c} onPress={() => ask(c)} disabled={!!streaming} style={[s.chip, { backgroundColor: C.raised, opacity: streaming ? 0.5 : 1 }]} accessibilityRole="button">
            <Text style={[s.chipText, { color: C.text }]}>{c}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <View style={[s.composer, { backgroundColor: C.field }]}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Ask Kwame"
          placeholderTextColor={C.faint}
          style={[s.input, { color: C.text }]}
          returnKeyType="send"
          onSubmitEditing={() => ask(text)}
          multiline={false}
        />
        {streaming ? (
          <Pressable onPress={() => useKwameStore.getState().stop()} style={[s.send, { backgroundColor: C.text }]} accessibilityRole="button" accessibilityLabel="Stop">
            <Icon name="square" size={13} color={C.bg} />
          </Pressable>
        ) : text.trim() ? (
          <Pressable onPress={() => ask(text)} style={[s.send, { backgroundColor: ORANGE }]} accessibilityRole="button" accessibilityLabel="Send">
            <Icon name="arrow-up" size={18} color="#FFFFFF" />
          </Pressable>
        ) : (
          <Pressable onPress={talk} style={[s.send, { backgroundColor: C.text }]} accessibilityRole="button" accessibilityLabel="Talk to Kwame">
            <Icon name="voice-mode" size={18} color={C.bg} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  backdrop: { backgroundColor: "rgba(0,0,0,0.32)" },
  place: { flex: 1, justifyContent: "flex-end" },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 16, maxHeight: "78%" },
  grab: { alignItems: "center", paddingTop: 8, paddingBottom: 6 },
  handle: { width: 38, height: 5, borderRadius: 3 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  brand: { flexDirection: "row", alignItems: "center", gap: 8 },
  mark: { width: 28, height: 28, borderRadius: 14, backgroundColor: ORANGE, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 17, fontWeight: "800" },
  badge: { fontSize: 12, fontWeight: "700", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, overflow: "hidden" },
  headBtn: { width: 38, height: 38, alignItems: "center", justifyContent: "center" },
  answerBox: { maxHeight: 260 },
  answerInner: { gap: 6, paddingBottom: 6 },
  question: { fontSize: 13.5, fontWeight: "600" },
  tool: { fontSize: 14, fontWeight: "600" },
  empty: { fontSize: 15, paddingVertical: 8 },
  failure: { fontSize: 13.5, paddingVertical: 4 },
  cardsLink: { flexDirection: "row", alignItems: "center", gap: 2, paddingVertical: 4 },
  cardsText: { fontSize: 14.5, fontWeight: "700" },
  chips: { gap: 8, paddingVertical: 10 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16 },
  chipText: { fontSize: 13.5, fontWeight: "600" },
  composer: { flexDirection: "row", alignItems: "center", borderRadius: 24, paddingLeft: 16, paddingRight: 5, minHeight: 48 },
  input: { flex: 1, fontSize: 16, paddingVertical: 10 },
  send: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
});
