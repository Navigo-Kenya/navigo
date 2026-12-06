// app/(tabs)/profile.tsx
//
// A link here (a notification, a reminder) opens the Profile sheet over the map:
// Profile lives in a sheet (app/(tabs)/_layout.tsx), not on a screen of its own.
import { useEffect } from "react";
import { useRouter } from "expo-router";
import { useTabSheetStore } from "@/store/tabSheetStore";

export default function ProfileLink() {
  const router = useRouter();
  useEffect(() => {
    useTabSheetStore.getState().request("profile");
    router.navigate("/(tabs)/map" as any);
  }, [router]);
  return null;
}
