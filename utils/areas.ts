// utils/areas.ts
//
// Where someone usually is, for when they'd rather not share their location:
// the map opens there instead of the city centre (store/onboardingStore).

export interface Area {
  id: string;
  name: string;
  /** A hint of what's around, so the right one is quick to spot. */
  hint: string;
  lat: number;
  lng: number;
}

export const AREAS: Area[] = [
  { id: "cbd", name: "Nairobi CBD", hint: "Kencom, Archives, Railways", lat: -1.2864, lng: 36.8252 },
  { id: "westlands", name: "Westlands", hint: "Sarit, Parklands, Kangemi", lat: -1.2676, lng: 36.8108 },
  { id: "kilimani", name: "Kilimani", hint: "Yaya, Kileleshwa, Lavington", lat: -1.2921, lng: 36.787 },
  { id: "eastlands", name: "Eastlands", hint: "Buruburu, Umoja, Donholm", lat: -1.2847, lng: 36.8783 },
  { id: "thika-road", name: "Thika Road", hint: "Roysambu, Kasarani, Githurai", lat: -1.218, lng: 36.8869 },
  { id: "langata", name: "Lang'ata and Rongai", hint: "Galleria, Bomas, Ongata Rongai", lat: -1.3433, lng: 36.7645 },
  { id: "ngong-road", name: "Ngong Road", hint: "Adams, Kawangware, Dagoretti", lat: -1.2985, lng: 36.7605 },
  { id: "nakuru", name: "Nakuru", hint: "Town, Section 58, Milimani", lat: -0.2833, lng: 36.0667 },
];

/** Where the map opens: the chosen area, else the given default. */
export function startCenter(area: Pick<Area, "lat" | "lng"> | null | undefined, fallback: { lat: number; lng: number }) {
  return area && Number.isFinite(area.lat) && Number.isFinite(area.lng) ? { lat: area.lat, lng: area.lng } : fallback;
}
