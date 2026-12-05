// components/app/WalkwayWarningsNote.tsx
//
// What riders reported on the walking parts of a route ("Flooded, 120 m into
// the walk to Kencom"), from the API's walkway_warnings on walking legs.
// Nothing is shown when there's nothing reported.
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { ReportTypeIcon } from "@/components/icons/ReportTypeIcon";
import { walkwaySticker } from "@/components/icons/reportIcons";
import type { RouteSegment, WalkwayWarning } from "@/services/route";
import { ContentMenuButton } from "@/components/moderation/ContentMenuButton";
import { useIsHidden } from "@/store/moderationStore";

export function walkwayWarnings(segments: RouteSegment[] | undefined): (WalkwayWarning & { toName?: string })[] {
  const out: (WalkwayWarning & { toName?: string })[] = [];
  const seen = new Set<string>();
  for (const seg of segments ?? []) {
    for (const w of seg.walkway_warnings ?? []) {
      if (seen.has(w.id)) continue;
      seen.add(w.id);
      out.push({ ...w, toName: (seg as any).to?.name ?? undefined });
    }
  }
  return out;
}

export default function WalkwayWarningsNote({ segments, dark, max = 2 }: { segments: RouteSegment[] | undefined; dark: boolean; max?: number }) {
  const isHidden = useIsHidden();
  // Not the ones the rider reported, or whose author they blocked.
  const list = walkwayWarnings(segments).filter((w) => !isHidden("walkway_report", w.id));
  if (!list.length) return null;
  const sub = dark ? "#A1A1AA" : "#6B7280";
  const text = dark ? "#F4F4F5" : "#111827";
  return (
    <View style={[s.box, { backgroundColor: dark ? "#2A1F0A" : "#FFF7E6" }]} accessibilityRole="summary">
      {list.slice(0, max).map((w) => (
        <View key={w.id} style={s.row}>
          <ReportTypeIcon type={walkwaySticker(w.type)} size={26} />
          <View style={{ flex: 1 }}>
            <Text style={[s.title, { color: text }]} numberOfLines={1}>
              {w.label}
              <Text style={[s.sub, { color: sub }]}>
                {w.toName ? ` on the walk to ${w.toName}` : " on the walk"}
                {w.along_m > 30 ? `, ${Math.round(w.along_m / 10) * 10} m in` : ""}
              </Text>
            </Text>
            {(w.note || w.confirmations > 0) && (
              <Text style={[s.sub, { color: sub }]} numberOfLines={1}>
                {[w.note, w.confirmations > 0 ? `confirmed by ${w.confirmations + 1} riders` : null].filter(Boolean).join(" · ")}
              </Text>
            )}
          </View>
          <ContentMenuButton target={{ type: "walkway_report", id: String(w.id), noun: "report" }} color={sub} />
        </View>
      ))}
      {list.length > max && <Text style={[s.sub, { color: sub }]}>and {list.length - max} more on the way</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  box: { borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8, gap: 6, marginTop: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { fontSize: 13.5, fontWeight: "700" },
  sub: { fontSize: 12.5, fontWeight: "400" },
});
