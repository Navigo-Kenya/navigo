// components/kwame/MessageRow.tsx
//
// One message in the chat. Yours: a bubble (photos on top, tap one to see it
// whole; a voice message plays back, from this phone or the server, with its
// speed and its transcript folded under it); long-press to edit or copy.
// Kwame's: no bubble, the full width, markdown streaming in, what he's doing
// while he works ("Checking routes…"), the cards, his spoken answer when you
// spoke to him, where the answer came from, and the actions: copy, read
// aloud, 👍 / 👎 (with a reason), regenerate (switch between answers, "2/2"),
// share.
import React, { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming, FadeIn } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { Icon, type IconName } from "@/components/icons/Icon";
import { SOURCE_LABELS, type KwameCard, type KwameImage, type KwameMessage } from "@/services/kwame";
import { CardView, type CardActions } from "./cards/CardView";
import { KwameMarkdown } from "./KwameMarkdown";
import { setRate, useKwameAudio } from "./audio";
import { ORANGE, type KwamePalette } from "./theme";

export interface RowHandlers {
  cardActions: (card: KwameCard) => CardActions;
  onAsk: (text: string) => void;
  onCopy: (m: KwameMessage) => void;
  onReadAloud: (m: KwameMessage) => void;
  onFeedback: (m: KwameMessage, value: 1 | -1 | 0) => void;
  onRegenerate: () => void;
  onShare: (m: KwameMessage) => void;
  /** Long-press on your message. */
  onUserMenu: (m: KwameMessage) => void;
  onPlayVoice: (m: KwameMessage) => void;
  onOpenPhoto: (images: KwameImage[], index: number) => void;
  onVariant: (index: number) => void;
}

const SOURCE_NOTES: Record<string, string> = {
  navigo: "Places and their details from Navigo's own map.",
  routes: "Routes from Navigo's journey planner: matatus, buses, trains and walking.",
  google: "Places Navigo doesn't hold yet, from Google.",
  weather: "The forecast, from Google Weather.",
  saved: "Your saved places.",
};
const SOURCE_ICONS: Record<string, IconName> = { navigo: "location", routes: "git-branch-outline", google: "logo-google", weather: "partly-sunny", saved: "bookmark" };

export const MessageRow = React.memo(function MessageRow({ m, C, width, isLastAnswer, streaming, tool, liveIds, variants, h }: {
  m: KwameMessage;
  C: KwamePalette;
  width: number;
  /** The latest answer: suggestions and Regenerate show on it. */
  isLastAnswer: boolean;
  streaming: boolean;
  tool: string | null;
  /** Cards whose maps are live. */
  liveIds: string;
  variants: { index: number; total: number } | null;
  h: RowHandlers;
}) {
  if (m.role === "user") return <UserRow m={m} C={C} width={width} h={h} />;
  return <AssistantRow m={m} C={C} width={width} isLastAnswer={isLastAnswer} streaming={streaming} tool={tool} liveIds={liveIds} variants={variants} h={h} />;
});

// ── Yours ────────────────────────────────────────────────────────────────────

function UserRow({ m, C, width, h }: { m: KwameMessage; C: KwamePalette; width: number; h: RowHandlers }) {
  const images = m.images ?? [];
  const max = width * 0.8;
  return (
    <Animated.View entering={FadeIn.duration(160)} style={s.userWrap}>
      {images.length > 0 && <PhotoGrid images={images} width={Math.min(max, 280)} C={C} onOpen={(i) => h.onOpenPhoto(images, i)} />}
      {(!!m.voice || !!m.text) && (
        <Pressable
          onLongPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); h.onUserMenu(m); }}
          delayLongPress={320}
          style={[s.userBubble, { backgroundColor: C.bubble, maxWidth: max }]}
          accessibilityHint="Hold for edit and copy"
        >
          {m.voice ? <VoiceBubble m={m} C={C} onPlay={() => h.onPlayVoice(m)} /> : <Text style={[s.userText, { color: C.text }]} selectable>{m.text}</Text>}
        </Pressable>
      )}
      {m.pending && (
        <View style={s.pending}>
          <Icon name="cloud-offline-outline" size={12} color={C.faint} />
          <Text style={[s.pendingText, { color: C.faint }]}>{"You're offline. I'll send this when you're back"}</Text>
        </View>
      )}
    </Animated.View>
  );
}

const fmt = (sec?: number) => {
  const t = Math.max(0, Math.round(sec ?? 0));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

function bars(seed: string, n = 28): number[] {
  let x = 0;
  for (let i = 0; i < seed.length; i++) x = (x * 31 + seed.charCodeAt(i)) >>> 0;
  return Array.from({ length: n }, (_, i) => {
    x = (x * 1103515245 + 12345) >>> 0;
    const wave = Math.sin(i / 2.3) * 0.25 + 0.55;
    return Math.max(0.18, Math.min(1, wave + ((x % 1000) / 1000 - 0.5) * 0.6));
  });
}

/** One photo, or a grid of two to four; each opens whole. */
function PhotoGrid({ images, width, C, onOpen }: { images: KwameImage[]; width: number; C: KwamePalette; onOpen: (i: number) => void }) {
  const one = images.length === 1;
  const gap = 4;
  const cell = (width - gap) / 2;
  const ratio = one && images[0].width && images[0].height ? Math.max(0.65, Math.min(1.6, images[0].width / images[0].height)) : 1;
  return (
    <View style={[s.grid, { width, gap }]}>
      {images.map((img, i) => {
        const w = one ? width : images.length === 3 && i === 0 ? width : cell;
        const hgt = one ? width / ratio : cell;
        return (
          <Pressable
            key={(img.url ?? img.uri ?? "") + i}
            onPress={() => { Haptics.selectionAsync(); onOpen(i); }}
            style={[s.photo, { width: w, height: hgt, backgroundColor: C.raised }]}
            accessibilityRole="imagebutton"
            accessibilityLabel={`Photo ${i + 1} of ${images.length}. Tap to see it whole`}
          >
            <Image source={{ uri: img.uri ?? img.url }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} accessibilityIgnoresInvertColors />
          </Pressable>
        );
      })}
    </View>
  );
}

function VoiceBubble({ m, C, onPlay, transcriptToggle = true }: { m: KwameMessage; C: KwamePalette; onPlay: () => void; transcriptToggle?: boolean }) {
  const playing = useKwameAudio((st) => st.playingId === m.id);
  const progress = useKwameAudio((st) => (st.playingId === m.id ? st.progress : 0));
  const rate = useKwameAudio((st) => st.rate);
  const [transcript, setTranscript] = useState(false);
  const shape = useMemo(() => bars(m.id.replace(/^local-[ua]-/, "")), [m.id]);
  const canPlay = !!(m.voice?.uri || m.voice?.url);
  return (
    <View style={{ gap: 6, minWidth: 210 }}>
      <View style={s.voiceRow}>
        <Pressable
          onPress={() => { if (canPlay) { Haptics.selectionAsync(); onPlay(); } }}
          disabled={!canPlay}
          style={[s.play, { backgroundColor: canPlay ? ORANGE : C.line }]}
          accessibilityRole="button"
          accessibilityLabel={playing ? "Pause" : canPlay ? (m.role === "assistant" ? "Play Kwame's answer" : "Play voice message") : "Voice message, not available"}
        >
          <Icon name={playing ? "pause" : "play"} size={16} color="#FFFFFF" />
        </Pressable>
        <View style={s.wave}>
          {shape.map((v, i) => (
            <View key={i} style={[s.bar, { height: 4 + v * 20, backgroundColor: i / shape.length <= progress && progress > 0 ? ORANGE : C.faint }]} />
          ))}
        </View>
        {playing ? (
          <Pressable onPress={() => setRate(rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1)} hitSlop={8} style={[s.rate, { backgroundColor: C.card }]} accessibilityRole="button" accessibilityLabel={`Speed ${rate} times. Tap to change`}>
            <Text style={[s.rateText, { color: C.text }]}>{rate}×</Text>
          </Pressable>
        ) : (
          <Text style={[s.dur, { color: C.sub }]}>{fmt(m.voice?.seconds)}</Text>
        )}
      </View>
      {transcriptToggle && !!m.text && (
        <Pressable onPress={() => setTranscript((v) => !v)} hitSlop={6} accessibilityRole="button">
          {transcript ? (
            <Text style={[s.transcript, { color: C.text }]} selectable>{m.text}</Text>
          ) : (
            <Text style={[s.showTranscript, { color: C.sub }]}>Show transcript</Text>
          )}
        </Pressable>
      )}
    </View>
  );
}

// ── Kwame's ──────────────────────────────────────────────────────────────────

function AssistantRow({ m, C, width, isLastAnswer, streaming, tool, liveIds, variants, h }: {
  m: KwameMessage; C: KwamePalette; width: number; isLastAnswer: boolean; streaming: boolean; tool: string | null; liveIds: string; variants: { index: number; total: number } | null; h: RowHandlers;
}) {
  const [source, setSource] = useState<string | null>(null);
  const reading = useKwameAudio((st) => st.playingId === m.id);
  const readingLoad = useKwameAudio((st) => st.loadingId === m.id);
  const done = !streaming && !m.id.startsWith("local-");
  const empty = !m.text && !m.cards.length;
  const cardW = width - 32;
  const live = liveIds.split(",");

  return (
    <View style={s.aWrap}>
      {streaming && (empty || tool) && <Working label={tool} C={C} />}

      {!!m.text && <KwameMarkdown text={m.text} C={C} />}

      {m.cards.length > 0 && (
        <View style={{ gap: 10, marginTop: m.text ? 12 : 0 }}>
          {m.cards.map((card) => (
            <Animated.View key={card.id} entering={FadeIn.duration(220)}>
              <CardView card={card} C={C} width={cardW} live={live.includes(card.id)} actions={h.cardActions(card)} />
            </Animated.View>
          ))}
        </View>
      )}

      {done && !!(m.voice?.url || m.voice?.uri) && (
        <Animated.View entering={FadeIn.duration(200)} style={[s.kwameVoice, { backgroundColor: C.raised }]}>
          <VoiceBubble m={m} C={C} onPlay={() => h.onPlayVoice(m)} transcriptToggle={false} />
        </Animated.View>
      )}

      {done && m.sources.length > 0 && (
        <View style={{ marginTop: 10, gap: 6 }}>
          <View style={s.sources}>
            {m.sources.map((k) => (
              <Pressable
                key={k}
                onPress={() => { Haptics.selectionAsync(); setSource((v) => (v === k ? null : k)); }}
                style={[s.source, { backgroundColor: source === k ? C.tint : C.raised }]}
                accessibilityRole="button"
                accessibilityLabel={`Source: ${SOURCE_LABELS[k] ?? k}`}
              >
                <Icon name={SOURCE_ICONS[k] ?? "information-circle-outline"} size={11} color={source === k ? ORANGE : C.sub} />
                <Text style={[s.sourceText, { color: source === k ? ORANGE : C.sub }]}>{SOURCE_LABELS[k] ?? k}</Text>
              </Pressable>
            ))}
          </View>
          {source && <Text style={[s.sourceNote, { color: C.sub }]}>{SOURCE_NOTES[source] ?? ""}</Text>}
        </View>
      )}

      {done && !empty && (
        <View style={s.actions}>
          <Action icon="copy-outline" label="Copy" C={C} onPress={() => h.onCopy(m)} />
          <Action icon={reading ? "stop-circle-outline" : readingLoad ? "hourglass-outline" : "volume-medium-outline"} label={reading ? "Stop reading" : "Read aloud"} C={C} on={reading} onPress={() => h.onReadAloud(m)} />
          <Action icon={m.feedback === 1 ? "thumbs-up" : "thumbs-up-outline"} label="Good answer" C={C} on={m.feedback === 1} onPress={() => h.onFeedback(m, m.feedback === 1 ? 0 : 1)} />
          <Action icon={m.feedback === -1 ? "thumbs-down" : "thumbs-down-outline"} label="Bad answer" C={C} on={m.feedback === -1} onPress={() => h.onFeedback(m, m.feedback === -1 ? 0 : -1)} />
          {isLastAnswer && <Action icon="refresh" label="Regenerate" C={C} onPress={h.onRegenerate} />}
          <Action icon="share-outline" label="Share" C={C} onPress={() => h.onShare(m)} />
          {isLastAnswer && variants && variants.total > 1 && (
            <View style={s.variants}>
              <Pressable onPress={() => h.onVariant(variants.index - 1)} disabled={variants.index === 0} hitSlop={8} accessibilityLabel="Previous answer">
                <Icon name="chevron-back" size={14} color={variants.index === 0 ? C.line : C.sub} />
              </Pressable>
              <Text style={[s.variantText, { color: C.sub }]}>{variants.index + 1}/{variants.total}</Text>
              <Pressable onPress={() => h.onVariant(variants.index + 1)} disabled={variants.index === variants.total - 1} hitSlop={8} accessibilityLabel="Next answer">
                <Icon name="chevron-forward" size={14} color={variants.index === variants.total - 1 ? C.line : C.sub} />
              </Pressable>
            </View>
          )}
        </View>
      )}

      {done && isLastAnswer && m.suggestions.length > 0 && (
        <Animated.View entering={FadeIn.delay(120).duration(200)} style={s.suggestions}>
          {m.suggestions.slice(0, 4).map((t) => (
            <Pressable
              key={t}
              onPress={() => { Haptics.selectionAsync(); h.onAsk(t); }}
              style={({ pressed }) => [s.suggestion, { borderColor: C.line, backgroundColor: pressed ? C.raised : C.bg }]}
              accessibilityRole="button"
            >
              <Text style={[s.suggestionText, { color: C.text }]} numberOfLines={2}>{t}</Text>
              <Icon name="arrow-up" size={13} color={C.sub} style={{ transform: [{ rotate: "45deg" }] }} />
            </Pressable>
          ))}
        </Animated.View>
      )}
    </View>
  );
}

function Action({ icon, label, C, on, onPress }: { icon: IconName; label: string; C: KwamePalette; on?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={() => { Haptics.selectionAsync(); onPress(); }}
      hitSlop={6}
      style={({ pressed }) => [s.action, pressed && { backgroundColor: C.raised }]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!on }}
    >
      <Icon name={icon} size={17} color={on ? ORANGE : C.sub} />
    </Pressable>
  );
}

/** Three dots breathing, and what Kwame is doing ("Checking routes…"). */
function Working({ label, C }: { label: string | null; C: KwamePalette }) {
  return (
    <View style={s.working} accessibilityLiveRegion="polite" accessibilityLabel={label ?? "Kwame is thinking"}>
      <View style={s.dots}>
        {[0, 1, 2].map((i) => <Dot key={i} i={i} />)}
      </View>
      {!!label && <Text style={[s.workingText, { color: C.sub }]}>{label}</Text>}
    </View>
  );
}

function Dot({ i }: { i: number }) {
  const v = useSharedValue(0.3);
  useEffect(() => {
    v.value = withDelay(i * 140, withRepeat(withSequence(withTiming(1, { duration: 380 }), withTiming(0.3, { duration: 380 })), -1));
  }, [i, v]);
  const style = useAnimatedStyle(() => ({ opacity: v.value, transform: [{ scale: 0.8 + v.value * 0.3 }] }));
  return <Animated.View style={[s.dot, style]} />;
}

const s = StyleSheet.create({
  userWrap: { alignItems: "flex-end", paddingHorizontal: 16, paddingVertical: 6 },
  userBubble: { borderRadius: 20, borderBottomRightRadius: 6, paddingHorizontal: 14, paddingVertical: 10 },
  userText: { fontSize: 16, lineHeight: 22 },
  pending: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
  pendingText: { fontSize: 11.5 },
  voiceRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  play: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  wave: { flex: 1, flexDirection: "row", alignItems: "center", gap: 2, height: 26 },
  bar: { flex: 1, borderRadius: 2 },
  dur: { fontSize: 12.5, fontVariant: ["tabular-nums"], minWidth: 34, textAlign: "right" },
  rate: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 8, minWidth: 34, alignItems: "center" },
  rateText: { fontSize: 12, fontWeight: "800" },
  showTranscript: { fontSize: 12.5, fontWeight: "600" },
  transcript: { fontSize: 14.5, lineHeight: 20 },
  aWrap: { paddingHorizontal: 16, paddingVertical: 8 },
  grid: { flexDirection: "row", flexWrap: "wrap", marginBottom: 4 },
  photo: { borderRadius: 16, overflow: "hidden" },
  kwameVoice: { alignSelf: "flex-start", marginTop: 10, borderRadius: 18, paddingHorizontal: 10, paddingVertical: 8, maxWidth: 300 },
  working: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 24, marginBottom: 6 },
  dots: { flexDirection: "row", gap: 4 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: ORANGE },
  workingText: { fontSize: 14, fontStyle: "italic" },
  sources: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  source: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10 },
  sourceText: { fontSize: 11.5, fontWeight: "700" },
  sourceNote: { fontSize: 12.5 },
  actions: { flexDirection: "row", alignItems: "center", gap: 2, marginTop: 8, marginLeft: -6 },
  action: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  variants: { flexDirection: "row", alignItems: "center", gap: 4, marginLeft: 6 },
  variantText: { fontSize: 12.5, fontWeight: "700", fontVariant: ["tabular-nums"] },
  suggestions: { gap: 8, marginTop: 12 },
  suggestion: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 11, alignSelf: "flex-start", maxWidth: "100%" },
  suggestionText: { fontSize: 14.5, fontWeight: "600", flexShrink: 1 },
});
