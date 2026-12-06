// components/app/place/ReviewMedia.tsx
//
// The photos and short videos on a review: a row of thumbnails (a video
// shows its poster, a play mark and its length; yours waiting for the team's
// check say so), and a full-screen viewer that swipes between them and plays
// videos (expo-video). Others' media can be reported from the viewer.
import React, { useRef, useState } from "react";
import { Dimensions, FlatList, Modal, Pressable, StatusBar, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/icons/Icon";
import { ContentMenuButton } from "@/components/moderation/ContentMenuButton";
import { useIsHidden } from "@/store/moderationStore";
import type { PlaceReviewMedia } from "@/services/places";

const { width: SW, height: SH } = Dimensions.get("window");

export function formatClip(seconds: number | null | undefined): string {
  if (seconds == null) return "";
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function MediaStrip({ media, own, bg }: { media: PlaceReviewMedia[]; own?: boolean; bg: string }) {
  const isHidden = useIsHidden();
  const items = media.filter((m) => !isHidden("place_photo", m.id));
  const [open, setOpen] = useState<number | null>(null);
  if (!items.length) return null;
  return (
    <>
      <View style={s.strip}>
        {items.slice(0, 4).map((m, i) => {
          const thumb = m.type === "video" ? m.poster_url : m.url;
          const more = i === 3 && items.length > 4 ? items.length - 4 : 0;
          return (
            <Pressable
              key={m.id}
              onPress={() => setOpen(i)}
              style={[s.thumb, { backgroundColor: bg }]}
              accessibilityRole="imagebutton"
              accessibilityLabel={`${m.type === "video" ? "Video" : "Photo"} ${i + 1} of ${items.length}`}
            >
              {thumb ? <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} /> : null}
              {m.type === "video" && (
                <View style={s.videoMark}>
                  <Icon name="play" size={10} color="#FFFFFF" />
                  {m.duration != null && <Text style={s.videoTime}>{formatClip(m.duration)}</Text>}
                </View>
              )}
              {own && m.status === "pending" && (
                <View style={s.pending}><Text style={s.pendingText}>Checking</Text></View>
              )}
              {more > 0 && (
                <View style={s.more}><Text style={s.moreText}>+{more}</Text></View>
              )}
            </Pressable>
          );
        })}
      </View>
      {open != null && <MediaViewer media={items} start={open} own={own} onClose={() => setOpen(null)} />}
    </>
  );
}

export function MediaViewer({ media, start, own, onClose }: { media: PlaceReviewMedia[]; start: number; own?: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(start);
  const list = useRef<FlatList<PlaceReviewMedia>>(null);
  const current = media[index];
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent supportedOrientations={["portrait"]}>
      <StatusBar barStyle="light-content" />
      <View style={s.viewer}>
        <FlatList
          ref={list}
          data={media}
          horizontal
          pagingEnabled
          initialScrollIndex={start}
          getItemLayout={(_, i) => ({ length: SW, offset: SW * i, index: i })}
          showsHorizontalScrollIndicator={false}
          keyExtractor={(m) => String(m.id)}
          onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / SW))}
          renderItem={({ item, index: i }) => (
            <View style={s.page}>
              {item.type === "video" ? (
                <VideoPage media={item} active={i === index} />
              ) : (
                <Image source={{ uri: item.url }} style={s.full} contentFit="contain" transition={150} />
              )}
            </View>
          )}
        />
        <View style={[s.top, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
          <Text style={s.counter}>{media.length > 1 ? `${index + 1} / ${media.length}` : ""}</Text>
          <View style={s.topRight}>
            {!own && current && (
              <ContentMenuButton
                target={{ type: "place_photo", id: String(current.id), noun: current.type === "video" ? "video" : "photo" }}
                color="#FFFFFF"
                onPhoto
              />
            )}
            <Pressable onPress={onClose} hitSlop={12} style={s.close} accessibilityRole="button" accessibilityLabel="Close">
              <Icon name="close" size={20} color="#FFFFFF" />
            </Pressable>
          </View>
        </View>
        {own && current?.status === "pending" && (
          <View style={[s.bottomNote, { paddingBottom: insets.bottom + 16 }]}>
            <Text style={s.bottomNoteText}>Only you see this until the Navigo team has checked it.</Text>
          </View>
        )}
      </View>
    </Modal>
  );
}

/** One video page: plays while it's the page on screen, with the system controls. */
function VideoPage({ media, active }: { media: PlaceReviewMedia; active: boolean }) {
  const player = useVideoPlayer(media.url, (p) => {
    p.loop = true;
  });
  React.useEffect(() => {
    if (active) player.play();
    else player.pause();
  }, [active, player]);
  return (
    <VideoView
      player={player}
      style={s.full}
      contentFit="contain"
      nativeControls
      fullscreenOptions={{ enable: false }}
      allowsPictureInPicture={false}
    />
  );
}

const s = StyleSheet.create({
  strip: { flexDirection: "row", gap: 6 },
  thumb: { width: 64, height: 64, borderRadius: 10, overflow: "hidden" },
  videoMark: {
    position: "absolute", left: 4, bottom: 4, flexDirection: "row", alignItems: "center", gap: 3,
    paddingHorizontal: 5, paddingVertical: 2, borderRadius: 6, backgroundColor: "rgba(0,0,0,0.6)",
  },
  videoTime: { color: "#FFFFFF", fontSize: 10, fontWeight: "700", fontVariant: ["tabular-nums"] },
  pending: { position: "absolute", top: 4, left: 4, right: 4, alignItems: "center", paddingVertical: 2, borderRadius: 6, backgroundColor: "rgba(17,24,39,0.7)" },
  pendingText: { color: "#FFFFFF", fontSize: 9.5, fontWeight: "700" },
  more: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center" },
  moreText: { color: "#FFFFFF", fontSize: 16, fontWeight: "800" },
  viewer: { flex: 1, backgroundColor: "#000000" },
  page: { width: SW, height: SH, justifyContent: "center" },
  full: { width: SW, height: SH },
  top: { position: "absolute", top: 0, left: 0, right: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16 },
  topRight: { flexDirection: "row", alignItems: "center", gap: 10 },
  counter: { color: "#FFFFFF", fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] },
  close: { width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.16)", alignItems: "center", justifyContent: "center" },
  bottomNote: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center", paddingHorizontal: 24 },
  bottomNoteText: { color: "rgba(255,255,255,0.85)", fontSize: 13, textAlign: "center" },
});
