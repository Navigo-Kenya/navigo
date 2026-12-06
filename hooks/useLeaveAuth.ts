// hooks/useLeaveAuth.ts
//
// The way out of the sign-in screens. Signing out (Profile, Privacy) or an
// expired session *replaces* the screen with the login, so there's nothing to
// go back to: "Back" did nothing and Android's back closed the app, trapping
// anyone who just wants the map. Navigo works without an account, so leaving
// goes back when there's somewhere to go, else to the map as a guest.
import { useCallback, useEffect } from "react";
import { BackHandler } from "react-native";
import { useRouter } from "expo-router";

export function useLeaveAuth() {
  const router = useRouter();

  const leave = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/map" as any);
  }, [router]);

  /** Straight to the map, without an account. */
  const continueAsGuest = useCallback(() => router.replace("/(tabs)/map" as any), [router]);

  // Android back: the same way out (not out of the app).
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (router.canGoBack()) return false;
      router.replace("/(tabs)/map" as any);
      return true;
    });
    return () => sub.remove();
  }, [router]);

  return { leave, continueAsGuest };
}
