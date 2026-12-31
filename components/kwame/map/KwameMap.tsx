// components/kwame/map/KwameMap.tsx
//
// Kwame's map inside the chat. Live (pan, zoom, tap a pin or a greyed-out
// route) for the latest answer and the one the rider taps; a static picture
// of the same scene for older answers, so a long chat stays light. The
// expand button opens it full screen (KwameMapModal).
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import {
  Camera as MbCamera,
  CircleLayer,
  LineLayer,
  MapView as MbMapView,
  ShapeSource,
  SymbolLayer,
  UserLocation,
} from "@rnmapbox/maps";
import { Icon } from "@/components/icons/Icon";
import { KENYA_MAP_LIMITS } from "@/constants/mapLimits";
import { staticMapUrl, type Scene } from "./scene";

// Named imports, cast: the same pattern as components/map/RouteOverlay.
const MapView = MbMapView as unknown as React.ComponentType<any>;
const Camera = MbCamera as unknown as React.ComponentType<any>;
const Source = ShapeSource as unknown as React.ComponentType<any>;
const Line = LineLayer as unknown as React.ComponentType<any>;
const Circle = CircleLayer as unknown as React.ComponentType<any>;
const MbSymbol = SymbolLayer as unknown as React.ComponentType<any>;
const UserDot = UserLocation as unknown as React.ComponentType<any>;

const OTHER_CASING = "#7C8799";
const OTHER_FILL = "#C3CAD5";

export interface KwameMapProps {
  scene: Scene;
  /** A live map, or the static picture. */
  live: boolean;
  height: number;
  width: number;
  dark: boolean;
  /** The pin to bring forward (a place card swiped to). */
  selectedPin?: number | null;
  onPressPin?: (index: number) => void;
  onPressOther?: (journeyIndex: number) => void;
  /** The static picture was tapped: make it live. */
  onActivate?: () => void;
  onExpand?: () => void;
  /** A finger is on the live map (the chat stops scrolling meanwhile). */
  onTouching?: (touching: boolean) => void;
  showUser?: boolean;
  /** Room at the bottom of the map that something covers (full screen). */
  bottomInset?: number;
  rounded?: boolean;
}

export function KwameMap(props: KwameMapProps) {
  const { scene, live, height, width, dark, onActivate, onExpand, rounded = true } = props;
  const [failed, setFailed] = useState(false);
  const url = useMemo(() => (live ? null : staticMapUrl(scene, width, height, dark)), [live, scene, width, height, dark]);

  return (
    <View style={[s.box, { height, borderRadius: rounded ? 16 : 0, backgroundColor: dark ? "#1F1F22" : "#E9ECEF" }]}>
      {live ? (
        <LiveMap {...props} />
      ) : (
        <Pressable onPress={onActivate} style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Explore the map">
          {url && !failed ? (
            <Image source={{ uri: url }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} onError={() => setFailed(true)} cachePolicy="memory-disk" />
          ) : null}
          <View style={[s.chip, { backgroundColor: dark ? "rgba(24,24,27,0.92)" : "rgba(255,255,255,0.95)" }]}>
            <Icon name="hand-left-outline" size={13} color={dark ? "#F4F4F5" : "#111827"} />
            <Text style={[s.chipText, { color: dark ? "#F4F4F5" : "#111827" }]}>Tap to explore</Text>
          </View>
        </Pressable>
      )}
      {onExpand && (
        <Pressable
          onPress={onExpand}
          hitSlop={8}
          style={[s.expand, { backgroundColor: dark ? "rgba(24,24,27,0.92)" : "rgba(255,255,255,0.96)" }]}
          accessibilityRole="button"
          accessibilityLabel="Open the map full screen"
        >
          <Icon name="expand-outline" size={16} color={dark ? "#F4F4F5" : "#111827"} />
        </Pressable>
      )}
    </View>
  );
}

function LiveMap({ scene, dark, selectedPin, onPressPin, onPressOther, onTouching, showUser, bottomInset = 0 }: KwameMapProps) {
  const camera = useRef<any>(null);
  const framed = useRef<string | null>(null);

  // Frame the scene once per new scene (a chosen route keeps the view).
  const key = useMemo(() => (scene.bounds ? `${scene.bounds.ne.join()}|${scene.bounds.sw.join()}` : `${scene.center.join()}|${scene.zoom}`), [scene]);
  useEffect(() => {
    if (framed.current === key) return;
    const first = framed.current === null;
    framed.current = key;
    const run = () =>
      scene.bounds
        ? camera.current?.setCamera({ bounds: scene.bounds, padding: { paddingTop: 40, paddingBottom: 40 + bottomInset, paddingLeft: 36, paddingRight: 36 }, animationDuration: first ? 0 : 500 })
        : camera.current?.setCamera({ centerCoordinate: scene.center, zoomLevel: scene.zoom, padding: { paddingTop: 0, paddingBottom: bottomInset, paddingLeft: 0, paddingRight: 0 }, animationDuration: first ? 0 : 500 });
    // The first frame waits for the map to have a size.
    const t = setTimeout(run, first ? 60 : 0);
    return () => clearTimeout(t);
  }, [key, scene, bottomInset]);

  const others = useMemo(() => ({
    type: "FeatureCollection",
    features: scene.others.flatMap((o) => o.coords.map((c) => ({ type: "Feature", properties: { index: o.index }, geometry: { type: "LineString", coordinates: c } }))),
  }), [scene.others]);
  const rides = useMemo(() => ({
    type: "FeatureCollection",
    features: scene.legs.filter((l) => !l.walk).map((l) => ({ type: "Feature", properties: { color: l.color }, geometry: { type: "LineString", coordinates: l.coords } })),
  }), [scene.legs]);
  const walks = useMemo(() => ({
    type: "FeatureCollection",
    features: scene.legs.filter((l) => l.walk).map((l) => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: l.coords } })),
  }), [scene.legs]);
  const dots = useMemo(() => ({
    type: "FeatureCollection",
    features: scene.dots.map((d) => ({ type: "Feature", properties: { color: d.color }, geometry: { type: "Point", coordinates: d.coord } })),
  }), [scene.dots]);
  const ends = useMemo(() => ({
    type: "FeatureCollection",
    features: [
      ...(scene.start ? [{ type: "Feature", properties: { kind: "start" }, geometry: { type: "Point", coordinates: scene.start } }] : []),
      ...(scene.end ? [{ type: "Feature", properties: { kind: "end" }, geometry: { type: "Point", coordinates: scene.end.coord } }] : []),
    ],
  }), [scene.start, scene.end]);
  const pins = useMemo(() => ({
    type: "FeatureCollection",
    features: scene.pins.map((p) => ({
      type: "Feature",
      properties: { index: p.index, label: p.label, color: p.color, selected: p.index === selectedPin ? 1 : 0 },
      geometry: { type: "Point", coordinates: p.coord },
    })),
  }), [scene.pins, selectedPin]);

  return (
    <View
      style={StyleSheet.absoluteFill}
      onTouchStart={() => onTouching?.(true)}
      onTouchEnd={() => onTouching?.(false)}
      onTouchCancel={() => onTouching?.(false)}
    >
      <MapView
        style={StyleSheet.absoluteFill}
        styleURL={dark ? "mapbox://styles/mapbox/dark-v11" : process.env.EXPO_PUBLIC_MAPBOX_STYLE_URL ?? "mapbox://styles/mapbox/streets-v12"}
        logoEnabled={false}
        attributionEnabled={false}
        scaleBarEnabled={false}
        compassEnabled={false}
        pitchEnabled={false}
        rotateEnabled={false}
      >
        <Camera
          ref={camera}
          {...KENYA_MAP_LIMITS}
          defaultSettings={{ centerCoordinate: scene.center, zoomLevel: scene.bounds ? 12 : scene.zoom }}
        />
        {showUser && <UserDot visible renderMode="normal" showsUserHeadingIndicator={false} />}

        {scene.others.length > 0 && (
          <Source id="kw-others" shape={others} hitbox={{ width: 24, height: 24 }} onPress={(e: any) => {
            const i = e?.features?.[0]?.properties?.index;
            if (typeof i === "number") onPressOther?.(i);
          }}>
            <Line id="kw-others-casing" style={{ lineColor: OTHER_CASING, lineWidth: 7, lineCap: "round", lineJoin: "round" }} />
            <Line id="kw-others-fill" style={{ lineColor: OTHER_FILL, lineWidth: 4, lineCap: "round", lineJoin: "round" }} />
          </Source>
        )}
        <Source id="kw-walks" shape={walks}>
          <Line id="kw-walk" style={{ lineColor: "#8E8E93", lineWidth: 5, lineCap: "round", lineJoin: "round", lineDasharray: [0, 1.6] }} />
        </Source>
        <Source id="kw-rides" shape={rides}>
          <Line id="kw-ride-casing" style={{ lineColor: "#FFFFFF", lineWidth: 9, lineCap: "round", lineJoin: "round" }} />
          <Line id="kw-ride" style={{ lineColor: ["get", "color"], lineWidth: 6, lineCap: "round", lineJoin: "round" }} />
        </Source>
        <Source id="kw-dots" shape={dots}>
          <Circle id="kw-dot" style={{ circleRadius: 3.5, circleColor: ["get", "color"], circleStrokeColor: "#FFFFFF", circleStrokeWidth: 1.5 }} />
        </Source>
        <Source id="kw-ends" shape={ends}>
          <Circle id="kw-end" style={{
            circleRadius: ["match", ["get", "kind"], "start", 6, 8],
            circleColor: ["match", ["get", "kind"], "start", "#FFFFFF", "#FF6F00"],
            circleStrokeColor: ["match", ["get", "kind"], "start", "#111827", "#FFFFFF"],
            circleStrokeWidth: 3,
          }} />
        </Source>
        <Source id="kw-pins" shape={pins} hitbox={{ width: 30, height: 30 }} onPress={(e: any) => {
          const i = e?.features?.[0]?.properties?.index;
          if (typeof i === "number") onPressPin?.(i);
        }}>
          <Circle id="kw-pin" style={{
            circleRadius: ["case", ["==", ["get", "selected"], 1], 15, 11],
            circleColor: ["get", "color"],
            circleStrokeColor: "#FFFFFF",
            circleStrokeWidth: ["case", ["==", ["get", "selected"], 1], 3, 2],
            circleSortKey: ["get", "selected"],
          }} />
          <MbSymbol id="kw-pin-label" style={{
            textField: ["get", "label"],
            textSize: ["case", ["==", ["get", "selected"], 1], 13, 11],
            textColor: "#FFFFFF",
            textFont: ["DIN Pro Bold", "Arial Unicode MS Bold"],
            textAllowOverlap: true,
            textIgnorePlacement: true,
            symbolSortKey: ["get", "selected"],
          }} />
        </Source>
      </MapView>
    </View>
  );
}

const s = StyleSheet.create({
  box: { overflow: "hidden", width: "100%" },
  chip: {
    position: "absolute", left: 10, bottom: 10, flexDirection: "row", alignItems: "center", gap: 5,
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14,
    shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 2,
  },
  chipText: { fontSize: 12, fontWeight: "700" },
  expand: {
    position: "absolute", right: 10, top: 10, width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center",
    shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 2,
  },
});
