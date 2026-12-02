// store/onboardingStore.ts
// What the first-run screens learned, kept on the phone: the area the map
// opens on for someone who didn't share their location.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { Area } from "@/utils/areas";

interface OnboardingState {
  area: Area | null;
  setArea: (area: Area | null) => void;
}

export const useOnboardingStore = create<OnboardingState>()(
  persist(
    (set) => ({
      area: null,
      setArea: (area) => set({ area }),
    }),
    { name: "navigo:store:onboarding", storage: createJSONStorage(() => AsyncStorage) },
  ),
);
