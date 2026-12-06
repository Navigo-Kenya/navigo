// utils/openAppPath.ts
//
// Opens an app path from a notification (the inbox, the in-app banner, a
// tapped push). A tab screen ("/(tabs)/contribution") goes back to the tabs
// already open and switches tab: pushing it from an account screen stacked a
// second copy of the tabs on top, whose sheets filled the screen and couldn't
// be closed. Anything else is pushed as before.
import { router } from "expo-router";

export const isTabPath = (to: string) => /^\/\(tabs\)(\/|\?|$)/.test(to);

export function openAppPath(to: string) {
  if (isTabPath(to)) router.dismissTo(to as any);
  else router.push(to as any);
}
