// components/indoor/NavigoIndoorMap.tsx
//
// The Navigo indoor map: the inside of a venue drawn as its own map, in the
// street map's place, not as a sticker on top of it.
//
//   - Every floor is in one source, sent to the map once per venue; picking
//     a floor only changes the layers' filters, so it's instant.
//   - Rooms are low 3D blocks with soft edges and ambient occlusion, so the
//     plan reads like a building at a tilt. They grow out of the floor as
//     you zoom in (outdoor to indoor), and again each time the floor
//     changes (a quick rise, on the GPU: vertical scale with a transition).
//   - Inside, the street map around the building is quieted by a wash over
//     the world with the venue cut out, and the basemap's own 3D buildings
//     are switched off (the caller does that through PoiLayer's import), so
//     nothing stands in front of the floor.
//   - A route through the venue draws on each floor it uses, with arrows,
//     its ends, and where it changes floor ("Escalator up to Level 2"),
//     which takes you to that floor when tapped.
//
// Always mounted, empty when there's nothing to show: sources added later
// would land above the route, stops and reports.
import { NAVIGO_BADGES } from "@/assets/icons/navigo/badges";
import type { IndoorRoute } from "@/services/indoorNav/router";
import type { IndoorVenue } from "@/services/venues";
import { INDOOR_KEEP_ZOOM } from "@/utils/indoor";
import { maskShape, routeShape, venueShape } from "@/utils/indoorMap";
import { CircleLayer, FillExtrusionLayer, FillLayer, Images, LineLayer, ShapeSource, SymbolLayer } from "@rnmapbox/maps";
import React, { memo, useEffect, useMemo, useRef, useState } from "react";

const NativeShapeSource = ShapeSource as unknown as React.ComponentType<any>;
const NativeFillLayer = FillLayer as unknown as React.ComponentType<any>;
const NativeExtrusion = FillExtrusionLayer as unknown as React.ComponentType<any>;
const NativeLineLayer = LineLayer as unknown as React.ComponentType<any>;
const NativeSymbolLayer = SymbolLayer as unknown as React.ComponentType<any>;
const NativeCircleLayer = CircleLayer as unknown as React.ComponentType<any>;
const NativeImages = Images as unknown as React.ComponentType<any>;

const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
const ORANGE = "#FF6F00";
const RANK: Record<string, number> = { amenity: 3, opening: 2, unit: 1 };
/** Fades in over the first half zoom, so the floor doesn't pop. */
const fade = (to: number) => ["interpolate", ["linear"], ["zoom"], INDOOR_KEEP_ZOOM, 0, 16.3, to];
/** A label's size: its plan size at zoom 19, smaller further out, larger closer in. */
const LABEL_SIZE = ["interpolate", ["exponential", 1.6], ["zoom"], 17, ["*", ["get", "px"], 0.55], 19, ["get", "px"], 21, ["*", ["get", "px"], 1.8]];

interface Props {
  venue: IndoorVenue | null;
  levelId: string | null;
  /** Entered: the street map is quieted and the building is the map. */
  inside: boolean;
  selectedId: string | null;
  route: IndoorRoute | null;
  dark: boolean;
  /** A space, door or point tapped (the one on top). */
  onPressFeature: (featureId: string) => void;
  /** A floor change on the route tapped: go to that floor. */
  onPressLevel: (levelId: string) => void;
}

export const NavigoIndoorMap = memo(function NavigoIndoorMap({
  venue, levelId, inside, selectedId, route, dark, onPressFeature, onPressLevel,
}: Props) {
  // Built once per snapshot (and theme), never per floor.
  const shape = useMemo(() => (venue ? venueShape(venue, dark) : EMPTY), [venue, dark]);
  const mask = useMemo(() => (venue && inside ? maskShape(venue) : EMPTY), [venue, inside]);
  const routed = useMemo(() => (venue ? routeShape(venue, route) : EMPTY), [venue, route]);

  // Walls rise each time the floor changes: drop to flat, then grow back with a transition.
  const [rise, setRise] = useState(1);
  const lastLevel = useRef(levelId);
  useEffect(() => {
    if (lastLevel.current === levelId) return;
    lastLevel.current = levelId;
    setRise(0.02);
    const t = setTimeout(() => setRise(1), 40);
    return () => clearTimeout(t);
  }, [levelId]);

  const press = useRef({ onPressFeature, onPressLevel });
  press.current = { onPressFeature, onPressLevel };

  const onVenuePress = (e: any) => {
    // Points over doors over spaces; a placed label stands for its space; the floor isn't a place.
    const top = [...(e?.features ?? [])]
      .map((f: any) => (f?.properties?.kind === "label" ? { properties: { id: f.properties.of, kind: "unit" } } : f))
      .filter((f: any) => f?.properties?.kind in RANK)
      .sort((a: any, b: any) => RANK[b.properties.kind] - RANK[a.properties.kind])[0];
    if (top?.properties?.id) press.current.onPressFeature(String(top.properties.id));
  };
  const onRoutePress = (e: any) => {
    const f = (e?.features ?? []).find((x: any) => x?.properties?.to);
    if (f) press.current.onPressLevel(String(f.properties.to));
  };

  const lv = levelId ?? "";
  const onLevel = ["==", ["get", "level"], lv];
  const isKind = (k: string) => ["==", ["get", "kind"], k];
  const selected = selectedId ?? route?.to.featureId ?? "";
  const edge = dark ? "#4B5563" : "#B6BFCB";
  const text = {
    textColor: dark ? "#E5E7EB" : "#1F2937",
    textHaloColor: dark ? "#111827" : "#FFFFFF",
    textHaloWidth: 1.4,
    textSize: LABEL_SIZE,
    textRotate: ["get", "labelRotate"],
    textRotationAlignment: "map",
    textEmissiveStrength: 1,
  };

  return (
    <>
      <NativeImages images={NAVIGO_BADGES} />

      {/* The street map, quieted around the building while you're inside. */}
      <NativeShapeSource id="navigo-indoor-mask" shape={mask}>
        <NativeFillLayer
          id="navigo-indoor-mask-fill"
          style={{
            fillColor: dark ? "#0B0F14" : "#EEF0F3",
            fillOpacity: ["interpolate", ["linear"], ["zoom"], 15, 0.25, 17, 0.62],
            fillOpacityTransition: { duration: 500, delay: 0 },
            fillEmissiveStrength: 1,
          }}
        />
      </NativeShapeSource>

      <NativeShapeSource id="navigo-indoor" shape={shape} onPress={onVenuePress} hitbox={{ width: 14, height: 14 }}>
        <NativeFillLayer
          id="navigo-indoor-floor"
          minZoomLevel={INDOOR_KEEP_ZOOM}
          filter={["all", onLevel, isKind("floor")]}
          style={{ fillColor: ["get", "color"], fillOpacity: fade(0.98), fillEmissiveStrength: 1 }}
        />
        {/* Spaces you walk on or over: car parks, walkways, voids (hatched dark). */}
        <NativeFillLayer
          id="navigo-indoor-flat"
          minZoomLevel={INDOOR_KEEP_ZOOM}
          filter={["all", onLevel, isKind("unit"), ["!", ["get", "room"]]]}
          style={{
            fillColor: ["case", ["get", "void"], dark ? "#05070A" : "#D9DDE3", ["get", "color"]],
            fillOpacity: fade(0.95),
            fillEmissiveStrength: 1,
          }}
        />
        <NativeLineLayer
          id="navigo-indoor-wall"
          minZoomLevel={INDOOR_KEEP_ZOOM}
          filter={["all", onLevel, isKind("floor")]}
          style={{
            lineColor: dark ? "#E5E7EB" : "#2B2A27",
            lineWidth: ["interpolate", ["linear"], ["zoom"], 16, 1, 19, 2.6],
            lineOpacity: fade(0.9),
            lineEmissiveStrength: 1,
          }}
        />
        {/* Rooms: low blocks with soft edges, rising out of the floor as you zoom in. */}
        <NativeExtrusion
          id="navigo-indoor-rooms"
          minZoomLevel={INDOOR_KEEP_ZOOM}
          filter={["all", onLevel, isKind("unit"), ["get", "room"]]}
          style={{
            fillExtrusionColor: ["case", ["==", ["get", "id"], selected], dark ? "#9A4A12" : "#FFC79A", ["get", "color"]],
            fillExtrusionHeight: ["interpolate", ["linear"], ["zoom"], 16.2, 0, 17.6, ["get", "h"]],
            fillExtrusionBase: 0,
            fillExtrusionOpacity: fade(0.96),
            fillExtrusionVerticalGradient: true,
            fillExtrusionEdgeRadius: 0.35,
            fillExtrusionAmbientOcclusionIntensity: 0.35,
            fillExtrusionAmbientOcclusionRadius: 2.5,
            fillExtrusionVerticalScale: rise,
            fillExtrusionVerticalScaleTransition: { duration: rise < 1 ? 0 : 420, delay: 0 },
            fillExtrusionEmissiveStrength: dark ? 0.6 : 0.2,
          }}
        />
        {/* Components: kiosks, benches, planters, signs, at their own height (a hanging sign floats). */}
        <NativeExtrusion
          id="navigo-indoor-fixtures"
          minZoomLevel={17}
          filter={["all", onLevel, isKind("fixture")]}
          style={{
            fillExtrusionColor: ["get", "color"],
            fillExtrusionBase: ["interpolate", ["linear"], ["zoom"], 17, 0, 18.2, ["get", "base"]],
            fillExtrusionHeight: ["interpolate", ["linear"], ["zoom"], 17, 0, 18.2, ["get", "top"]],
            fillExtrusionOpacity: 0.95,
            fillExtrusionEdgeRadius: 0.2,
            fillExtrusionVerticalScale: rise,
            fillExtrusionVerticalScaleTransition: { duration: rise < 1 ? 0 : 420, delay: 0 },
            fillExtrusionEmissiveStrength: dark ? 0.6 : 0.2,
          }}
        />
        <NativeLineLayer
          id="navigo-indoor-room-edge"
          minZoomLevel={INDOOR_KEEP_ZOOM}
          filter={["all", onLevel, isKind("unit")]}
          style={{
            lineColor: edge,
            lineWidth: ["interpolate", ["linear"], ["zoom"], 16, 0.4, 19, 1.1],
            lineOpacity: ["interpolate", ["linear"], ["zoom"], 16, 0.8, 17.6, 0.25],
            lineEmissiveStrength: 1,
          }}
        />
        <NativeLineLayer
          id="navigo-indoor-selected"
          minZoomLevel={INDOOR_KEEP_ZOOM}
          filter={["all", onLevel, ["==", ["get", "id"], selected], ["any", isKind("unit"), isKind("opening")]]}
          style={{ lineColor: ORANGE, lineWidth: ["interpolate", ["linear"], ["zoom"], 16, 2, 19, 4], lineEmissiveStrength: 1 }}
        />
        <NativeLineLayer
          id="navigo-indoor-doors"
          minZoomLevel={16}
          filter={["all", onLevel, isKind("opening")]}
          style={{
            lineColor: ["get", "color"],
            lineWidth: ["interpolate", ["linear"], ["zoom"], 16, 2, 18, 4, 20, 8],
            lineCap: "round",
            lineEmissiveStrength: 1,
          }}
        />
        <NativeSymbolLayer
          id="navigo-indoor-amenities"
          minZoomLevel={17}
          filter={["all", onLevel, isKind("amenity")]}
          style={{
            iconImage: ["get", "icon"],
            iconSize: ["interpolate", ["linear"], ["zoom"], 17, ["case", ["==", ["get", "id"], selected], 0.3, 0.22], 20, ["case", ["==", ["get", "id"], selected], 0.52, 0.4]],
            iconRotate: ["get", "rotate"],
            iconRotationAlignment: "map",
            iconPitchAlignment: "viewport",
            iconAllowOverlap: true,
            iconIgnorePlacement: true,
          }}
        />
        <NativeSymbolLayer
          id="navigo-indoor-labels"
          minZoomLevel={17}
          filter={["all", onLevel, ["!=", ["get", "label"], ""], ["any", isKind("unit"), isKind("amenity")]]}
          style={{
            ...text,
            textField: ["get", "label"],
            textMaxWidth: 8,
            textOffset: ["case", isKind("amenity"), ["literal", [0, 1.3]], ["literal", [0, 0]]],
            textAnchor: ["case", isKind("amenity"), "top", "center"],
            // Points' names win over spaces'; anchors' over small shops'.
            symbolSortKey: ["-", 0, ["+", ["get", "rank"], ["/", ["get", "px"], 100]]],
          }}
        />
        <NativeSymbolLayer
          id="navigo-indoor-placed-labels"
          minZoomLevel={17}
          filter={["all", onLevel, isKind("label")]}
          style={{ ...text, textField: ["get", "label"], textMaxWidth: 12 }}
        />
      </NativeShapeSource>

      {/* The way through: per floor, with arrows, ends and floor changes, under the points and names. */}
      <NativeShapeSource id="navigo-indoor-route" shape={routed} onPress={onRoutePress} hitbox={{ width: 24, height: 24 }}>
        <NativeLineLayer
          id="navigo-indoor-route-casing"
          belowLayerID="navigo-indoor-amenities"
          filter={["all", onLevel, isKind("walk")]}
          style={{ lineColor: "#FFFFFF", lineWidth: ["interpolate", ["linear"], ["zoom"], 16, 5, 20, 13], lineJoin: "round", lineCap: "round", lineEmissiveStrength: 1 }}
        />
        <NativeLineLayer
          id="navigo-indoor-route-line"
          belowLayerID="navigo-indoor-amenities"
          filter={["all", onLevel, isKind("walk")]}
          style={{ lineColor: ORANGE, lineWidth: ["interpolate", ["linear"], ["zoom"], 16, 3, 20, 8], lineJoin: "round", lineCap: "round", lineEmissiveStrength: 1 }}
        />
        <NativeSymbolLayer
          id="navigo-indoor-route-arrows"
          belowLayerID="navigo-indoor-amenities"
          filter={["all", onLevel, isKind("walk")]}
          style={{
            symbolPlacement: "line",
            symbolSpacing: ["interpolate", ["linear"], ["zoom"], 17, 40, 20, 70],
            textField: "›",
            textSize: ["interpolate", ["linear"], ["zoom"], 17, 13, 20, 22],
            textColor: "#FFFFFF",
            textKeepUpright: false,
            textRotationAlignment: "map",
            textAllowOverlap: true,
            textIgnorePlacement: true,
            textEmissiveStrength: 1,
          }}
        />
        <NativeCircleLayer
          id="navigo-indoor-route-ends"
          belowLayerID="navigo-indoor-amenities"
          filter={["all", onLevel, ["any", isKind("start"), isKind("end")]]}
          style={{
            circleRadius: ["interpolate", ["linear"], ["zoom"], 16, 5, 20, 10],
            circleColor: ["case", isKind("start"), "#16A34A", ORANGE],
            circleStrokeColor: "#FFFFFF",
            circleStrokeWidth: 3,
            circleEmissiveStrength: 1,
            circlePitchAlignment: "map",
          }}
        />
        <NativeSymbolLayer
          id="navigo-indoor-route-changes"
          belowLayerID="navigo-indoor-amenities"
          filter={["all", onLevel, ["any", isKind("change"), isKind("arrival")]]}
          style={{
            iconImage: ["get", "icon"],
            iconSize: ["interpolate", ["linear"], ["zoom"], 16, 0.32, 20, 0.5],
            iconAllowOverlap: true,
            iconIgnorePlacement: true,
            textField: ["get", "label"],
            textSize: 13,
            textAnchor: "left",
            textOffset: [1.5, 0],
            textColor: ["case", isKind("change"), "#FFFFFF", dark ? "#E5E7EB" : "#1F2937"],
            textHaloColor: ["case", isKind("change"), ORANGE, dark ? "#111827" : "#FFFFFF"],
            textHaloWidth: ["case", isKind("change"), 4, 1.5],
            textAllowOverlap: true,
            textEmissiveStrength: 1,
            symbolSortKey: 0,
          }}
        />
      </NativeShapeSource>

    </>
  );
});
