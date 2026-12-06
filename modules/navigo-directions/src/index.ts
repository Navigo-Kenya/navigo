// modules/navigo-directions: Apple Maps' directions hand-off (iOS only).
import { requireOptionalNativeModule } from "expo-modules-core";
import { Platform } from "react-native";

export interface DirectionsEnd {
  lat?: number;
  lng?: number;
  name?: string;
  /** The rider's own location ("Current Location" in Apple Maps). */
  current: boolean;
}

const mod = Platform.OS === "ios"
  ? requireOptionalNativeModule<{
      isDirectionsRequest(url: string): boolean;
      parseDirectionsRequest(url: string): { from: DirectionsEnd | null; to: DirectionsEnd | null } | null;
    }>("NavigoDirections")
  : null;

/** The two ends of an Apple Maps directions request, or null (not one, or not iOS, or not in this build). */
export function parseDirectionsRequest(url: string): { from: DirectionsEnd | null; to: DirectionsEnd | null } | null {
  try {
    return mod?.isDirectionsRequest(url) ? mod.parseDirectionsRequest(url) : null;
  } catch {
    return null;
  }
}
