// app/open-location.tsx
//
// A location or directions link opened in Navigo (app/+native-intent.tsx):
//   ?lat&lng[&name]          the place on the map, its sheet open
//   ?lat&lng[&name]&go=1     directions to it (from fLat/fLng, else from here)
//   ?q=…[&go=1]              a name or an address: searched on the map
import { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { openPlaceOnMap } from "@/utils/openPlaceOnMap";
import { runExploreSearch } from "@/services/exploreSearch";
import { useExploreSearchStore } from "@/store/exploreSearchStore";

export default function OpenLocation() {
  const router = useRouter();
  const p = useLocalSearchParams<{ lat?: string; lng?: string; name?: string; q?: string; go?: string; fLat?: string; fLng?: string; fName?: string }>();

  useEffect(() => {
    const lat = Number(p.lat);
    const lng = Number(p.lng);
    const name = (p.name ?? "").trim();
    if (Number.isFinite(lat) && Number.isFinite(lng) && p.lat && p.lng) {
      if (p.go === "1") {
        router.replace({
          pathname: "/route",
          params: {
            tLat: String(lat), tLng: String(lng), tName: name || "Destination",
            ...(p.fLat && p.fLng ? { fLat: p.fLat, fLng: p.fLng, fName: p.fName || "Start" } : {}),
          },
        } as any);
        return;
      }
      openPlaceOnMap({ id: `pin:${lat},${lng}`, name: name || "Dropped pin", lat, lng, address: "", category: "" });
      router.dismissTo("/(tabs)/map" as any); // back to the tabs already open, never a second copy
      return;
    }
    const q = (p.q ?? "").trim();
    if (q) {
      useExploreSearchStore.getState().startSearch({ query: q });
      runExploreSearch(q);
    }
    router.dismissTo("/(tabs)/map" as any); // back to the tabs already open, never a second copy
  }, [p.lat, p.lng, p.name, p.q, p.go, p.fLat, p.fLng, p.fName, router]);

  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <ActivityIndicator color="#FF6F00" />
    </View>
  );
}
