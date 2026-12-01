// app/s/[id].tsx: a shared stop (navigo.co.ke/s/<id>, navigo://s/<id>): the map, with the stop's sheet open.
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { Alert } from "react-native";
import { LinkOpening } from "@/components/app/LinkOpening";
import { StopService } from "@/services/stop";
import { useMapIntentStore } from "@/store/mapIntentStore";
import type { Stop } from "@/utils/mapHelpers";

export default function StopLink() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  useEffect(() => {
    let alive = true;
    StopService.getStopDetails(String(id))
      .then(({ stop }) => {
        if (!alive) return;
        if (stop && Number.isFinite(Number(stop.lat)) && Number.isFinite(Number(stop.lng))) {
          useMapIntentStore.getState().show({ kind: "stop", stop: { ...stop, id: stop.id ?? String(id) } as Stop });
        } else {
          Alert.alert("Stop not found", "This stop isn't on Navigo any more.");
        }
      })
      .catch(() => { if (alive) Alert.alert("Couldn't open the stop", "Check your connection and try the link again."); })
      .finally(() => { if (alive) router.dismissTo("/(tabs)/map"); });
    return () => { alive = false; };
  }, [id, router]);
  return <LinkOpening label="Opening the stop…" />;
}
