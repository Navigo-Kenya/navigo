// components/app/place/PlaceReviewSheet.tsx
//
// Write (or rewrite) your Navigo review of a place: the overall stars, then
// what this kind of place is rated on (a café: food, service, value; a stop:
// safety, comfort, cleanliness), optional words. One review per person and
// place; sending again updates it.
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View, useColorScheme,
} from "react-native";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/icons/Icon";
import { PressableScale } from "@/components/ui/PressableScale";
import { fetchMyReview, submitPlaceReview, type PlaceType, type Reward } from "@/services/places";

const ORANGE = "#FF6F00";
const AMBER = "#F59E0B";
const ASPECT_LABEL: Record<string, string> = {
  food: "Food", service: "Service", value: "Value for money", cleanliness: "Cleanliness", comfort: "Comfort",
  safety: "Safety", care: "Care", waiting: "Waiting time", teaching: "Teaching", facilities: "Facilities",
  music: "Music", nature: "Nature", shops: "Shops", experience: "Experience", security: "Security", management: "Management",
};

interface Props {
  visible: boolean;
  type: PlaceType;
  id: string;
  name: string;
  aspects: string[];
  onClose: () => void;
  onDone: (reward: Reward) => void;
}

export default function PlaceReviewSheet({ visible, type, id, name, aspects, onClose, onDone }: Props) {
  const dark = useColorScheme() === "dark";
  const insets = useSafeAreaInsets();
  const C = {
    bg: dark ? "#18181B" : "#FFFFFF",
    text: dark ? "#F4F4F5" : "#111827",
    sub: dark ? "#A1A1AA" : "#6B7280",
    field: dark ? "#27272A" : "#F4F5F7",
  };
  const [rating, setRating] = useState(0);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);

  // Rewriting: start from what you said last time.
  useEffect(() => {
    if (!visible) return;
    let alive = true;
    fetchMyReview(type, id)
      .then((r) => {
        if (!alive || !r.mine) return;
        setEditing(true);
        setRating(r.mine.rating);
        setScores(r.mine.aspects ?? {});
        setText(r.mine.text ?? "");
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [visible, type, id]);

  const send = async () => {
    if (!rating || busy) return;
    setBusy(true);
    try {
      const res = await submitPlaceReview(type, id, { rating, aspects: scores, text: text.trim() || undefined });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onDone(res);
      onClose();
    } catch {
      Alert.alert("Couldn't send your review", "Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={[s.sheet, { backgroundColor: C.bg, paddingBottom: insets.bottom + 16 }]}>
          <View style={s.head}>
            <Text style={[s.title, { color: C.text }]} numberOfLines={2}>{editing ? "Your review of" : "Review"} {name}</Text>
            <PressableScale onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
              <Icon name="close" size={20} color={C.sub} />
            </PressableScale>
          </View>

          <Stars value={rating} size={36} onChange={(n) => { Haptics.selectionAsync(); setRating(n); }} label="Overall" />

          {aspects.length > 0 && (
            <View style={{ gap: 10 }}>
              {aspects.map((a) => (
                <View key={a} style={s.aspectRow}>
                  <Text style={[s.aspect, { color: C.text }]}>{ASPECT_LABEL[a] ?? a}</Text>
                  <Stars value={scores[a] ?? 0} size={22} label={ASPECT_LABEL[a] ?? a}
                    onChange={(n) => { Haptics.selectionAsync(); setScores((x) => ({ ...x, [a]: n })); }} />
                </View>
              ))}
            </View>
          )}

          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="What should the next person know? (optional)"
            placeholderTextColor={C.sub}
            multiline
            maxLength={2000}
            style={[s.input, { backgroundColor: C.field, color: C.text }]}
          />

          <PressableScale onPress={send} disabled={!rating || busy} accessibilityRole="button"
            style={[s.send, { backgroundColor: rating ? ORANGE : C.field }]}>
            {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={[s.sendText, { color: rating ? "#FFFFFF" : C.sub }]}>{editing ? "Update review" : "Post review"}</Text>}
          </PressableScale>
          <Text style={[s.note, { color: C.sub }]}>Shown with your first name. Navigo reviews are separate from Google&apos;s.</Text>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Stars({ value, size, onChange, label }: { value: number; size: number; onChange: (n: number) => void; label: string }) {
  return (
    <View style={s.stars} accessibilityRole="adjustable" accessibilityLabel={`${label}: ${value || "no"} stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} onPress={() => onChange(n)} hitSlop={6} accessibilityLabel={`${n} star${n > 1 ? "s" : ""}`}>
          <Icon name={n <= value ? "star" : "star-outline"} size={size} color={n <= value ? AMBER : "#A1A1AA"} />
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.4)" },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, gap: 18 },
  head: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  title: { flex: 1, fontSize: 19, fontWeight: "800" },
  stars: { flexDirection: "row", gap: 8 },
  aspectRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  aspect: { fontSize: 14.5, fontWeight: "600" },
  input: { minHeight: 88, borderRadius: 14, padding: 12, fontSize: 15, textAlignVertical: "top" },
  send: { height: 52, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  sendText: { fontSize: 16, fontWeight: "800" },
  note: { fontSize: 12, textAlign: "center" },
});
