// app/(auth)/get-started.tsx
//
// The first run, in three short steps, no account needed:
//   1. What Navigo does, shown rather than told: a journey builds itself
//      (walk, which matatu, where to board, where to get off, the fare).
//   2. Location, asked with a reason. Declined (or "Not now"), they pick the
//      area they're usually in, and the map opens there (store/onboardingStore).
//      Already allowed, the step is skipped.
//   3. What an account adds (Home and Work one tap away, points, alerts),
//      offered, never required: "Not now" goes straight to the map.
// Notifications aren't asked here: the journey asks when they're useful.
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { BackHandler, Image, Pressable, ScrollView, StyleSheet, Text, View, useColorScheme } from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeInRight,
  FadeOutLeft,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, type IconName } from "@/components/icons/Icon";
import { PressableScale } from "@/components/ui/PressableScale";
import { useAuthStore } from "@/store/authStore";
import { useOnboardingStore } from "@/store/onboardingStore";
import { AREAS, type Area } from "@/utils/areas";

const ORANGE = "#FF6F00";
const MATATU = "#2563EB";

type Step = "welcome" | "location" | "area" | "account";
const DOTS: Step[] = ["welcome", "location", "account"];

function palette(dark: boolean) {
  return {
    bg: dark ? "#0F0F0F" : "#FFFFFF",
    card: dark ? "#1C1C1E" : "#F6F7F8",
    text: dark ? "#F9FAFB" : "#111827",
    sub: dark ? "#9CA3AF" : "#6B7280",
    line: dark ? "#2C2C2E" : "#E5E7EB",
    chip: dark ? "#2C2C2E" : "#F2F2F7",
    chipOn: dark ? "rgba(255,111,0,0.18)" : "#FFF3E0",
    dot: dark ? "#3A3A3C" : "#D1D5DB",
  };
}
type Palette = ReturnType<typeof palette>;

export default function GetStarted() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const dark = useColorScheme() === "dark";
  const C = palette(dark);
  const markOnboardingSeen = useAuthStore((s) => s.markOnboardingSeen);
  const setArea = useOnboardingStore((s) => s.setArea);

  const [step, setStep] = useState<Step>("welcome");
  const [locationAllowed, setLocationAllowed] = useState(false);
  const [canAsk, setCanAsk] = useState(true);
  const [picked, setPicked] = useState<Area | null>(null);
  const [asking, setAsking] = useState(false);

  // Already allowed (a reinstall, or allowed elsewhere): no need to ask.
  useEffect(() => {
    Location.getForegroundPermissionsAsync()
      .then((p) => { setLocationAllowed(p.status === "granted"); setCanAsk(p.canAskAgain !== false); })
      .catch(() => {});
  }, []);

  const go = useCallback((next: Step) => {
    Haptics.selectionAsync().catch(() => {});
    setStep(next);
  }, []);

  const afterWelcome = () => go(locationAllowed ? "account" : "location");

  const askLocation = async () => {
    if (asking) return;
    setAsking(true);
    try {
      const p = await Location.requestForegroundPermissionsAsync();
      if (p.status === "granted") { setLocationAllowed(true); go("account"); }
      else { setCanAsk(p.canAskAgain !== false); go("area"); }
    } catch {
      go("area");
    } finally {
      setAsking(false);
    }
  };

  const finish = (to: "map" | "register" | "login") => {
    markOnboardingSeen();
    if (to === "map") router.replace("/(tabs)/map");
    else router.push(to === "register" ? "/(auth)/register" : "/(auth)/login");
  };

  // Android back: a step back, not out of the app (except on the first step).
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (step === "welcome") return false;
      setStep(step === "account" ? (locationAllowed ? "welcome" : picked ? "area" : "location") : step === "area" ? "location" : "welcome");
      return true;
    });
    return () => sub.remove();
  }, [step, locationAllowed, picked]);

  const dotIndex = DOTS.indexOf(step === "area" ? "location" : step);

  return (
    <View style={[st.fill, { backgroundColor: C.bg, paddingTop: insets.top + 10 }]}>
      {/* Top bar: logo, progress, sign in */}
      <View style={st.topBar}>
        <View style={st.brand} accessible accessibilityRole="image" accessibilityLabel="Navigo">
          <Image source={require("@/assets/images/logo-mark.png")} style={st.logo} resizeMode="contain" />
          <Text style={[st.brandName, { color: C.text }]}>Navigo</Text>
        </View>
        <View style={st.dots} accessibilityLabel={`Step ${dotIndex + 1} of ${DOTS.length}`}>
          {DOTS.map((d, i) => (
            <View key={d} style={[st.dot, { backgroundColor: i <= dotIndex ? ORANGE : C.dot, width: i === dotIndex ? 18 : 6 }]} />
          ))}
        </View>
        <Pressable onPress={() => finish("login")} hitSlop={12} accessibilityRole="button">
          <Text style={[st.signIn, { color: ORANGE }]}>Sign in</Text>
        </Pressable>
      </View>

      <Animated.View key={step} entering={FadeInRight.duration(260)} exiting={FadeOutLeft.duration(160)} style={st.fill}>
        {step === "welcome" && <Welcome C={C} />}
        {step === "location" && <LocationAsk C={C} />}
        {step === "area" && <AreaPick C={C} picked={picked} onPick={setPicked} canAsk={canAsk} />}
        {step === "account" && <Account C={C} />}
      </Animated.View>

      {/* Actions */}
      <View style={[st.actions, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        {step === "welcome" && (
          <Primary label="Get started" onPress={afterWelcome} />
        )}
        {step === "location" && (
          <>
            <Primary label={canAsk ? (asking ? "Asking…" : "Allow location") : "Choose my area"} onPress={canAsk ? askLocation : () => go("area")} />
            <Secondary C={C} label="Not now" onPress={() => go("area")} />
          </>
        )}
        {step === "area" && (
          <>
            <Primary
              label={picked ? `Start in ${picked.name}` : "Pick an area"}
              disabled={!picked}
              onPress={() => { if (picked) { setArea(picked); go("account"); } }}
            />
            <Secondary C={C} label="Skip" onPress={() => go("account")} />
          </>
        )}
        {step === "account" && (
          <>
            <Primary label="Create an account" onPress={() => finish("register")} />
            <Secondary C={C} label="Not now, show me the map" onPress={() => finish("map")} />
          </>
        )}
      </View>
    </View>
  );
}

// ── 1. What Navigo does ─────────────────────────────────────────────────────────

function Welcome({ C }: { C: Palette }) {
  return (
    <ScrollView contentContainerStyle={st.page} showsVerticalScrollIndicator={false}>
      <RouteDemo C={C} />
      <Animated.Text entering={FadeInDown.delay(1500).duration(360)} style={[st.title, { color: C.text }]}>
        Which matatu, where to board, what it costs.
      </Animated.Text>
      <Animated.Text entering={FadeInDown.delay(1600).duration(360)} style={[st.body, { color: C.sub }]}>
        Matatu routes and stages across Nairobi and Nakuru, with the walk at each end and a fare to expect.
      </Animated.Text>
    </ScrollView>
  );
}

/** A journey that builds itself: an example, always the same one. */
function RouteDemo({ C }: { C: Palette }) {
  const rows: { icon: IconName; color: string; line?: string; title: string; sub: string }[] = [
    { icon: "walk", color: C.sub, title: "Walk to Kencom stage", sub: "3 min" },
    { icon: "bus", color: MATATU, line: "46", title: "Board opposite the Hilton", sub: "9 stops · 22 min" },
    { icon: "location", color: ORANGE, title: "Get off at Yaya Centre", sub: "By the main gate" },
  ];
  return (
    <Animated.View entering={FadeIn.duration(300)} style={[st.demo, { backgroundColor: C.card }]} accessible accessibilityLabel="Example journey: walk 3 minutes to Kencom stage, take the 46 from opposite the Hilton for 9 stops, get off at Yaya Centre. Fare 60 shillings, arrive 8:42.">
      <View style={st.demoHead}>
        <Text style={[st.demoFrom, { color: C.text }]}>Kencom</Text>
        <Icon name="arrow-forward" size={14} color={C.sub} />
        <Text style={[st.demoFrom, { color: C.text }]}>Yaya Centre</Text>
        <View style={st.flex} />
        <Text style={[st.demoTag, { color: C.sub }]}>Example</Text>
      </View>
      {rows.map((r, i) => (
        <Animated.View key={r.title} entering={FadeInDown.delay(250 + i * 380).duration(320)} style={st.demoRow}>
          <View style={st.demoRail}>
            <View style={[st.demoDot, { borderColor: r.color }]}>
              <Icon name={r.icon} size={13} color={r.color} />
            </View>
            {i < rows.length - 1 && <View style={[st.demoLine, { backgroundColor: i === 1 ? MATATU : C.line }]} />}
          </View>
          <View style={st.flex}>
            <View style={st.demoTitleRow}>
              {r.line && <View style={[st.badge, { backgroundColor: MATATU }]}><Text style={st.badgeText}>{r.line}</Text></View>}
              <Text style={[st.demoTitle, { color: C.text }]}>{r.title}</Text>
            </View>
            <Text style={[st.demoSub, { color: C.sub }]}>{r.sub}</Text>
          </View>
        </Animated.View>
      ))}
      <Animated.View entering={FadeInDown.delay(1400).duration(320)} style={[st.demoFoot, { borderTopColor: C.line }]}>
        <Text style={[st.demoFare, { color: C.text }]}>KES 60</Text>
        <Text style={[st.demoSub, { color: C.sub }]}>Arrive 8:42</Text>
      </Animated.View>
    </Animated.View>
  );
}

// ── 2. Location ────────────────────────────────────────────────────────────────

function LocationAsk({ C }: { C: Palette }) {
  return (
    <ScrollView contentContainerStyle={[st.page, st.centerPage]} showsVerticalScrollIndicator={false}>
      <Radar C={C} />
      <Text style={[st.title, st.centerText, { color: C.text }]}>See the stages near you</Text>
      <Text style={[st.body, st.centerText, { color: C.sub }]}>
        Navigo uses your location to show the stages around you, plan from where you are, and tell you when to get off.
      </Text>
    </ScrollView>
  );
}

/** You, and the stages around you, pulsing gently. */
function Radar({ C }: { C: Palette }) {
  const pulse = useSharedValue(0);
  useEffect(() => {
    pulse.value = withRepeat(withTiming(1, { duration: 2200, easing: Easing.out(Easing.quad) }), -1, false);
  }, [pulse]);
  const ring = useAnimatedStyle(() => ({ opacity: 0.35 * (1 - pulse.value), transform: [{ scale: 0.6 + pulse.value * 0.9 }] }));
  const stages = [
    { x: -78, y: -40 }, { x: 70, y: -62 }, { x: 88, y: 38 }, { x: -60, y: 66 }, { x: 8, y: -92 },
  ];
  return (
    <View style={st.radar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[st.radarRing, { borderColor: ORANGE }, ring]} />
      <View style={[st.radarDisc, { backgroundColor: C.card }]} />
      {stages.map((p, i) => (
        <Animated.View
          key={i}
          entering={FadeIn.delay(200 + i * 140).duration(300)}
          style={[st.stageDot, { transform: [{ translateX: p.x }, { translateY: p.y }] }]}
        >
          <Icon name="bus" size={11} color="#FFFFFF" />
        </Animated.View>
      ))}
      <View style={st.me}><View style={st.meInner} /></View>
    </View>
  );
}

function AreaPick({ C, picked, onPick, canAsk }: { C: Palette; picked: Area | null; onPick: (a: Area) => void; canAsk: boolean }) {
  return (
    <ScrollView contentContainerStyle={st.page} showsVerticalScrollIndicator={false}>
      <Text style={[st.title, { color: C.text }]}>Where are you usually?</Text>
      <Text style={[st.body, { color: C.sub }]}>
        The map will open there.{" "}
        {canAsk ? "You can share your location any time from the map." : "You can allow location later in your phone's settings."}
      </Text>
      <View style={st.areas}>
        {AREAS.map((a, i) => {
          const on = picked?.id === a.id;
          return (
            <Animated.View key={a.id} entering={FadeInDown.delay(i * 40).duration(240)}>
              <PressableScale
                onPress={() => { Haptics.selectionAsync().catch(() => {}); onPick(a); }}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                style={[st.area, { backgroundColor: on ? C.chipOn : C.card, borderColor: on ? ORANGE : "transparent" }]}
              >
                <View style={st.flex}>
                  <Text style={[st.areaName, { color: on ? ORANGE : C.text }]}>{a.name}</Text>
                  <Text style={[st.areaHint, { color: C.sub }]} numberOfLines={1}>{a.hint}</Text>
                </View>
                {on && <Icon name="checkmark-circle" size={20} color={ORANGE} />}
              </PressableScale>
            </Animated.View>
          );
        })}
      </View>
    </ScrollView>
  );
}

// ── 3. What an account adds ──────────────────────────────────────────────────────

function Account({ C }: { C: Palette }) {
  const rows: { icon: IconName; title: string; sub: string }[] = [
    { icon: "home", title: "Home and Work, one tap away", sub: "Plan to them from wherever you are" },
    { icon: "notifications", title: "Alerts on your routes", sub: "Jams, police checks and floods reported by riders" },
    { icon: "trophy", title: "Points for helping", sub: "Report a fare or a stage and climb the leaderboard" },
    { icon: "bookmark", title: "Your places and trips, kept", sub: "On this phone and the next one" },
  ];
  return (
    <ScrollView contentContainerStyle={st.page} showsVerticalScrollIndicator={false}>
      <Text style={[st.title, { color: C.text }]}>Make Navigo yours</Text>
      <Text style={[st.body, { color: C.sub }]}>Everything works without an account. One adds a little more:</Text>
      <View style={st.benefits}>
        {rows.map((r, i) => (
          <Animated.View key={r.title} entering={FadeInDown.delay(80 + i * 90).duration(280)} style={st.benefit}>
            <View style={[st.benefitIcon, { backgroundColor: C.chipOn }]}>
              <Icon name={r.icon} size={18} color={ORANGE} />
            </View>
            <View style={st.flex}>
              <Text style={[st.benefitTitle, { color: C.text }]}>{r.title}</Text>
              <Text style={[st.benefitSub, { color: C.sub }]}>{r.sub}</Text>
            </View>
          </Animated.View>
        ))}
      </View>
    </ScrollView>
  );
}

// ── Buttons ─────────────────────────────────────────────────────────────────────

function Primary({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      style={[st.primary, { opacity: disabled ? 0.45 : 1 }]}
    >
      <Text style={st.primaryText}>{label}</Text>
    </PressableScale>
  );
}

function Secondary({ label, onPress, C }: { label: string; onPress: () => void; C: Palette }) {
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button" style={st.secondary}>
      <Text style={[st.secondaryText, { color: C.sub }]}>{label}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 24, height: 40 },
  brand: { flexDirection: "row", alignItems: "center", gap: 6 },
  logo: { width: 26, height: 24 },
  brandName: { fontSize: 19, fontWeight: "800", letterSpacing: -0.4 },
  dots: { flexDirection: "row", alignItems: "center", gap: 5 },
  dot: { height: 6, borderRadius: 3 },
  signIn: { fontSize: 15, fontWeight: "600" },

  page: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 24 },
  centerPage: { alignItems: "center", paddingTop: 40 },
  title: { fontSize: 28, fontWeight: "700", lineHeight: 34, marginTop: 28, letterSpacing: -0.3 },
  body: { fontSize: 16, lineHeight: 24, marginTop: 10 },
  centerText: { textAlign: "center" },

  demo: { borderRadius: 22, padding: 18 },
  demoHead: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 14 },
  demoFrom: { fontSize: 15, fontWeight: "700" },
  demoTag: { fontSize: 11, fontWeight: "700", letterSpacing: 0.6, textTransform: "uppercase" },
  demoRow: { flexDirection: "row", gap: 12 },
  demoRail: { alignItems: "center", width: 28 },
  demoDot: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF" },
  demoLine: { width: 3, flex: 1, minHeight: 18, marginVertical: 2, borderRadius: 2 },
  demoTitleRow: { flexDirection: "row", alignItems: "center", gap: 7, marginTop: 3 },
  demoTitle: { fontSize: 15, fontWeight: "600", flexShrink: 1 },
  demoSub: { fontSize: 13, marginTop: 2, marginBottom: 12 },
  badge: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  badgeText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  demoFoot: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12 },
  demoFare: { fontSize: 20, fontWeight: "800" },

  radar: { width: 240, height: 240, alignItems: "center", justifyContent: "center" },
  radarRing: { position: "absolute", width: 240, height: 240, borderRadius: 120, borderWidth: 2 },
  radarDisc: { position: "absolute", width: 200, height: 200, borderRadius: 100 },
  stageDot: { position: "absolute", width: 22, height: 22, borderRadius: 11, backgroundColor: MATATU, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "#FFFFFF" },
  me: { width: 26, height: 26, borderRadius: 13, backgroundColor: "rgba(255,111,0,0.25)", alignItems: "center", justifyContent: "center" },
  meInner: { width: 14, height: 14, borderRadius: 7, backgroundColor: ORANGE, borderWidth: 2, borderColor: "#FFFFFF" },

  areas: { marginTop: 20, gap: 8 },
  area: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 14, borderWidth: 1.5, paddingHorizontal: 16, paddingVertical: 12 },
  areaName: { fontSize: 16, fontWeight: "600" },
  areaHint: { fontSize: 13, marginTop: 2 },

  benefits: { marginTop: 22, gap: 18 },
  benefit: { flexDirection: "row", gap: 14, alignItems: "flex-start" },
  benefitIcon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  benefitTitle: { fontSize: 16, fontWeight: "600" },
  benefitSub: { fontSize: 14, lineHeight: 20, marginTop: 2 },

  actions: { paddingHorizontal: 24, paddingTop: 10, gap: 6 },
  primary: { backgroundColor: ORANGE, borderRadius: 16, paddingVertical: 16, alignItems: "center" },
  primaryText: { color: "#FFFFFF", fontSize: 17, fontWeight: "700" },
  secondary: { alignItems: "center", paddingVertical: 12 },
  secondaryText: { fontSize: 15, fontWeight: "600" },
});
