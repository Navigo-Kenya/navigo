// store/postJourneyStore.ts
// The journey that just ended, for the "You've arrived" screen. Set by the map
// on arrival (before the live journey is cleared), cleared when the screen closes.
import { create } from "zustand";
import type { FinishedJourney } from "@/utils/journeySummary";

interface PostJourneyState {
  finished: FinishedJourney | null;
  setFinished: (f: FinishedJourney | null) => void;
}

export const usePostJourneyStore = create<PostJourneyState>((set) => ({
  finished: null,
  setFinished: (finished) => set({ finished }),
}));
