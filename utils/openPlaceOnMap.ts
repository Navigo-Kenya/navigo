// utils/openPlaceOnMap.ts
//
// Show one place on the map with its sheet open, as if it had been picked
// from search (a shared link, a place opened from elsewhere in the app).
import { useExploreSearchStore, type ExplorePlaceItem } from "@/store/exploreSearchStore";

export function openPlaceOnMap(p: Pick<ExplorePlaceItem, "id" | "name" | "lat" | "lng" | "address" | "category">) {
  const place: ExplorePlaceItem = { ...p };
  useExploreSearchStore.getState().startSearch({ query: p.name, activeTab: "place", places: [place], selectedPlace: place });
}
