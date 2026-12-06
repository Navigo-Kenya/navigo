// components/app/place/PlaceReviewsTab.tsx
//
// A place's Navigo reviews, laid out like a stop's Reviews tab: the summary
// (average, count, what this kind of place is rated on), then every review
// with its photos and videos, 20 at a time. Writing one goes through the
// sheet's "Review" button (app/place-review). Reviews can be reported or
// their author blocked (the "⋯"); what you hid stays hidden.
import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, useColorScheme } from "react-native";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Icon } from "@/components/icons/Icon";
import { PressableScale } from "@/components/ui/PressableScale";
import { ContentMenuButton } from "@/components/moderation/ContentMenuButton";
import { useAuthStore } from "@/store/authStore";
import { useIsHidden, useModerationStore } from "@/store/moderationStore";
import { fetchPlaceReviews, REVIEWS_PAGE_SIZE, type PlaceReviewItem, type PlaceType } from "@/services/places";
import { Stars } from "../stop/StopReviewForm";
import { aspectLabel } from "./aspects";
import { MediaStrip } from "./ReviewMedia";

const ORANGE = "#FF6F00";
const AMBER = "#F59E0B";
const GREEN = "#16A34A";
const RED = "#DC2626";
const BLUE = "#2563EB";

function palette(dark: boolean) {
  return {
    text: dark ? "#F4F4F5" : "#111827",
    sub: dark ? "#A1A1AA" : "#6B7280",
    line: dark ? "#27272A" : "#EEF0F3",
    chip: dark ? "#27272A" : "#F1F5F9",
    bg: dark ? "#18181B" : "#FFFFFF",
    skeleton: dark ? "#27272A" : "#EEF0F3",
  };
}
type P = ReturnType<typeof palette>;

export const placeReviewsKey = (type: PlaceType, id: string) => ["place-reviews", type, id] as const;

function timeAgo(iso: string | null): string {
  if (!iso) return "";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days < 1) return "today";
  if (days < 7) return `${days}d ago`;
  if (days < 60) return `${Math.floor(days / 7)}w ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

/** The composer: a review (with photos and videos), or photos alone. */
export function openPlaceReview(router: ReturnType<typeof useRouter>, place: { type: PlaceType; id: string; name: string }, mode: "review" | "photos" = "review") {
  router.push({ pathname: "/place-review" as any, params: { type: place.type, id: place.id, name: place.name, mode } });
}

export default function PlaceReviewsTab({ type, id, name, onReview }: { type: PlaceType; id: string; name: string; onReview: () => void }) {
  const C = palette(useColorScheme() === "dark");
  const meId = useAuthStore((st) => st.user?.id);
  const isHidden = useIsHidden();
  // A block reloads the list without that rider.
  const moderationVersion = useModerationStore((st) => st.version);

  const q = useInfiniteQuery({
    queryKey: [...placeReviewsKey(type, id), moderationVersion],
    queryFn: ({ pageParam }) => fetchPlaceReviews(type, id, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (last.data.length >= REVIEWS_PAGE_SIZE ? pages.length + 1 : undefined),
    staleTime: 30_000,
  });

  const first = q.data?.pages[0];
  const summary = first?.summary;
  const reviews = (q.data?.pages.flatMap((p) => p.data) ?? []).filter((r) => !isHidden("place_review", r.id));
  const own = reviews.find((r) => meId != null && r.user?.id === meId);
  const others = reviews.filter((r) => r !== own);

  if (q.isLoading) return <Skeleton color={C.skeleton} />;
  if (q.isError) {
    return (
      <View style={s.empty}>
        <Text style={[s.emptySub, { color: C.sub }]}>{"Couldn't load the reviews."}</Text>
        <Pressable onPress={() => q.refetch()} hitSlop={8}><Text style={s.link}>Try again</Text></Pressable>
      </View>
    );
  }

  const aspectEntries = Object.entries(summary?.aspects ?? {});

  return (
    <View style={s.wrap}>
      {summary && summary.count > 0 && summary.avg != null ? (
        <View style={[s.summary, { backgroundColor: C.chip }]}>
          <View style={s.summaryLeft}>
            <Text style={[s.summaryAvg, { color: C.text }]}>{summary.avg.toFixed(1)}</Text>
            <Stars value={Math.round(summary.avg * 2) / 2} size={13} idle={C.sub} />
            <Text style={[s.summaryCount, { color: C.sub }]}>{summary.count} review{summary.count === 1 ? "" : "s"}</Text>
          </View>
          {aspectEntries.length > 0 && (
            <View style={{ flex: 1, gap: 7 }}>
              {aspectEntries.slice(0, 4).map(([key, v]) => (
                <View key={key} style={s.barRow}>
                  <Text style={[s.barLabel, { color: C.sub }]} numberOfLines={1}>{aspectLabel(key)}</Text>
                  <View style={[s.barTrack, { backgroundColor: C.bg }]}>
                    <View style={[s.barFill, { width: `${(v / 5) * 100}%`, backgroundColor: v >= 3.5 ? GREEN : v >= 2.5 ? AMBER : RED }]} />
                  </View>
                  <Text style={[s.barValue, { color: C.text }]}>{v.toFixed(1)}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      ) : (
        <View style={s.empty}>
          <Icon name="chatbubbles-outline" size={34} color={C.sub} />
          <Text style={[s.emptyTitle, { color: C.text }]}>No Navigo reviews yet</Text>
          <Text style={[s.emptySub, { color: C.sub }]}>Be the first: tap Review above, and tell the next person how to get in, how busy it gets, and what&apos;s good.</Text>
        </View>
      )}

      {own && <ReviewCard review={own} own C={C} onEdit={onReview} />}
      {others.map((r) => <ReviewCard key={r.id} review={r} C={C} />)}

      {q.hasNextPage && (
        <PressableScale onPress={() => q.fetchNextPage()} disabled={q.isFetchingNextPage} style={[s.more, { backgroundColor: C.chip }]}>
          {q.isFetchingNextPage ? <ActivityIndicator size="small" color={C.sub} /> : <Text style={[s.moreText, { color: C.text }]}>More reviews</Text>}
        </PressableScale>
      )}

    </View>
  );
}

function ReviewCard({ review, own, C, onEdit }: { review: PlaceReviewItem; own?: boolean; C: P; onEdit?: () => void }) {
  const name = own ? "You" : review.user?.name ?? "A rider";
  return (
    <View style={[s.card, { borderColor: own ? AMBER + "66" : C.line }]}>
      <View style={s.cardHead}>
        {review.user?.avatar ? (
          <Image source={{ uri: review.user.avatar }} style={s.avatar} />
        ) : (
          <View style={[s.avatar, s.avatarEmpty]}>
            <Text style={s.avatarLetter}>{name.charAt(0).toUpperCase()}</Text>
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[s.cardName, { color: C.text }]} numberOfLines={1}>{name}</Text>
          <View style={s.cardMeta}>
            <Stars value={review.rating} size={11} idle={C.sub} />
            {!!review.created_at && <Text style={[s.cardDate, { color: C.sub }]}>{timeAgo(review.created_at)}</Text>}
          </View>
        </View>
        {own && onEdit ? (
          <Pressable onPress={onEdit} hitSlop={8} accessibilityRole="button">
            <Text style={s.edit}>Edit</Text>
          </Pressable>
        ) : null}
        {!own && (
          <ContentMenuButton
            target={{ type: "place_review", id: String(review.id), noun: "review", authorName: review.user?.name ?? null, authorId: review.user?.id ?? null }}
            color={C.sub}
          />
        )}
      </View>
      {!!review.text && <Text style={[s.cardText, { color: C.text }]}>{review.text}</Text>}
      {!!review.media?.length && <MediaStrip media={review.media} own={own} bg={C.chip} />}
      {Object.keys(review.aspects ?? {}).length > 0 && (
        <View style={s.aspects}>
          {Object.entries(review.aspects).map(([k, v]) => (
            <Text key={k} style={[s.aspect, { color: C.sub, backgroundColor: C.chip }]}>{aspectLabel(k)} {v}/5</Text>
          ))}
        </View>
      )}
    </View>
  );
}

function Skeleton({ color }: { color: string }) {
  return (
    <View style={s.wrap}>
      <View style={[s.summary, { backgroundColor: color, height: 96 }]} />
      {[0, 1].map((i) => <View key={i} style={[s.card, { borderColor: color, height: 84 }]} />)}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { paddingHorizontal: 18, paddingTop: 6, paddingBottom: 12, gap: 14 },
  summary: { flexDirection: "row", alignItems: "center", gap: 14, borderRadius: 16, padding: 14 },
  summaryLeft: { alignItems: "center", width: 88, gap: 3 },
  summaryAvg: { fontSize: 32, fontWeight: "800", letterSpacing: -0.5 },
  summaryCount: { fontSize: 11.5 },
  barRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  barLabel: { width: 88, fontSize: 12 },
  barTrack: { flex: 1, height: 6, borderRadius: 3, overflow: "hidden" },
  barFill: { height: 6, borderRadius: 3 },
  barValue: { width: 26, fontSize: 12, fontWeight: "700", textAlign: "right" },
  empty: { alignItems: "center", gap: 6, paddingVertical: 10, paddingHorizontal: 12 },
  emptyTitle: { fontSize: 15.5, fontWeight: "800" },
  emptySub: { fontSize: 13, lineHeight: 19, textAlign: "center" },
  link: { color: ORANGE, fontWeight: "700", fontSize: 13.5 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 12, gap: 8 },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: { width: 34, height: 34, borderRadius: 17 },
  avatarEmpty: { backgroundColor: ORANGE + "26", alignItems: "center", justifyContent: "center" },
  avatarLetter: { color: ORANGE, fontWeight: "800" },
  cardName: { fontSize: 14, fontWeight: "700" },
  cardMeta: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  cardDate: { fontSize: 11.5 },
  edit: { color: BLUE, fontWeight: "700", fontSize: 12.5 },
  cardText: { fontSize: 14, lineHeight: 20 },
  aspects: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  aspect: { fontSize: 11.5, fontWeight: "600", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, overflow: "hidden" },
  more: { height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  moreText: { fontSize: 14, fontWeight: "700" },
});
