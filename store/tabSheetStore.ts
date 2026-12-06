// store/tabSheetStore.ts
//
// Contribute and Profile live in sheets over the map (app/(tabs)/_layout.tsx),
// not as screens. A link to "/(tabs)/contribution" or "/(tabs)/profile" (a
// notification, the streak reminder) asks for its sheet here; the layout opens
// it over the map. Opening the screen itself showed it full screen, outside
// its sheet: not draggable, no way back to the map.
import { create } from "zustand";

export type TabSheet = "transit" | "you" | "contribute" | "profile";

interface TabSheetState {
  requested: TabSheet | null;
  /** Bumps each time, so asking for the same sheet twice opens it twice. */
  at: number;
  request: (sheet: TabSheet) => void;
}

export const useTabSheetStore = create<TabSheetState>((set) => ({
  requested: null,
  at: 0,
  request: (sheet) => set({ requested: sheet, at: Date.now() }),
}));
