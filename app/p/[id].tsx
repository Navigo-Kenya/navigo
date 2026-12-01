// app/p/[id].tsx: one of Navigo's places, shared (navigo.co.ke/p/<id>): the map, with the place's sheet open.
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { Alert } from "react-native";
import { LinkOpening } from "@/components/app/LinkOpening";
import { fetchPoiDetails } from "@/services/poi";
import { openPlaceOnMap } from "@/utils/openPlaceOnMap";

export default function PlaceLink() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  useEffect(() => {
    let alive = true;
    fetchPoiDetails(String(id))
      .then((p) => {
        if (!alive) return;
        openPlaceOnMap({ id: `poi:${p.id ?? id}`, name: p.name, lat: p.lat, lng: p.lng, address: p.address ?? p.locality ?? "", category: p.category ?? "" });
      })
      .catch(() => { if (alive) Alert.alert("Couldn't open the place", "Check your connection and try the link again."); })
      .finally(() => { if (alive) router.dismissTo("/(tabs)/map"); });
    return () => { alive = false; };
  }, [id, router]);
  return <LinkOpening label="Opening the place…" />;
}
