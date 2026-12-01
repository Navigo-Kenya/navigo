// components/app/LinkOpening.tsx
//
// What a shared link shows for the moment it takes to look up what it
// points to (a stop, a place, a journey), before the map or the planner opens.
import { ActivityIndicator, StyleSheet, Text, View, useColorScheme } from "react-native";

export function LinkOpening({ label }: { label: string }) {
  const dark = useColorScheme() === "dark";
  return (
    <View style={[s.wrap, { backgroundColor: dark ? "#0F0F0F" : "#F6F3EE" }]}>
      <ActivityIndicator color="#FF6F00" />
      <Text style={[s.label, { color: dark ? "#D4D4D8" : "#4A443C" }]}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  label: { fontSize: 15, fontWeight: "500" },
});
