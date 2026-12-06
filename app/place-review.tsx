// app/place-review.tsx
//
// Review a place, or just add photos of it: the composer behind the place
// sheet's "Review" button. ?type=poi&id=&name=&mode=review|photos
//
//   - Write a review: the stars (the details this kind of place is rated on
//     appear once you've rated), a few words, and up to 8 photos or short
//     videos (30 s) attached to the review.
//   - Just photos: photos of the place on their own, with an optional caption.
//
// The review posts first (it's live at once); the attachments then upload one
// by one with their progress. A failed upload stays on screen with "Retry",
// and the review isn't posted twice. Photos and videos show once the Navigo
// team has checked them; their points come then.
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Dimensions,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
} from "react-native";
import Animated, { FadeIn, FadeInDown, FadeOut, LinearTransition } from "react-native-reanimated";
import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import * as VideoThumbnails from "expo-video-thumbnails";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, type IconName } from "@/components/icons/Icon";
import { PressableScale } from "@/components/ui/PressableScale";
import { useActionSheet } from "@/components/ui/ActionSheet";
import { Stars } from "@/components/app/stop/StopReviewForm";
import { aspectLabel, RATING_WORDS } from "@/components/app/place/aspects";
import { formatClip } from "@/components/app/place/ReviewMedia";
import { placeReviewsKey } from "@/components/app/place/PlaceReviewsTab";
import { useAuthStore } from "@/store/authStore";
import { showReward } from "@/store/rewardStore";
import { CONTRIBUTION_POINTS } from "@/services/contribution";
import {
  fetchPlaceReviews,
  MAX_MEDIA_PER_REVIEW,
  MAX_VIDEO_BYTES,
  MAX_VIDEO_SECONDS,
  submitPlaceReview,
  uploadPlaceMedia,
  type MediaUpload,
  type PlaceType,
} from "@/services/places";

const ORANGE = "#FF6F00";
const AMBER = "#F59E0B";
const GREEN = "#16A34A";
const MAX_TEXT = 1000;
const MAX_PHOTOS_ALONE = 10;
const MEDIA_POINTS = CONTRIBUTION_POINTS.stop_photo; // the api's place_photo: the same 5
const { width: SW } = Dimensions.get("window");
const GRID = Math.floor((SW - 32 - 16) / 3);

type Mode = "review" | "photos";
type Item = MediaUpload & { key: string; status: "ready" | "uploading" | "done" | "failed"; progress: number };

function palette(dark: boolean) {
  return {
    bg: dark ? "#0F0F10" : "#F6F7F8",
    card: dark ? "#1C1C1F" : "#FFFFFF",
    text: dark ? "#F4F4F5" : "#111827",
    sub: dark ? "#A1A1AA" : "#6B7280",
    line: dark ? "#2A2A2F" : "#EEF0F3",
    field: dark ? "#27272A" : "#F3F4F6",
    seg: dark ? "#1C1C1F" : "#ECEEF1",
    segOn: dark ? "#3F3F46" : "#FFFFFF",
  };
}
type P = ReturnType<typeof palette>;

export default function PlaceReviewScreen() {
  const params = useLocalSearchParams<{ type?: string; id?: string; name?: string; mode?: string }>();
  const type: PlaceType = params.type === "stop" ? "stop" : "poi";
  const id = String(params.id ?? "");
  const name = String(params.name ?? "this place");
  const router = useRouter();
  const qc = useQueryClient();
  const insets = useSafeAreaInsets();
  const C = palette(useColorScheme() === "dark");
  const meId = useAuthStore((st) => st.user?.id);
  const sheet = useActionSheet();

  const [mode, setMode] = useState<Mode>(params.mode === "photos" ? "photos" : "review");
  const [aspects, setAspects] = useState<string[]>([]);
  const [rating, setRating] = useState(0);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [text, setText] = useState("");
  const [caption, setCaption] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [editing, setEditing] = useState(false);
  const [attached, setAttached] = useState(0); // already on your review
  const [reviewId, setReviewId] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);

  // Rewriting: start from your review as it is.
  useEffect(() => {
    if (!id) return;
    fetchPlaceReviews(type, id, 1)
      .then((r) => {
        setAspects(r.aspects ?? []);
        if (!r.mine) return;
        setEditing(true);
        setRating(r.mine.rating);
        setScores(r.mine.aspects ?? {});
        setText(r.mine.text ?? "");
        const own = r.data.find((x) => meId != null && x.user?.id === meId);
        if (own) setAttached(own.media?.length ?? 0);
      })
      .catch(() => {});
  }, [type, id, meId]);

  const limit = mode === "review" ? Math.max(0, MAX_MEDIA_PER_REVIEW - attached) : MAX_PHOTOS_ALONE;
  const shown = mode === "review" ? items : items.filter((i) => i.kind === "photo");
  const pendingItems = shown.filter((i) => i.status !== "done");
  const touched = rating > 0 || !!text.trim() || items.length > 0 || !!caption.trim();

  // ── Leaving ───────────────────────────────────────────────────────────────
  const close = useCallback(() => {
    if (busy) return;
    if (!touched || (!dirty && !pendingItems.length)) return router.back();
    Alert.alert(mode === "review" ? "Discard your review?" : "Discard these photos?", "What you've added here will be lost.", [
      { text: "Keep editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: () => router.back() },
    ]);
  }, [busy, touched, dirty, pendingItems.length, mode, router]);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, [close]);

  // ── Ratings and words ─────────────────────────────────────────────────────
  const rate = (n: number) => {
    Haptics.selectionAsync();
    setRating(n);
    setDirty(true);
    // Untouched details follow the overall rating (one-tap reviews).
    setScores((x) => Object.fromEntries(aspects.map((a) => [a, x[a] || n])));
  };

  // ── Picking photos and videos ─────────────────────────────────────────────
  const update = (key: string, patch: Partial<Item>) =>
    setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  const addAssets = async (assets: ImagePicker.ImagePickerAsset[]) => {
    let tooLong = 0;
    let tooBig = 0;
    const room = limit - shown.length;
    const next: Item[] = [];
    for (const a of assets) {
      if (next.length >= room) break;
      if (a.type === "video") {
        if (mode !== "review") continue;
        const seconds = a.duration != null ? a.duration / 1000 : null;
        if (seconds != null && seconds > MAX_VIDEO_SECONDS + 0.5) { tooLong++; continue; }
        if (a.fileSize != null && a.fileSize > MAX_VIDEO_BYTES) { tooBig++; continue; }
        let posterUri: string | null = null;
        try {
          posterUri = (await VideoThumbnails.getThumbnailAsync(a.uri, { time: 0, quality: 0.7 })).uri;
        } catch {
          // No poster: the tile and the review show a plain video mark.
        }
        next.push({ key: a.uri, uri: a.uri, kind: "video", mimeType: a.mimeType, fileName: a.fileName, posterUri, duration: seconds, status: "ready", progress: 0 });
      } else {
        next.push({ key: a.uri, uri: a.uri, kind: "photo", mimeType: a.mimeType, fileName: a.fileName, status: "ready", progress: 0 });
      }
    }
    if (next.length) {
      Haptics.selectionAsync();
      setItems((xs) => [...xs, ...next.filter((n) => !xs.some((x) => x.key === n.key))]);
      setDirty(true);
    }
    if (tooLong || tooBig) {
      Alert.alert(
        tooLong ? "That video is too long" : "That video is too big",
        tooLong
          ? `Videos can be ${MAX_VIDEO_SECONDS} seconds at most. Trim it in your gallery, or record a short one here.`
          : "Videos can be 60 MB at most. Record a shorter one, or trim it in your gallery."
      );
    }
  };

  const pick = async (from: "photo" | "video" | "library") => {
    if (shown.length >= limit) return;
    const perm = from === "library" ? await ImagePicker.requestMediaLibraryPermissionsAsync() : await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        from === "library" ? "Allow access to your photos" : "Allow the camera",
        `Navigo needs it to add ${mode === "review" ? "photos and videos" : "photos"} of ${name}. You can allow it in your phone's settings.`
      );
      return;
    }
    const res =
      from === "library"
        ? await ImagePicker.launchImageLibraryAsync({
            mediaTypes: mode === "review" ? ["images", "videos"] : ["images"],
            allowsMultipleSelection: true,
            selectionLimit: Math.max(1, limit - shown.length),
            quality: 0.8,
            videoMaxDuration: MAX_VIDEO_SECONDS,
          })
        : from === "video"
        ? await ImagePicker.launchCameraAsync({
            mediaTypes: ["videos"],
            videoMaxDuration: MAX_VIDEO_SECONDS,
            videoQuality: ImagePicker.UIImagePickerControllerQualityType.Medium,
          })
        : await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.8 });
    if (!res.canceled && res.assets?.length) await addAssets(res.assets);
  };

  const openAdd = () => {
    Haptics.selectionAsync();
    sheet.open(mode === "review" ? "Add photos or a video" : "Add photos", [
      { label: "Take a photo", icon: "camera-outline", run: () => pick("photo") },
      ...(mode === "review"
        ? [{ label: "Record a video", icon: "videocam-outline" as IconName, hint: `Up to ${MAX_VIDEO_SECONDS} seconds`, run: () => pick("video") }]
        : []),
      { label: "Choose from your gallery", icon: "images-outline", hint: `Up to ${limit - shown.length} more`, run: () => pick("library") },
    ]);
  };

  const remove = (key: string) => {
    Haptics.selectionAsync();
    setItems((xs) => xs.filter((x) => x.key !== key));
  };

  // ── Sending ───────────────────────────────────────────────────────────────
  const canSend = mode === "review" ? rating > 0 : shown.length > 0;
  const uploading = items.find((i) => i.status === "uploading");
  const doneCount = shown.filter((i) => i.status === "done").length;

  const send = async () => {
    if (!canSend || busy) return;
    setBusy(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    let posted: Awaited<ReturnType<typeof submitPlaceReview>> | null = null;
    try {
      let rid = reviewId;
      if (mode === "review" && (rid == null || dirty)) {
        posted = await submitPlaceReview(type, id, { rating, aspects: scores, text: text.trim() || undefined });
        rid = posted.data.id;
        setReviewId(rid);
        setDirty(false);
      }

      let sent = 0;
      let failed = 0;
      for (const item of shown) {
        if (item.status === "done") continue;
        update(item.key, { status: "uploading", progress: 0 });
        try {
          await uploadPlaceMedia(type, id, item, {
            reviewId: mode === "review" ? rid : null,
            caption: mode === "photos" ? caption.trim() || undefined : undefined,
            onProgress: (p) => update(item.key, { progress: p }),
          });
          update(item.key, { status: "done", progress: 1 });
          sent++;
        } catch {
          update(item.key, { status: "failed" });
          failed++;
        }
      }

      qc.invalidateQueries({ queryKey: placeReviewsKey(type, id) });
      qc.invalidateQueries({ queryKey: type === "poi" ? ["poi", id] : ["place", "stop", id] });

      if (failed) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        Alert.alert(
          mode === "review" ? "Your review is posted" : `${sent} sent, ${failed} not`,
          `${failed === 1 ? "One photo or video" : `${failed} photos or videos`} couldn't be sent. Check your connection and tap Retry.`
        );
        return;
      }

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.back();
      showReward({
        points: posted?.points_awarded ?? 0,
        badges: posted?.new_badges,
        streak: posted?.streak_days ?? undefined,
        quests: posted?.quests_done ?? [],
        title: mode === "photos" ? (sent === 1 ? "Photo sent for review" : `${sent} photos sent for review`) : editing ? "Review updated" : "Review posted",
        pendingPoints: sent ? sent * MEDIA_POINTS : undefined,
      });
    } catch {
      Alert.alert("Couldn't send your review", "Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const retryLabel = pendingItems.some((i) => i.status === "failed") && (mode === "photos" || reviewId != null) && !dirty;
  const buttonLabel = busy
    ? uploading
      ? `Sending ${Math.min(doneCount + 1, shown.length)} of ${shown.length}…`
      : "Posting…"
    : retryLabel
    ? "Retry"
    : mode === "review"
    ? editing || reviewId != null ? "Update review" : "Post review"
    : shown.length > 1 ? `Send ${shown.length} photos` : "Send photo";

  const hint = mode === "review"
    ? shown.length
      ? `Shown with your first name. Photos and videos appear once the Navigo team has checked them (+${MEDIA_POINTS} points each).`
      : editing ? "Your review is updated for everyone." : "Shown with your first name, right away."
    : `They appear once the Navigo team has checked them. +${MEDIA_POINTS} Safiri Points each.`;

  const overall = uploading ? (doneCount + uploading.progress) / Math.max(1, shown.length) : 0;

  return (
    <View style={[s.root, { backgroundColor: C.bg }]}>
      {/* Header */}
      <View style={[s.header, { paddingTop: insets.top + 6, borderBottomColor: C.line }]}>
        <PressableScale onPress={close} hitSlop={10} style={[s.headerBtn, { backgroundColor: C.field }]} accessibilityRole="button" accessibilityLabel="Close">
          <Icon name="close" size={18} color={C.text} />
        </PressableScale>
        <View style={s.headerText}>
          <Text style={[s.headerTitle, { color: C.text }]} numberOfLines={1}>{name}</Text>
          <Text style={[s.headerSub, { color: C.sub }]} numberOfLines={1}>
            {mode === "review" ? (editing ? "Editing your review" : "Your review") : "Your photos"}
          </Text>
        </View>
        <View style={s.headerBtn} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {/* What you're here to do */}
          <View style={[s.segment, { backgroundColor: C.seg }]}>
            {([
              { key: "review", label: "Write a review", icon: "star" },
              { key: "photos", label: "Just photos", icon: "camera" },
            ] as const).map((m) => {
              const on = mode === m.key;
              return (
                <Pressable
                  key={m.key}
                  onPress={() => { if (!busy && !on) { Haptics.selectionAsync(); setMode(m.key); } }}
                  style={[s.segBtn, on && [s.segOn, { backgroundColor: C.segOn }]]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                >
                  <Icon name={on ? m.icon : (`${m.icon}-outline` as IconName)} size={15} color={on ? (m.key === "review" ? AMBER : ORANGE) : C.sub} />
                  <Text style={[s.segText, { color: on ? C.text : C.sub }]}>{m.label}</Text>
                </Pressable>
              );
            })}
          </View>

          {mode === "review" ? (
            <Animated.View key="review" entering={FadeIn.duration(180)} style={s.stack}>
              {/* Stars */}
              <View style={[s.card, s.rateCard, { backgroundColor: C.card }]}>
                <Text style={[s.question, { color: C.text }]}>How was it?</Text>
                <Stars value={rating} onSet={rate} size={40} idle={C.sub} />
                <Text style={[s.word, { color: rating ? AMBER : C.sub }]}>{rating ? RATING_WORDS[rating] : "Tap a star"}</Text>
              </View>

              {/* The details, once rated */}
              {rating > 0 && aspects.length > 0 && (
                <Animated.View entering={FadeInDown.duration(220)} style={[s.card, { backgroundColor: C.card }]}>
                  <Text style={[s.cardLabel, { color: C.sub }]}>THE DETAILS · OPTIONAL</Text>
                  {aspects.map((a, i) => (
                    <View key={a} style={[s.aspectRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line }]}>
                      <Text style={[s.aspect, { color: C.text }]}>{aspectLabel(a)}</Text>
                      <Stars
                        value={scores[a] ?? 0}
                        onSet={(n) => { Haptics.selectionAsync(); setScores((x) => ({ ...x, [a]: n })); setDirty(true); }}
                        size={22}
                        idle={C.sub}
                      />
                    </View>
                  ))}
                </Animated.View>
              )}

              {/* Words */}
              <View style={[s.card, { backgroundColor: C.card }]}>
                <Text style={[s.cardLabel, { color: C.sub }]}>TELL THE NEXT PERSON · OPTIONAL</Text>
                <TextInput
                  value={text}
                  onChangeText={(t) => { setText(t); setDirty(true); }}
                  placeholder="Which gate to use, how busy it gets, what's good…"
                  placeholderTextColor={C.sub}
                  multiline
                  maxLength={MAX_TEXT}
                  style={[s.textArea, { backgroundColor: C.field, color: C.text }]}
                />
                {text.length > MAX_TEXT * 0.8 && <Text style={[s.counter, { color: C.sub }]}>{text.length}/{MAX_TEXT}</Text>}
              </View>

              {/* Photos and videos */}
              <View style={[s.card, { backgroundColor: C.card }]}>
                <View style={s.mediaHead}>
                  <Text style={[s.cardLabel, { color: C.sub, marginBottom: 0 }]}>PHOTOS & VIDEOS · OPTIONAL</Text>
                  {(shown.length > 0 || attached > 0) && (
                    <Text style={[s.mediaCount, { color: C.sub }]}>{attached + shown.length}/{MAX_MEDIA_PER_REVIEW}</Text>
                  )}
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.mediaRow}>
                  {shown.length < limit && (
                    <PressableScale onPress={openAdd} disabled={busy} style={[s.addTile, { borderColor: ORANGE + "66", backgroundColor: ORANGE + "0D" }]} accessibilityRole="button" accessibilityLabel="Add photos or a video">
                      <Icon name="add" size={22} color={ORANGE} />
                      <Text style={s.addText}>Add</Text>
                    </PressableScale>
                  )}
                  {shown.map((it) => (
                    <MediaTile key={it.key} item={it} size={88} C={C} busy={busy}
                      onRemove={() => remove(it.key)} onRetry={() => update(it.key, { status: "ready" })} />
                  ))}
                </ScrollView>
                <Text style={[s.mediaHint, { color: C.sub }]}>
                  {limit === 0
                    ? `Your review already has ${MAX_MEDIA_PER_REVIEW} photos and videos.`
                    : `The entrance, the inside, the queue. Videos up to ${MAX_VIDEO_SECONDS} seconds.`}
                </Text>
              </View>
            </Animated.View>
          ) : (
            <Animated.View key="photos" entering={FadeIn.duration(180)} style={s.stack}>
              {shown.length === 0 ? (
                <View style={[s.card, s.hero, { backgroundColor: C.card, borderColor: C.line }]}>
                  <View style={[s.heroDisc, { backgroundColor: ORANGE + "18" }]}>
                    <Icon name="camera" size={28} color={ORANGE} />
                  </View>
                  <Text style={[s.heroTitle, { color: C.text }]}>Show the next rider the way in</Text>
                  <Text style={[s.heroSub, { color: C.sub }]}>The entrance, the gate, the sign, the inside. Clear, in daylight, without faces up close.</Text>
                  <View style={s.heroBtns}>
                    <PressableScale onPress={() => pick("photo")} style={[s.heroBtn, { backgroundColor: ORANGE }]}>
                      <Icon name="camera" size={17} color="#FFFFFF" />
                      <Text style={[s.heroBtnText, { color: "#FFFFFF" }]}>Camera</Text>
                    </PressableScale>
                    <PressableScale onPress={() => pick("library")} style={[s.heroBtn, { backgroundColor: C.field }]}>
                      <Icon name="images-outline" size={17} color={C.text} />
                      <Text style={[s.heroBtnText, { color: C.text }]}>Gallery</Text>
                    </PressableScale>
                  </View>
                </View>
              ) : (
                <>
                  <Animated.View layout={LinearTransition.duration(200)} style={s.grid}>
                    {shown.map((it) => (
                      <MediaTile key={it.key} item={it} size={GRID} C={C} busy={busy}
                        onRemove={() => remove(it.key)} onRetry={() => update(it.key, { status: "ready" })} />
                    ))}
                    {shown.length < limit && (
                      <PressableScale onPress={openAdd} disabled={busy} style={[s.addTile, { width: GRID, height: GRID, borderColor: ORANGE + "66", backgroundColor: ORANGE + "0D" }]} accessibilityRole="button" accessibilityLabel="Add photos">
                        <Icon name="add" size={24} color={ORANGE} />
                        <Text style={s.addText}>Add</Text>
                      </PressableScale>
                    )}
                  </Animated.View>
                  <View style={[s.card, { backgroundColor: C.card }]}>
                    <Text style={[s.cardLabel, { color: C.sub }]}>CAPTION · OPTIONAL</Text>
                    <TextInput
                      value={caption}
                      onChangeText={setCaption}
                      placeholder="Main gate, on Waiyaki Way"
                      placeholderTextColor={C.sub}
                      maxLength={200}
                      style={[s.input, { backgroundColor: C.field, color: C.text }]}
                    />
                  </View>
                </>
              )}
            </Animated.View>
          )}
        </ScrollView>

        {/* Send */}
        <View style={[s.footer, { backgroundColor: C.bg, borderTopColor: C.line, paddingBottom: Math.max(insets.bottom, 14) }]}>
          {uploading ? (
            <View style={[s.progressTrack, { backgroundColor: C.field }]}>
              <View style={[s.progressFill, { width: `${Math.round(overall * 100)}%` }]} />
            </View>
          ) : (
            <Text style={[s.hint, { color: C.sub }]}>{hint}</Text>
          )}
          <PressableScale
            onPress={send}
            disabled={!canSend || busy}
            style={[s.send, { backgroundColor: mode === "review" ? AMBER : ORANGE }, (!canSend || busy) && { opacity: busy ? 0.85 : 0.4 }]}
            accessibilityRole="button"
            accessibilityLabel={buttonLabel}
          >
            {busy && <ActivityIndicator color="#FFFFFF" size="small" />}
            <Text style={s.sendText}>{buttonLabel}</Text>
          </PressableScale>
        </View>
      </KeyboardAvoidingView>
      {sheet.element}
    </View>
  );
}

/** A picked photo or video: its picture, length, remove, then progress, done or retry. */
function MediaTile({ item, size, C, busy, onRemove, onRetry }: {
  item: Item; size: number; C: P; busy: boolean; onRemove: () => void; onRetry: () => void;
}) {
  const picture = item.kind === "video" ? item.posterUri : item.uri;
  return (
    <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(120)} style={[s.tile, { width: size, height: size, backgroundColor: C.field }]}>
      {picture ? (
        <Image source={{ uri: picture }} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} />
      ) : (
        <View style={s.tileEmpty}><Icon name="videocam" size={22} color={C.sub} /></View>
      )}
      {item.kind === "video" && (
        <View style={s.videoMark}>
          <Icon name="play" size={10} color="#FFFFFF" />
          {item.duration != null && <Text style={s.videoTime}>{formatClip(item.duration)}</Text>}
        </View>
      )}
      {item.status === "uploading" && (
        <View style={s.tileOverlay}>
          <View style={s.tileBar}><View style={[s.tileBarFill, { width: `${Math.round(item.progress * 100)}%` }]} /></View>
        </View>
      )}
      {item.status === "done" && (
        <View style={[s.badge, { backgroundColor: GREEN }]}><Icon name="checkmark" size={13} color="#FFFFFF" /></View>
      )}
      {item.status === "failed" && (
        <Pressable onPress={onRetry} style={[s.tileOverlay, s.failed]} accessibilityRole="button" accessibilityLabel="Send again">
          <Icon name="refresh" size={18} color="#FFFFFF" />
          <Text style={s.failedText}>Not sent</Text>
        </Pressable>
      )}
      {item.status === "ready" && !busy && (
        <Pressable onPress={onRemove} hitSlop={8} style={s.remove} accessibilityRole="button" accessibilityLabel="Remove">
          <Icon name="close" size={12} color="#FFFFFF" />
        </Pressable>
      )}
    </Animated.View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  headerBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  headerText: { flex: 1, alignItems: "center" },
  headerTitle: { fontSize: 16.5, fontWeight: "800", letterSpacing: -0.2 },
  headerSub: { fontSize: 12.5, marginTop: 1 },
  body: { padding: 16, paddingBottom: 28, gap: 14 },
  stack: { gap: 14 },
  segment: { flexDirection: "row", padding: 4, borderRadius: 14, gap: 4 },
  segBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 40, borderRadius: 11 },
  segOn: { shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  segText: { fontSize: 14, fontWeight: "700" },
  card: { borderRadius: 18, padding: 16 },
  cardLabel: { fontSize: 11, fontWeight: "800", letterSpacing: 0.6, marginBottom: 10 },
  rateCard: { alignItems: "center", gap: 10, paddingVertical: 22 },
  question: { fontSize: 18, fontWeight: "800", letterSpacing: -0.3 },
  word: { fontSize: 15, fontWeight: "800" },
  aspectRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 11 },
  aspect: { fontSize: 14.5, fontWeight: "600", flex: 1 },
  textArea: { minHeight: 110, borderRadius: 14, padding: 12, fontSize: 15, lineHeight: 21, textAlignVertical: "top" },
  counter: { fontSize: 11, textAlign: "right", marginTop: 6 },
  input: { height: 46, borderRadius: 12, paddingHorizontal: 12, fontSize: 15 },
  mediaHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  mediaCount: { fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] },
  mediaRow: { gap: 8 },
  mediaHint: { fontSize: 12.5, lineHeight: 17, marginTop: 10 },
  addTile: { width: 88, height: 88, borderRadius: 14, borderWidth: 1.5, borderStyle: "dashed", alignItems: "center", justifyContent: "center", gap: 2 },
  addText: { color: ORANGE, fontSize: 12.5, fontWeight: "700" },
  tile: { borderRadius: 14, overflow: "hidden" },
  tileEmpty: { flex: 1, alignItems: "center", justifyContent: "center" },
  videoMark: { position: "absolute", left: 6, bottom: 6, flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: "rgba(0,0,0,0.6)" },
  videoTime: { color: "#FFFFFF", fontSize: 10.5, fontWeight: "700", fontVariant: ["tabular-nums"] },
  tileOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.35)", justifyContent: "flex-end", padding: 8 },
  tileBar: { height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.35)", overflow: "hidden" },
  tileBarFill: { height: 4, borderRadius: 2, backgroundColor: "#FFFFFF" },
  failed: { backgroundColor: "rgba(220,38,38,0.72)", alignItems: "center", justifyContent: "center", gap: 3 },
  failedText: { color: "#FFFFFF", fontSize: 11, fontWeight: "800" },
  badge: { position: "absolute", top: 6, right: 6, width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  remove: { position: "absolute", top: 6, right: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" },
  hero: { alignItems: "center", gap: 8, paddingVertical: 28, borderWidth: StyleSheet.hairlineWidth },
  heroDisc: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  heroTitle: { fontSize: 17, fontWeight: "800", textAlign: "center", letterSpacing: -0.2 },
  heroSub: { fontSize: 13.5, lineHeight: 19, textAlign: "center", paddingHorizontal: 8 },
  heroBtns: { flexDirection: "row", gap: 10, marginTop: 10 },
  heroBtn: { flexDirection: "row", alignItems: "center", gap: 7, height: 44, paddingHorizontal: 18, borderRadius: 14 },
  heroBtnText: { fontSize: 14.5, fontWeight: "700" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  footer: { paddingHorizontal: 16, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, gap: 10 },
  hint: { fontSize: 12, lineHeight: 16, textAlign: "center" },
  progressTrack: { height: 6, borderRadius: 3, overflow: "hidden" },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: ORANGE },
  send: { height: 52, borderRadius: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  sendText: { color: "#FFFFFF", fontSize: 16, fontWeight: "800" },
});
