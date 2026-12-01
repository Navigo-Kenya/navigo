// app/l/[code].tsx: a short link (navigo.co.ke/l/<code>): a journey opens the planner with
// both ends filled in; a place opens on the map with its sheet.
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { Alert } from "react-native";
import { LinkOpening } from "@/components/app/LinkOpening";
import api from "@/services/apiClient";
import { openPlaceOnMap } from "@/utils/openPlaceOnMap";

type Point = { name: string; lat: number; lng: number };
type Resolved =
  | { kind: "journey"; payload: { from: Point; to: Point; mode?: string } }
  | { kind: "place"; payload: Point & { address?: string; category?: string } };

export default function ShortLink() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();
  useEffect(() => {
    let alive = true;
    api.get<Resolved>(`/links/${encodeURIComponent(String(code))}`)
      .then(({ data }) => {
        if (!alive) return;
        if (data.kind === "journey") {
          const { from, to } = data.payload;
          router.replace({
            pathname: "/route",
            params: {
              fLat: String(from.lat), fLng: String(from.lng), fName: from.name,
              tLat: String(to.lat), tLng: String(to.lng), tName: to.name,
            },
          } as any);
          return;
        }
        const p = data.payload;
        openPlaceOnMap({ id: `link:${code}`, name: p.name, lat: p.lat, lng: p.lng, address: p.address ?? "", category: p.category ?? "" });
        router.dismissTo("/(tabs)/map");
      })
      .catch((e) => {
        if (!alive) return;
        const gone = e?.response?.status === 404;
        Alert.alert(gone ? "Link not found" : "Couldn't open the link", gone ? "This link doesn't exist." : "Check your connection and try again.");
        router.dismissTo("/(tabs)/map");
      });
    return () => { alive = false; };
  }, [code, router]);
  return <LinkOpening label="Opening the link…" />;
}
