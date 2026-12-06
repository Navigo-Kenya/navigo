// app/(tabs)/contribution.tsx
//
// A link here (a notification, a reminder) opens the Contribute sheet over the map:
// Contribute lives in a sheet (app/(tabs)/_layout.tsx), not on a screen of its own.
import { useEffect } from "react";
import { useRouter } from "expo-router";
import { useTabSheetStore } from "@/store/tabSheetStore";

export default function ContributeLink() {
  const router = useRouter();
  useEffect(() => {
    useTabSheetStore.getState().request("contribute");
    router.navigate("/(tabs)/map" as any);
  }, [router]);
  return null;
}
