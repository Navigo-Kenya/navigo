// app/kwame.tsx
//
// Kwame, the chat (navigo-docs product/kwame-2.md, "D. The chat screen").
// Answers stream in; routes, places and stops come with their own map in
// the chat (live for the latest answer and the one you tap, a still picture
// for older ones), a place opens in its sheet without leaving, and a map
// opens full screen. Photos (camera or gallery, up to 4) and voice messages
// go with a message, and Kwame answers a voice message with his voice.
// Conversations live on the server (signed out: this phone's), in the drawer.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
  useWindowDimensions,
} from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { Icon, type IconName } from "@/components/icons/Icon";
import { ActionSheet, type SheetAction } from "@/components/ui/ActionSheet";
import { hasMap, type CardActions } from "@/components/kwame/cards/CardView";
import { shareJourney } from "@/components/kwame/cards/RoutesCard";
import { Composer, type VoiceNote } from "@/components/kwame/Composer";
import { Greeting } from "@/components/kwame/Greeting";
import { KwameDrawer } from "@/components/kwame/KwameDrawer";
import { KwameMapModal } from "@/components/kwame/KwameMapModal";
import { KwamePhotoViewer } from "@/components/kwame/KwamePhotoViewer";
import { KwamePlaceSheet } from "@/components/kwame/KwamePlaceSheet";
import { MessageRow, type RowHandlers } from "@/components/kwame/MessageRow";
import { VoiceMode } from "@/components/kwame/VoiceMode";
import { play, readAloud, stop as stopAudio, useKwameAudio } from "@/components/kwame/audio";
import { kwamePalette, ORANGE, RED } from "@/components/kwame/theme";
import { getUpcomingCalendarEvents } from "@/services/calendarContext";
import type { FeedbackReason, KwameAudioChunk, KwameCard, KwameImage, KwameMessage, KwamePlace } from "@/services/kwame";
import { useKwameSettingsStore } from "@/store/kwameSettingsStore";
import { useKwameStore, type KwameExtras } from "@/store/kwameStore";
import { useNavStateStore } from "@/store/navStateStore";
import { useSavedStore } from "@/store/savedStore";
import { placeLink, shareLink } from "@/utils/shareLinks";

const REASONS: { value: FeedbackReason; label: string; icon: IconName }[] = [
  { value: "wrong_route", label: "Wrong route", icon: "git-branch-outline" },
  { value: "wrong_place", label: "Wrong place", icon: "location-outline" },
  { value: "outdated", label: "Out of date", icon: "time-outline" },
  { value: "not_helpful", label: "Not helpful", icon: "remove-circle-outline" },
  { value: "other", label: "Something else", icon: "ellipsis-horizontal" },
];

interface Menu { title?: string; subtitle?: string; actions: SheetAction[] }

const voiceSettingsOf = () => {
  const s = useKwameSettingsStore.getState().settings;
  return { voice: s.voice ?? undefined, voice_name: s.voiceName, speaking_rate: s.speakingRate, pitch: s.pitch, language_code: s.languageCode, response_style: s.responseStyle };
};

const MAX_PHOTOS = 4;
/** The server takes 8 MB of base64 a photo; a phone photo at 0.7 is ~2–4 MB. */
const MAX_PHOTO_B64 = 7_900_000;

interface Photo { base64: string; uri: string; width?: number; height?: number }

export default function KwameScreen() {
  const dark = useColorScheme() === "dark";
  const C = useMemo(() => kwamePalette(dark), [dark]);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width } = useWindowDimensions();

  const messages = useKwameStore((st) => st.messages);
  const conversationId = useKwameStore((st) => st.conversationId);
  const title = useKwameStore((st) => st.title);
  const streaming = useKwameStore((st) => st.streaming);
  const failure = useKwameStore((st) => st.failure);
  const loadingConversation = useKwameStore((st) => st.loadingConversation);
  const variants = useKwameStore((st) => st.variants);

  const [text, setText] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [voice, setVoice] = useState(false);
  const [place, setPlace] = useState<KwamePlace | null>(null);
  const [mapCard, setMapCard] = useState<KwameCard | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [activeCard, setActiveCard] = useState<string | null>(null);
  const [touching, setTouching] = useState(false);
  const [showDown, setShowDown] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [viewer, setViewer] = useState<{ images: KwameImage[]; index: number } | null>(null);

  const list = useRef<FlatList<KwameMessage>>(null);
  const here = useRef<{ lat: number; lng: number } | null>(null);
  const calendar = useRef<unknown[] | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Setup ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    useKwameSettingsStore.getState().load().then(() => useKwameSettingsStore.getState().syncFromAccount());
    useKwameStore.getState().hydrate().then(() => useKwameStore.getState().refreshList());
    (async () => {
      try {
        const { status } = await Location.getForegroundPermissionsAsync();
        if (status !== "granted") return;
        const last = await Location.getLastKnownPositionAsync();
        if (last) here.current = { lat: last.coords.latitude, lng: last.coords.longitude };
        const now = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        here.current = { lat: now.coords.latitude, lng: now.coords.longitude };
      } catch {}
    })();
    useKwameSettingsStore.getState().load().then(() => {
      if (!useKwameSettingsStore.getState().settings.sources.calendar) return;
      getUpcomingCalendarEvents().then((ev) => { calendar.current = ev.length ? ev : null; }).catch(() => {});
    });
    return () => {
      stopAudio();
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  const flash = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 1800);
  }, []);

  /** Where the rider is, the voice, the live trip and the calendar: sent with each message. */
  const extras = useCallback((): KwameExtras => {
    const nav = useNavStateStore.getState().snapshot;
    const onTrip = nav.tripStatus !== "IDLE" && nav.tripStatus !== "ARRIVED";
    const context: Record<string, unknown> = {};
    if (onTrip) {
      context.nav = {
        trip_status: nav.tripStatus, destination: nav.destination, next_instruction: nav.nextInstruction,
        segment_mode: nav.currentSegmentMode, current_line: nav.currentLine, stops_remaining: nav.stopsRemaining,
        current_stop: nav.currentStopName, remaining_m: nav.remainingDistanceM,
        eta: nav.etaIso ? new Date(nav.etaIso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : null,
      };
    }
    // What the rider switched off in "What Kwame knows" stays on the phone.
    const { sources } = useKwameSettingsStore.getState().settings;
    if (calendar.current && sources.calendar) context.calendar_events = calendar.current;
    return {
      lat: sources.location ? here.current?.lat : undefined,
      lng: sources.location ? here.current?.lng : undefined,
      voice_settings: voiceSettingsOf(),
      context: Object.keys(context).length ? context : undefined,
    };
  }, []);

  const toBottom = useCallback(() => list.current?.scrollToOffset({ offset: 0, animated: true }), []);

  const ask = useCallback((t: string) => {
    const clean = t.trim();
    if (!clean) return;
    stopAudio();
    setActiveCard(null);
    useKwameStore.getState().send({ text: clean }, extras());
    toBottom();
  }, [extras, toBottom]);

  const send = () => {
    const t = text.trim();
    if (editing) {
      if (!t) return;
      useKwameStore.getState().edit(editing, t, extras());
      setEditing(null);
      toBottom();
    } else if (photos.length) {
      stopAudio();
      setActiveCard(null);
      useKwameStore.getState().send({ text: t, images: photos }, extras());
      setPhotos([]);
      toBottom();
    } else {
      if (!t) return;
      ask(t);
    }
    setText("");
  };

  /** A voice message: Kwame answers with his voice, which plays by itself if the rider chose so. */
  const sendNote = (note: VoiceNote) => {
    stopAudio();
    useKwameStore.getState().send({ audio: note }, {
      ...extras(),
      onVoice: (id, url) => {
        if (useKwameSettingsStore.getState().settings.autoplayVoice && !useKwameAudio.getState().playingId) play(id, url, { rate: 1 });
      },
    });
    toBottom();
  };

  const sendVoice = useCallback(async (audio: VoiceNote, onAudio: (a: KwameAudioChunk) => void) => {
    await useKwameStore.getState().send({ audio }, { ...extras(), speak: true, audio_stream: true, onAudio });
  }, [extras]);

  /** Photos from the camera or the gallery: JPEG, ready to send. */
  const pickPhotos = async (from: "camera" | "library") => {
    const room = MAX_PHOTOS - photos.length;
    if (room <= 0) return flash(`Up to ${MAX_PHOTOS} photos a message`);
    try {
      const perm = from === "camera" ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) return flash(from === "camera" ? "The camera is off for Navigo" : "Photos are off for Navigo");
      const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], base64: true, quality: 0.7, exif: false };
      const res = from === "camera"
        ? await ImagePicker.launchCameraAsync(opts)
        : await ImagePicker.launchImageLibraryAsync({ ...opts, allowsMultipleSelection: room > 1, selectionLimit: room });
      if (res.canceled) return;
      const ok = res.assets.filter((a) => a.base64 && a.base64.length <= MAX_PHOTO_B64);
      if (ok.length < res.assets.length) flash("A photo was too big to send");
      setPhotos((p) => [...p, ...ok.map((a) => ({ base64: a.base64 as string, uri: a.uri, width: a.width, height: a.height }))].slice(0, MAX_PHOTOS));
    } catch {
      flash("Couldn't add the photo");
    }
  };

  // ── Live maps: the latest answer's map, and the one tapped ──────────────────
  const latestMapCard = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const c = messages[i].role === "assistant" ? messages[i].cards.find(hasMap) : undefined;
      if (c) return c.id;
    }
    return null;
  }, [messages]);
  const liveIds = [latestMapCard, activeCard].filter(Boolean).join(",");

  // Card actions stay the same objects (cards are memoised); they read the latest through a ref.
  const latest = useRef({ ask, flash });
  latest.current = { ask, flash };
  const cardCache = useRef(new Map<string, CardActions>());
  const cardActions = useCallback((card: KwameCard): CardActions => {
    let a = cardCache.current.get(card.id);
    if (!a) {
      a = {
        onActivate: () => { Haptics.selectionAsync(); setActiveCard(card.id); },
        onExpand: () => { Haptics.selectionAsync(); setMapCard(card); },
        onTouching: (t) => setTouching(t),
        onOpenPlace: (p) => setPlace(p),
        onAsk: (t) => latest.current.ask(t),
      };
      cardCache.current.set(card.id, a);
    }
    return a;
  }, []);

  // ── Message actions ─────────────────────────────────────────────────────────
  const handlers = useMemo<RowHandlers>(() => ({
    cardActions,
    onAsk: (t) => latest.current.ask(t),
    onCopy: async (m) => {
      await Clipboard.setStringAsync(m.text);
      latest.current.flash("Copied");
    },
    onReadAloud: (m) => readAloud(m.id, m.text, voiceSettingsOf(), m.voice?.url),
    onFeedback: (m, value) => {
      if (value !== -1) {
        useKwameStore.getState().feedback(m.id, value);
        if (value === 1) latest.current.flash("Thanks for telling us");
        return;
      }
      setMenu({
        title: "What was wrong?",
        subtitle: "It helps us fix Kwame's answers.",
        actions: REASONS.map((r) => ({
          label: r.label, icon: r.icon,
          run: () => { useKwameStore.getState().feedback(m.id, -1, r.value); latest.current.flash("Thanks. We'll look at it"); },
        })),
      });
    },
    onRegenerate: () => { stopAudio(); useKwameStore.getState().regenerate(extras()); },
    onShare: async (m) => {
      const routes = m.cards.find((c) => c.type === "routes");
      if (routes?.type === "routes") return shareJourney(routes);
      const places = m.cards.find((c) => c.type === "places");
      if (places?.type === "places" && places.items.length === 1) {
        const p = places.items[0];
        return shareLink(p.name, await placeLink({ id: p.id, name: p.name, lat: p.lat, lng: p.lng, address: p.address, category: p.category }));
      }
      Share.share({ message: `${m.text.replace(/\*\*/g, "")}\n\nKwame, on Navigo` }).catch(() => {});
    },
    onUserMenu: (m) => {
      const actions: SheetAction[] = [];
      if (!m.voice && !m.images?.length && !m.id.startsWith("local-") && !useKwameStore.getState().streaming) {
        actions.push({ label: "Edit", icon: "create-outline", hint: "Kwame answers again from here", run: () => { setEditing(m.id); setText(m.text); } });
      }
      if (m.text) actions.push({ label: "Copy", icon: "copy-outline", run: async () => { await Clipboard.setStringAsync(m.text); latest.current.flash("Copied"); } });
      if (actions.length) setMenu({ actions });
    },
    onPlayVoice: (m) => {
      const uri = m.voice?.uri ?? m.voice?.url;
      if (!uri) return;
      if (useKwameAudio.getState().playingId === m.id) stopAudio();
      else play(m.id, uri);
    },
    onOpenPhoto: (images, index) => setViewer({ images, index }),
    onVariant: (i) => useKwameStore.getState().showVariant(i),
  }), [cardActions, extras]);

  // ── "+": a photo, your location, a saved place ──────────────────────────────
  const openPlus = () => {
    setMenu({
      title: "Add to your message",
      actions: [
        // After the sheet has gone: the picker is a screen of its own.
        { label: "Camera", icon: "camera-outline", hint: "A stage, a route board, a fare board", run: () => setTimeout(() => pickPhotos("camera"), 350) },
        { label: "Photos", icon: "images-outline", hint: `Up to ${MAX_PHOTOS}: a screenshot, a place, a sign`, run: () => setTimeout(() => pickPhotos("library"), 350) },
        {
          label: "Share my location", icon: "locate", hint: "Kwame plans from exactly where you are",
          run: async () => {
            try {
              const perm = await Location.requestForegroundPermissionsAsync();
              if (perm.status !== "granted") return flash("Location is off for Navigo");
              const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
              here.current = { lat: pos.coords.latitude, lng: pos.coords.longitude };
              const found = await Location.reverseGeocodeAsync({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }).catch(() => []);
              const g = found[0];
              const label = [g?.name && g.name !== g?.street ? g.name : null, g?.street, g?.district ?? g?.subregion].filter(Boolean).slice(0, 2).join(", ");
              setText((t) => `${label ? `I'm at ${label}. ` : "I'm here. "}${t}`);
            } catch {
              flash("Couldn't find where you are");
            }
          },
        },
        {
          label: "A saved place", icon: "bookmark-outline", hint: "Home, work, or one of your lists",
          run: () => {
            const saved = useSavedStore.getState().places.filter((p) => p.type === "location");
            if (!saved.length) return flash("You haven't saved any places yet");
            const sorted = [...saved].sort((a, b) => (a.pin ? 0 : 1) - (b.pin ? 0 : 1)).slice(0, 8);
            // After this sheet has gone (one sheet at a time).
            setTimeout(() => setMenu({
              title: "Your saved places",
              actions: sorted.map((p) => ({
                label: p.name,
                icon: (p.pin === "home" ? "home" : p.pin === "work" ? "briefcase" : "bookmark") as IconName,
                run: () => setText((t) => (t.trim() ? `${t.trim()} ${p.name}` : `Take me to ${p.name}`)),
              })),
            }), 350);
          },
        },
      ],
    });
  };

  // ── List ───────────────────────────────────────────────────────────────────
  const data = useMemo(() => [...messages].reverse(), [messages]);
  const lastAnswerId = useMemo(() => data.find((m) => m.role === "assistant")?.id ?? null, [data]);
  const empty = messages.length === 0 && !loadingConversation;

  const renderItem = useCallback(({ item }: { item: KwameMessage }) => (
    <MessageRow
      m={item}
      C={C}
      width={width}
      isLastAnswer={item.id === lastAnswerId}
      streaming={streaming?.id === item.id}
      tool={streaming?.id === item.id ? streaming.tool : null}
      liveIds={liveIds}
      variants={item.id === lastAnswerId && variants ? { index: variants.index, total: variants.list.length } : null}
      h={handlers}
    />
  ), [C, width, lastAnswerId, streaming, liveIds, variants, handlers]);

  const failureRow = failure ? (
    <Animated.View entering={FadeIn.duration(160)} style={[s.failure, { backgroundColor: C.dark ? "rgba(220,38,38,0.12)" : "#FEF2F2" }]}>
      <Icon name={failure.code === "offline" ? "cloud-offline-outline" : "alert-circle-outline"} size={18} color={RED} />
      <Text style={[s.failureText, { color: C.text }]}>{failure.message}</Text>
      {failure.retry && (
        <Pressable onPress={() => { Haptics.selectionAsync(); failure.retry?.(); }} style={[s.retry, { backgroundColor: C.card }]} accessibilityRole="button">
          <Text style={[s.retryText, { color: C.text }]}>Try again</Text>
        </Pressable>
      )}
    </Animated.View>
  ) : null;

  const startNew = () => {
    Haptics.selectionAsync();
    stopAudio();
    setEditing(null);
    setText("");
    setActiveCard(null);
    useKwameStore.getState().newChat();
  };

  return (
    <View style={[s.screen, { backgroundColor: C.bg, paddingTop: insets.top }]}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        {/* Header: chats, the title (tap to rename), new chat */}
        <View style={s.header}>
          <View style={s.headerSide}>
            <Pressable onPress={() => router.back()} hitSlop={8} style={s.headerBtn} accessibilityRole="button" accessibilityLabel="Close Kwame">
              <Icon name="chevron-down" size={22} color={C.text} />
            </Pressable>
            <Pressable onPress={() => { Haptics.selectionAsync(); setDrawer(true); }} hitSlop={8} style={s.headerBtn} accessibilityRole="button" accessibilityLabel="Your chats">
              <Icon name="menu" size={22} color={C.text} />
            </Pressable>
          </View>
          {renaming != null && conversationId ? (
            <TextInput
              autoFocus
              value={renaming}
              onChangeText={setRenaming}
              onSubmitEditing={() => { useKwameStore.getState().rename(conversationId, renaming); setRenaming(null); }}
              onBlur={() => setRenaming(null)}
              returnKeyType="done"
              maxLength={120}
              style={[s.titleInput, { color: C.text, backgroundColor: C.field }]}
              accessibilityLabel="Rename this chat"
            />
          ) : (
            <Pressable
              onPress={() => conversationId && setRenaming(title ?? "")}
              disabled={!conversationId}
              style={s.titleBox}
              accessibilityRole="button"
              accessibilityHint={conversationId ? "Tap to rename" : undefined}
            >
              <Text style={[s.title, { color: C.text }]} numberOfLines={1}>{conversationId ? title || "New chat" : "Kwame"}</Text>
            </Pressable>
          )}
          <View style={[s.headerSide, { justifyContent: "flex-end" }]}>
            <Pressable onPress={startNew} disabled={!messages.length} hitSlop={8} style={s.headerBtn} accessibilityRole="button" accessibilityLabel="New chat">
              <Icon name="create-outline" size={22} color={messages.length ? C.text : C.line} />
            </Pressable>
          </View>
        </View>

        {/* Messages */}
        <View style={{ flex: 1 }}>
          {empty ? (
            <>
              <Greeting C={C} onAsk={ask} />
              {failureRow}
            </>
          ) : loadingConversation && !messages.length ? (
            <View style={s.loading}><ActivityIndicator color={ORANGE} /></View>
          ) : (
            <FlatList
              ref={list}
              inverted
              data={data}
              keyExtractor={(m) => m.id}
              renderItem={renderItem}
              scrollEnabled={!touching}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="interactive"
              ListHeaderComponent={failureRow}
              contentContainerStyle={{ paddingVertical: 10 }}
              onScroll={(e) => {
                const far = e.nativeEvent.contentOffset.y > 400;
                if (far !== showDown) setShowDown(far);
              }}
              scrollEventThrottle={100}
              windowSize={9}
            />
          )}

          {showDown && !empty && (
            <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(120)} style={s.downWrap}>
              <Pressable onPress={toBottom} style={[s.down, { backgroundColor: C.card, borderColor: C.line, shadowColor: C.shadow }]} accessibilityRole="button" accessibilityLabel="Go to the latest message">
                <Icon name="arrow-down" size={18} color={C.text} />
              </Pressable>
            </Animated.View>
          )}

          {toast && (
            <Animated.View entering={FadeIn.duration(140)} exiting={FadeOut.duration(140)} style={[s.toast, { backgroundColor: C.text }]} pointerEvents="none">
              <Text style={[s.toastText, { color: C.bg }]}>{toast}</Text>
            </Animated.View>
          )}
        </View>

        <Composer
          C={C}
          value={text}
          onChangeText={setText}
          photos={editing ? [] : photos}
          onRemovePhoto={(i) => setPhotos((p) => p.filter((_, j) => j !== i))}
          streaming={!!streaming}
          editing={!!editing}
          onCancelEdit={() => { setEditing(null); setText(""); }}
          onSend={send}
          onStop={() => useKwameStore.getState().stop()}
          onVoiceNote={sendNote}
          onPlus={openPlus}
          onVoiceMode={() => { stopAudio(); setVoice(true); }}
          bottomInset={insets.bottom}
        />
      </KeyboardAvoidingView>

      <KwameDrawer visible={drawer} C={C} onClose={() => setDrawer(false)} />
      <KwamePlaceSheet place={place} C={C} onClose={() => setPlace(null)} onAsk={ask} />
      <KwameMapModal card={mapCard} C={C} onClose={() => setMapCard(null)} onAsk={ask} />
      <VoiceMode visible={voice} C={C} onClose={() => setVoice(false)} sendVoice={sendVoice} />
      <KwamePhotoViewer photos={viewer} onClose={() => setViewer(null)} />
      <ActionSheet visible={!!menu} title={menu?.title} subtitle={menu?.subtitle} actions={menu?.actions ?? []} onClose={() => setMenu(null)} />
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, height: 52 },
  headerSide: { flexDirection: "row", alignItems: "center", width: 92 },
  headerBtn: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  titleBox: { flex: 1, alignItems: "center", paddingHorizontal: 6 },
  title: { fontSize: 16, fontWeight: "800" },
  titleInput: { flex: 1, fontSize: 15.5, fontWeight: "700", textAlign: "center", height: 38, borderRadius: 12, paddingHorizontal: 10 },
  loading: { flex: 1, alignItems: "center", justifyContent: "center" },
  failure: { flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: 16, marginVertical: 8, padding: 12, borderRadius: 14 },
  failureText: { flex: 1, fontSize: 14, lineHeight: 19 },
  retry: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14 },
  retryText: { fontSize: 13.5, fontWeight: "800" },
  downWrap: { position: "absolute", bottom: 10, alignSelf: "center" },
  down: {
    width: 40, height: 40, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, alignItems: "center", justifyContent: "center",
    shadowOpacity: 0.14, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 4,
  },
  toast: { position: "absolute", bottom: 14, alignSelf: "center", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16 },
  toastText: { fontSize: 13.5, fontWeight: "700" },
});
