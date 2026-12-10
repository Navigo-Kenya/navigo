import { Inter_400Regular, Inter_600SemiBold, Inter_700Bold, useFonts } from "@expo-google-fonts/inter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { AppState, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import NetInfo from "@react-native-community/netinfo";
import { useNetworkStore } from "@/store/networkStore";
import { registerLocationTask } from "@/tasks/locationTask";
// Side-effect import: defines the alight-geofence TaskManager task at module
// scope so the OS can relaunch it even when the JS nav loop is dead.
import "@/services/alightGeofence";
import { refreshUnreadCount, registerIfAllowed, setupNotificationTapHandler } from "@/services/notifications";
import { useAuthStore } from "@/store/authStore";
import api from "@/services/apiClient";
import { syncQuickActions } from "@/services/quickActions";
import { maybeAskForReview, noteAppOpen } from "@/services/storeReview";
import { useJourneyStore } from "@/store/journeyStore";
import { useSavedStore } from "@/store/savedStore";
import { RewardToast } from "@/components/contribution/RewardToast";
import { ModerationSheet } from "@/components/moderation/ModerationSheet";
import { InAppBanner } from "@/components/notifications/InAppBanner";
import { NotificationPrimer } from "@/components/notifications/NotificationPrimer";
import { KwameDock } from "@/components/kwame/dock/KwameDock";
import { KwameVoiceHost } from "@/components/kwame/voice/KwameVoiceHost";
import { useQuickActionRouting } from "expo-quick-actions/router";
import Mapbox from "@rnmapbox/maps";
import * as Sentry from "@sentry/react-native";

Mapbox.setAccessToken(process.env.EXPO_PUBLIC_MAPBOX_TOKEN ?? "");

// Crash/ANR reporting — inert until EXPO_PUBLIC_SENTRY_DSN is set in .env
// (create the Sentry org, then drop both DSNs in; no code change needed).
const SENTRY_DSN = process.env.EXPO_PUBLIC_SENTRY_DSN;
Sentry.init({
  dsn: SENTRY_DSN,
  enabled: !!SENTRY_DSN,
  tracesSampleRate: 0.1,
});

// Register background location task at module-eval time, before any component mounts.
registerLocationTask();

const qc = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime:            5 * 60 * 1000,  // 5 min before background refresh
      gcTime:              30 * 60 * 1000,  // 30 min in cache after unmount
      retry:                1,
      refetchOnWindowFocus: false,           // not applicable in React Native
      refetchOnReconnect:   true,
    },
  },
});

function RootLayout() {
  const [loaded] = useFonts({ Inter_400Regular, Inter_600SemiBold, Inter_700Bold });
  const setOnline         = useNetworkStore((s) => s.setOnline);

  // Home-screen quick actions deep-link into the router (params.href).
  useQuickActionRouting();
  useEffect(() => {
    (async () => {
      try {
        if (useAuthStore.getState().isAuthenticated) {
          await useSavedStore.getState().fetch();
        }
      } catch { /* guest / offline — static shortcuts only */ }
      syncQuickActions();
    })();
  }, []);

  // Now and then, a quiet moment after opening the app is a moment to ask for a
  // store review (services/storeReview decides; never during a journey).
  useEffect(() => {
    noteAppOpen().catch(() => {});
    const t = setTimeout(() => {
      if (AppState.currentState === "active" && useJourneyStore.getState().tripStatus === "IDLE") {
        maybeAskForReview("app_open").catch(() => {});
      }
    }, 25_000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const unsub = NetInfo.addEventListener((state) => {
      setOnline(state.isConnected ?? true);
    });
    // Warm up OTP JVM silently so the first journey plan is fast
    api.get('/otp/warmup').catch(() => {});
    return unsub;
  }, [setOnline]);

  useEffect(() => {
    // Taps on notifications open what they're about, from the start (a cold
    // start from a notification included).
    const tapHandlerCleanup = setupNotificationTapHandler();
    // Already allowed: register this phone (signed in, the token goes to the
    // server; signing in later sends it from the auth store). Not yet: no
    // question at launch. It's asked when it means something (the first
    // guided trip, or settings), after our own explanation.
    registerIfAllowed().catch(() => {});
    refreshUnreadCount();
    // Back in the app: what came in meanwhile shows on the bell.
    const sub = AppState.addEventListener("change", (st) => { if (st === "active") refreshUnreadCount(); });
    return () => { tapHandlerCleanup(); sub.remove(); };
  }, []);

  if (!loaded) return <View style={{ flex: 1, backgroundColor: "#0A0A0A" }} />;

  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <QueryClientProvider client={qc}>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="route" options={{ animation: "slide_from_bottom", headerShown: false }} />
          <Stack.Screen name="journey" options={{ headerShown: false }} />
          {/* "You've arrived": leaving goes through its own close (no swipe). */}
          <Stack.Screen name="journey-complete" options={{ animation: "slide_from_bottom", gestureEnabled: false }} />
          <Stack.Screen name="(account)" options={{ animation: "slide_from_right" }} />
          {/* Review a place or add photos: closes through its own button (asks before losing a draft). */}
          <Stack.Screen name="place-review" options={{ animation: "slide_from_bottom", gestureEnabled: false }} />
          <Stack.Screen name="kwame" options={{ animation: "slide_from_bottom", gestureEnabled: true }} />
          <Stack.Screen name="kwame-settings" options={{ animation: "slide_from_right", headerShown: false }} />
        </Stack>
        {/* Above every screen: a notification that arrives while the app is
            open, and the thanks after a contribution. */}
        <InAppBanner />
        <NotificationPrimer />
        <RewardToast />
        {/* Report / block, opened by the "⋯" next to riders' content. */}
        <ModerationSheet />
        {/* Kwame everywhere: talking to him keeps going across screens and
            outside the app, and his button floats over the app. */}
        <KwameVoiceHost />
        <KwameDock />
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

// Sentry.wrap adds the error boundary + touch-event breadcrumbs.
export default Sentry.wrap(RootLayout);
