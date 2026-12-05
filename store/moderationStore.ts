// store/moderationStore.ts
//
// The report / block sheet (components/moderation/ModerationSheet, mounted in
// app/_layout.tsx) and what it changed on this phone:
//   - target: the content the sheet is open for (null: closed)
//   - hidden: content reported or whose author was blocked here, hidden at
//     once in every list (the API leaves it out from the next load on)
//   - blockedUserIds: authors blocked here whose id the list knows (leaderboard)
//   - version: bumps on each block, so lists loaded by hand refetch
import { create } from "zustand";
// Types only: the store stays free of the API client (and its native storage),
// so screens using it can be tested without one.
import type { ModerationTarget, ReportableType } from "@/services/moderation";

export const targetKey = (t: { type: ReportableType; id: string | number }) => `${t.type}:${t.id}`;

interface ModerationState {
  target: ModerationTarget | null;
  hidden: Record<string, true>;
  blockedUserIds: Record<number, true>;
  version: number;
  open: (target: ModerationTarget) => void;
  close: () => void;
  hide: (target: { type: ReportableType; id: string | number }) => void;
  blocked: (target: ModerationTarget) => void;
}

export const useModerationStore = create<ModerationState>((set) => ({
  target: null,
  hidden: {},
  blockedUserIds: {},
  version: 0,
  open: (target) => set({ target }),
  close: () => set({ target: null }),
  hide: (target) => set((s) => ({ hidden: { ...s.hidden, [targetKey(target)]: true } })),
  blocked: (target) =>
    set((s) => ({
      hidden: { ...s.hidden, [targetKey(target)]: true },
      blockedUserIds: target.authorId ? { ...s.blockedUserIds, [target.authorId]: true } : s.blockedUserIds,
      version: s.version + 1,
    })),
}));

/** Whether this content was reported or blocked on this phone. */
export function useIsHidden(): (type: ReportableType, id: string | number | null | undefined) => boolean {
  const hidden = useModerationStore((s) => s.hidden);
  return (type, id) => id != null && !!hidden[`${type}:${id}`];
}
