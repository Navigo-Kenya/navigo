// components/moderation/ContentMenuButton.tsx
//
// The "⋯" next to a review, photo, report or leaderboard row: opens the report
// / block sheet (ModerationSheet) for it. Not shown on the rider's own content.
import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import * as Haptics from "expo-haptics";
import { Icon } from "@/components/icons/Icon";
import { PressableScale } from "@/components/ui/PressableScale";
import { useModerationStore } from "@/store/moderationStore";
import type { ModerationTarget } from "@/services/moderation";

export function ContentMenuButton({
  target,
  color,
  onPhoto,
  style,
}: {
  target: ModerationTarget;
  color: string;
  /** Over a photo: a dark round backdrop so it reads on any image. */
  onPhoto?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const open = useModerationStore((s) => s.open);
  const label = target.type === "user"
    ? `More options for ${target.authorName ?? "this rider"}`
    : `More options for this ${target.noun}`;
  return (
    <PressableScale
      onPress={() => { Haptics.selectionAsync(); open(target); }}
      hitSlop={10}
      style={style}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Report it or block its author"
    >
      <View style={onPhoto ? s.onPhoto : s.plain}>
        <Icon name="ellipsis-horizontal" size={onPhoto ? 15 : 18} color={onPhoto ? "#FFFFFF" : color} />
      </View>
    </PressableScale>
  );
}

const s = StyleSheet.create({
  plain: { paddingHorizontal: 4, paddingVertical: 2 },
  onPhoto: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.5)",
  },
});
