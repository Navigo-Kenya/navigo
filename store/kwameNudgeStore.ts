// store/kwameNudgeStore.ts
//
// What Kwame wants to say during a trip (services/kwameTripNudges), shown by
// the dock as a bubble beside his button until the rider answers, closes it,
// or a minute passes.
import { create } from "zustand";
import type { TripNudge } from "@/services/kwameTripNudges";

interface KwameNudgeStore {
  nudge: (TripNudge & { at: number }) | null;
  show: (n: TripNudge) => void;
  dismiss: () => void;
}

export const NUDGE_SHOWN_MS = 60_000;

let timer: ReturnType<typeof setTimeout> | null = null;

export const useKwameNudgeStore = create<KwameNudgeStore>((set) => ({
  nudge: null,
  show: (n) => {
    if (timer) clearTimeout(timer);
    set({ nudge: { ...n, at: Date.now() } });
    timer = setTimeout(() => set({ nudge: null }), NUDGE_SHOWN_MS);
  },
  dismiss: () => {
    if (timer) clearTimeout(timer);
    timer = null;
    set({ nudge: null });
  },
}));
