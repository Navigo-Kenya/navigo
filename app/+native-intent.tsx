// app/+native-intent.tsx
//
// Links other apps hand to a maps app, opened in Navigo (Expo Router calls this
// for every incoming link before routing it):
//   - Android: "Open with Navigo" for location and directions links (geo:,
//     google.navigation:, Google and Apple Maps web links; app.config.js);
//   - iPhone: Apple Maps' "Routing Apps" hand-off (MKDirectionsRequest,
//     modules/navigo-directions).
// Navigo's own links (navigo.co.ke, navigo://) go through untouched.
import { intentPath, parseMapIntent } from "@/utils/mapIntents";
import { parseDirectionsRequest } from "@/modules/navigo-directions/src";

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    const apple = parseDirectionsRequest(path);
    if (apple?.to && !apple.to.current && apple.to.lat != null && apple.to.lng != null) {
      const p = new URLSearchParams({ lat: String(apple.to.lat), lng: String(apple.to.lng), go: "1" });
      if (apple.to.name) p.set("name", apple.to.name);
      if (apple.from && !apple.from.current && apple.from.lat != null && apple.from.lng != null) {
        p.set("fLat", String(apple.from.lat));
        p.set("fLng", String(apple.from.lng));
        if (apple.from.name) p.set("fName", apple.from.name);
      }
      return `/open-location?${p.toString()}`;
    }
    const intent = parseMapIntent(path);
    return intent ? intentPath(intent) : path;
  } catch {
    return path;
  }
}
