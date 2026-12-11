// app/(tabs)/map.tsx
import { IntermStopInfoCard }    from "@/components/map/IntermStopInfoCard";
import { KENYA_MAP_LIMITS } from "@/constants/mapLimits";
import { MapLayersSheet }        from "@/components/map/MapLayersSheet";
import { PoiLayer, type TappedPoi } from "@/components/map/PoiLayer";
import { poiCategoryMeta }       from "@/components/icons/poiCategories";
import { useExploreSearchStore, type ExplorePlaceItem } from "@/store/exploreSearchStore";
import { useMapIntentStore }     from "@/store/mapIntentStore";
import { PoiResultsLayer }       from "@/components/map/PoiResultsLayer";
import { SelectedPlaceLayer }    from "@/components/map/SelectedPlaceLayer";
import { JourneyLandmarksLayer, journeyLandmarkIds } from "@/components/map/JourneyLandmarksLayer";
import { asLandmark, progressAlong, rideCue } from "@/utils/landmarks";
import { useTopUiBottom }        from "@/components/app/mapSheetInsets";
import type { PoiCategory }      from "@/components/icons/NavigoIcons";
import * as Haptics              from "expo-haptics";
import { OfflineNotice }         from "@/components/map/OfflineNotice";
import { ReportLayer }           from "@/components/map/ReportLayer";
import type { ReportLayerHandle } from "@/components/map/ReportLayer";
import { mergeViewportReports } from "@/utils/reportsMerge";
import { TrafficIncidentLayer }  from "@/components/map/TrafficIncidentLayer";
import { splitIncidents, type JamLine } from "@/utils/incidents";
import { BusLayer }              from "@/components/map/BusLayer";
import type { SelectedBusInfo }  from "@/components/map/BusLayer";
import { RouteOverlay }          from "@/components/map/RouteOverlay";
import { SaveWall }              from "@/components/map/SaveWall";
import { DestinationPin }        from "@/components/map/RouteMarkers";
import { DEFAULT_REGION }        from "@/components/map/types";
import { useOnboardingStore }   from "@/store/onboardingStore";
import { startCenter }          from "@/utils/areas";
import type { IntermediateStop } from "@/components/map/types";
import JourneyDetailsSheet       from "@/components/app/JourneyDetailsSheet";
import MapFloatingUI             from "@/components/app/MapFloatingUI";
import NearestStopsSheet         from "@/components/app/NearestStopsSheet";
import ReportDetailCard          from "@/components/app/ReportDetailCard";
import ReportSheet               from "@/components/app/ReportSheet";
import BusDetailsSheet           from "@/components/app/BusDetailsSheet";
import RouteStepsList            from "@/components/app/RouteStepsList";
import StopDetailsSheet          from "@/components/app/StopDetailsSheet";
import StopsLayer                from "@/components/app/StopsLayer";
import { NavigoIndoorMap }       from "@/components/indoor/NavigoIndoorMap";
import { IndoorFloorSelector, IndoorGoInside } from "@/components/indoor/IndoorFloorSelector";
import { IndoorHeader, INDOOR_HEADER_H } from "@/components/indoor/IndoorHeader";
import { IndoorDirectionsSheet } from "@/components/indoor/IndoorDirectionsSheet";
import { IndoorFeatureSheet }    from "@/components/map/IndoorFeatureSheet";
import { IndoorSearchSheet }     from "@/components/map/IndoorSearchSheet";
import { middleOf, venueHas, type IndoorHit } from "@/utils/indoor";
import { useNavigoIndoor }       from "@/hooks/useNavigoIndoor";
import type { IndoorStep }       from "@/services/indoorNav/steps";
import { computeFit }            from "@/utils/cameraFit";
import ARWalkView                from "@/components/ar/ARWalkView";

import { useNavigation }       from "@/hooks/useNavigation";
import { useKwameTripNudges } from "@/hooks/useKwameTripNudges";
import { usePostJourneyStore } from "@/store/postJourneyStore";
import { summarizeJourney, type FinishedJourney } from "@/utils/journeySummary";
import { TripPath }            from "@/utils/tripPath";
import { TripsService }        from "@/services/trips";
import { useMapCamera }        from "@/hooks/useMapCamera";
import { useRouteOverlay }     from "@/hooks/useRouteOverlay";
import { useHeadingTracker }   from "@/hooks/useHeadingTracker";
import { useHeadingStore }     from "@/store/headingStore";
import { RouteService }        from "@/services/route";
import { ReportService }       from "@/services/report";
import type { ReportCategory, ReportVoteResult, TransitReport } from "@/services/report";
import { StopService }         from "@/services/stop";
import { Storage }             from "@/app/lib/storage";
import { buildShortcuts }      from "@/utils/mapShortcuts";
import type { MapShortcutChip } from "@/components/app/MapFloatingUI";
import { CacheService, CACHE_KEYS, CACHE_TTL } from "@/services/cache";
import { UnifiedLocation, useJourneyStore } from "@/store/journeyStore";
import { useMapLayersStore }   from "@/store/mapLayersStore";
import { useNetworkStore }     from "@/store/networkStore";
import { useOfflineMapStore }  from "@/store/offlineMapStore";
import { Stop, humanizeStep, mToNice, sToMin } from "@/utils/mapHelpers";
import { buildFlyThroughKeyframes, flyThroughZoom } from "@/utils/flyThrough";

import { useFocusEffect, useRouter } from "expo-router";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useSavedStore }  from "@/store/savedStore";
import { usePrefsStore }  from "@/store/prefsStore";
import { legProfile, roleSwitchable, type Role } from "@/services/navProfile";
import { useAuthStore }   from "@/store/authStore";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, AppState, Dimensions, Pressable, StyleSheet, Text, View, useColorScheme } from "react-native";
import {
  MapView as MapboxMapView,
  Camera as MapboxCamera,
  PointAnnotation,
  UserLocation,
  CircleLayer,
  LineLayer,
  FillLayer,
  ShapeSource,
  Models,
  ModelLayer,
  CustomLocationProvider,
  RasterDemSource,
  Terrain,
} from "@rnmapbox/maps";
import {
  EMISSIVE,
  cameraFor,
  isRailMode,
  modelScaleArr,
  steadyZoom,
  vehicleHeading,
  modelYaw,
  modelsFor,
  trainCars,
  trainConsist,
  vehicleFor,
} from "@/components/map/nav3d";
import { useMapAmbience } from "@/hooks/useMapAmbience";
import { WeatherEffect } from "@/components/map/WeatherEffect";
import { PRECIP_MIN_ZOOM } from "@/services/mapAmbience";
import { useModelUris } from "@/components/map/navModelAssets";

import MapSearchContextSheet from "@/components/app/MapSearchContextSheet";
import {
  RouteCorridorMapLayers,
  RouteCorridorSheet,
} from "@/components/map/RouteCorridorOverlay";
import type { RouteCorridorResponse } from "@/services/stop";
import { MapService } from "@/services/map";
import { useModerationStore } from "@/store/moderationStore";

/** Live reports refresh this often while the layer is on and the map sits still. */
const REPORTS_REFRESH_MS = 45_000;

const NativeUserLocation  = UserLocation  as unknown as React.ComponentType<any>;
const NativeCircleLayer   = CircleLayer   as unknown as React.ComponentType<any>;
const NativeLineLayer     = LineLayer     as unknown as React.ComponentType<any>;
const NativeFillLayer     = FillLayer     as unknown as React.ComponentType<any>;
const NativeShapeSource   = ShapeSource   as unknown as React.ComponentType<any>;
const NativeModels        = Models        as unknown as React.ComponentType<any>;
const NativeModelLayer    = ModelLayer    as unknown as React.ComponentType<any>;
const NativeRasterDemSource = RasterDemSource as unknown as React.ComponentType<any>;
const NativeTerrain       = Terrain       as unknown as React.ComponentType<any>;

function headingArcGeoJson(
  lat: number,
  lng: number,
  headingDeg: number,
  zoom: number,
  isNavigationMode: boolean // On injecte le statut de navigation
): GeoJSON.Feature<GeoJSON.Polygon> {
  const metersPerPixel = (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, zoom);
  const targetScreenPixels = 22; 
  
  // In navigation the beam is fixed-size so it stays visible between 3D
  // buildings — 28 m reads clearly at nav zoom without dominating the street.
  const R_M = isNavigationMode ? 28 : Math.max(6, Math.min(50, targetScreenPixels * metersPerPixel));

  const HALF = 47; 
  const STEPS = 16; 
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const pts: [number, number][] = [[lng, lat]];

  for (let i = 0; i <= STEPS; i++) {
    const a = ((headingDeg - HALF) + (2 * HALF * i) / STEPS) * (Math.PI / 180);
    pts.push([
      lng + (R_M / (111_320 * cosLat)) * Math.sin(a),
      lat + (R_M / 111_320) * Math.cos(a),
    ]);
  }
  pts.push([lng, lat]);

  return {
    type: "Feature",
    geometry: { type: "Polygon", coordinates: [pts] },
    properties: { layer: "beam" },
  };
}


const { height: SH } = Dimensions.get("window");

const MODEL_TILT_X = 0;
/** Visible height of the place sheet when it opens (MapSearchContextSheet). */
const POI_SHEET_PEEK = 330;

function DroppedPin({ coord, name }: { coord: { latitude: number; longitude: number }; name: string }) {
  const [frozenName, setFrozenName] = useState<string | null>(null);
  const nameRef = useRef(name);
  useLayoutEffect(() => { nameRef.current = name; });
  useEffect(() => {
    const t = setTimeout(() => setFrozenName(nameRef.current), 100);
    return () => clearTimeout(t);
  }, []);
  if (frozenName === null) return null;
  return (
    <PointAnnotation
      id="dropped-pin"
      coordinate={[coord.longitude, coord.latitude]}
      anchor={{ x: 0.5, y: 1.0 }}
    >
      <DestinationPin name={frozenName} />
    </PointAnnotation>
  );
}

export default function MapScreen() {
  const router = useRouter();
  const dark = useColorScheme() === "dark";
  const BG = dark ? "#0F0F0F" : "#F6F7F8";

  const { location: me, navState, locationPermissionDenied, openLocationSettings, gpsLost, wrongDirection, startNavigation, stopNavigation, pauseNavigation, resumeNavigation, isIndoor, canBoardTransit, boardTransit, turn, headingAway, phase, phaseNotice, undoPhase, canAlight, alightTransit, startRide, hazard, voteHazard, toast } = useNavigation();
  // Kwame speaks first on the trip: a report ahead of your matatu, a long wait.
  useKwameTripNudges(hazard);
  // One "You've arrived" screen per arrival, even if the arrival effect runs twice.
  const arrivalShownRef = useRef<string | null>(null);

  const [corridorData, setCorridorData] = useState<RouteCorridorResponse | null>(null);
  const [corridorLoading, setCorridorLoading] = useState(false);
  const [corridorDir, setCorridorDir] = useState<"0" | "1">("0");

  // Where the map opens before it knows where you are: the area picked at
  // first run (get-started), else Nairobi. Read once: the camera's default.
  const [startAt] = useState(() =>
    startCenter(useOnboardingStore.getState().area, { lat: DEFAULT_REGION.latitude, lng: DEFAULT_REGION.longitude }));

  const activeJourney = useJourneyStore((s) => s.activeJourney);
  const setJourney    = useJourneyStore((s) => s.setJourney);
  const tripStatus    = useJourneyStore((s) => s.tripStatus);
  const clearJourney  = useJourneyStore((s) => s.clearJourney);
  
  const navigating    = tripStatus === "IN_TRANSIT";
  const tripPaused    = tripStatus === "PAUSED";
  
  // Vehicle mode once the user is in the vehicle (services/legPhase): on board,
  // or moving in their own car, on their bike, on the boda. Waiting at the
  // stage or for the boda they're on foot. Never from the speed alone: a
  // cyclist going downhill stays a cyclist, a GPS jump stays a walk.
  const isVehicleMode = navigating && (
    phase === "ride"
    || (phase === "go" && navState?.currentSegmentMode != null && navState.currentSegmentMode !== "WALK")
  );

  // Who controls the vehicle on this leg (services/navProfile): a driver gets
  // turn-by-turn, a passenger is kept informed. Car and boda remember the choice.
  const carRole  = usePrefsStore((s) => s.prefs.carRole);
  const bodaRole = usePrefsStore((s) => s.prefs.bodaRole);
  const legProf = useMemo(
    () => (navigating ? legProfile(navState?.currentSegmentMode ?? "WALK", { carRole, bodaRole }) : null),
    [navigating, navState?.currentSegmentMode, carRole, bodaRole]
  );
  const passengerOnStreet = legProf?.role === "passenger" && legProf.kind !== "transit";
  const switchRole = useCallback(() => {
    if (!legProf || !roleSwitchable(legProf.kind)) return;
    const next: Role = legProf.role === "driver" ? "passenger" : "driver";
    Haptics.selectionAsync().catch(() => {});
    usePrefsStore.getState().set(legProf.kind === "car" ? "carRole" : "bodaRole", next);
  }, [legProf]);

  // Immersive navigation: the camera frames each mode its own way (the
  // vehicle's family is enough here; the route picks the exact model below),
  // higher and wider for a passenger.
  const legMode = navState?.currentSegmentMode ?? "WALK";
  const navFamily = navigating
    ? vehicleFor(!isVehicleMode ? "WALK" : legMode === "WALK" ? "BUS" : legMode) // on a walk but riding: boarded early
    : null;
  const navCamera = useMemo(
    () => (navFamily ? cameraFor(navFamily, passengerOnStreet) : null),
    [navFamily, passengerOnStreet]
  );

  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const layers          = useMapLayersStore((s) => s.layers);
  const isOnline        = useNetworkStore((s) => s.isOnline);
  const offlinePack     = useOfflineMapStore((s) => s.pack);

  // The style URL that has finished loading. Overlays mount only once the
  // *current* style is ready: a plain boolean stays true for one render after
  // a style switch, and a short timer could fire before a slow style was
  // ready, so sources and layers got added to a style that wasn't loaded
  // ("Source 'stops' is not in style").
  const [loadedStyleURL, setLoadedStyleURL] = useState<string | null>(null);

  const activeStyleURL = useMemo(() => {
    if (layers.mapType === "satellite") return "mapbox://styles/mapbox/satellite-streets-v12";
    if (layers.mapType === "hybrid")    return "mapbox://styles/mapbox/outdoors-v12";
    // Traffic is our own TomTom layer drawn on top (TrafficIncidentLayer), not
    // a separate Mapbox style: same data as the route times, no style reload.
    return dark
      ? "mapbox://styles/mapbox/dark-v11"
      : (process.env.EXPO_PUBLIC_MAPBOX_STYLE_URL ?? "mapbox://styles/mapbox/streets-v12");
  }, [layers.mapType, dark]);

  const activeStyleRef = useRef(activeStyleURL);
  activeStyleRef.current = activeStyleURL;
  const styleLoaded = loadedStyleURL === activeStyleURL;

  // Fallback only, in case onDidFinishLoadingStyle never fires for a style.
  useEffect(() => {
    const failsafeTimer = setTimeout(() => setLoadedStyleURL(activeStyleURL), 5000);
    return () => clearTimeout(failsafeTimer);
  }, [activeStyleURL]);

  const { journeys, addJourney, removeJourney } = useSavedStore();
  const savedPlaces = useSavedStore((s) => s.places);
  const { prefs, load: loadPrefs } = usePrefsStore();
  useEffect(() => { loadPrefs(); }, [loadPrefs]);

  const isSaved = useMemo(() =>
    activeJourney
      ? journeys.some((j) =>
          j.from_name === activeJourney.fromLoc.name &&
          j.to_name   === activeJourney.toLoc.name
        )
      : false,
    [journeys, activeJourney]
  );

  const savedJourneyId = useMemo(() =>
    activeJourney
      ? journeys.find((j) =>
          j.from_name === activeJourney.fromLoc.name &&
          j.to_name   === activeJourney.toLoc.name
        )?.id
      : undefined,
    [journeys, activeJourney]
  );

  const handleSaveJourney = async (label?: string) => {
    if (!isAuthenticated) { setShowSaveWall(true); return; }
    if (!activeJourney) return;
    const { fromLoc, toLoc, route } = activeJourney;
    await addJourney({
      label: label ?? null,
      from_name: fromLoc.name,
      from_lat:  fromLoc.lat,
      from_lng:  fromLoc.lng,
      from_id:   fromLoc.id ?? null,
      from_type: fromLoc._type,
      to_name:   toLoc.name,
      to_lat:    toLoc.lat,
      to_lng:    toLoc.lng,
      to_id:     toLoc.id ?? null,
      to_type:   toLoc._type,
      summary:   route.summary,
      duration:  route.total_duration,
      route,
    });
  };

  const handleUnsaveJourney = async () => {
    if (savedJourneyId !== undefined) await removeJourney(savedJourneyId);
  };

  const stepsScrollRef = useRef<any>(null);
  const speedKph = Math.round((me?.speed ?? 0) * 3.6);

  const [showSaveWall,    setShowSaveWall]    = useState(false);
  const [reportSheetOpen, setReportSheetOpen] = useState(false);
  /** A type picked before the sheet opened (the Contribute tab). */
  const [reportInitialType, setReportInitialType] = useState<ReportCategory | null>(null);
  const [arOpen,          setArOpen]          = useState(false);
  const [layersOpen,      setLayersOpen]      = useState(false);
  const [followMe,   setFollowMe]   = useState(true);
  const [headingUp,  setHeadingUp]  = useState(false);
  const [navStarted, setNavStarted] = useState(false);
  const [selected,        setSelected]        = useState<Stop | null>(null);
  const [nearestOpen,     setNearestOpen]     = useState(false);
  const [nearestStops,    setNearestStops]    = useState<UnifiedLocation[]>([]);
  const [activeReports,   setActiveReports]   = useState<TransitReport[]>([]);
  const [trafficJams,     setTrafficJams]     = useState<JamLine[]>([]);
  const [selectedReport,  setSelectedReport]  = useState<{ report: TransitReport; count: number } | null>(null);
  // A road report the rider reported, or whose author they blocked: off the
  // map at once (the API leaves it out of the next viewport load).
  const moderationHidden = useModerationStore((st) => st.hidden);
  useEffect(() => {
    const gone = (id: string) => !!moderationHidden[`transit_report:${id}`];
    setActiveReports((prev) => (prev.some((r) => gone(String(r.id))) ? prev.filter((r) => !gone(String(r.id))) : prev));
    setSelectedReport((sel) => (sel && gone(String(sel.report.id)) ? null : sel));
  }, [moderationHidden]);
  const [allStops,        setAllStops]        = useState<Stop[]>([]);
  const [selectedIntermStop, setSelectedIntermStop] = useState<IntermediateStop | null>(null);
  const [viewCenter,     setViewCenter]     = useState<{ lat: number; lng: number } | null>(null);
  const [viewZoom,       setViewZoom]       = useState<number>(13);
  const [cameraHeading,  setCameraHeading]  = useState(0);
  const [longPressCoord,   setLongPressCoord]   = useState<{ latitude: number; longitude: number } | null>(null);
  const [longPressName,    setLongPressName]    = useState<string>("Dropped pin");

  const [selectedBus,   setSelectedBus]   = useState<SelectedBusInfo | null>(null);
  const [followingBus,  setFollowingBus]  = useState(false);
  const lastFollowCoordRef                = useRef<[number, number] | null>(null);
  const lastCamRef                        = useRef({ lat: 0, lng: 0, zoom: 0, pitch: 0 });

  const mapRef             = useRef<MapboxMapView>(null);
  const cameraRef          = useRef<MapboxCamera>(null);
  const camera             = useMapCamera(mapRef, cameraRef);
  const chipJustPressedRef = useRef(false);
  const compassBusyRef     = useRef(false);
  const lastSentHdgRef     = useRef<number>(0);

  const isVehicleModeRef = useRef(isVehicleMode);
  useEffect(() => { isVehicleModeRef.current = isVehicleMode; }, [isVehicleMode]);

  const headingUpRef = useRef(headingUp);
  useEffect(() => { headingUpRef.current = headingUp; }, [headingUp]);

  const navViewRef = useRef(prefs.navView);
  useEffect(() => { navViewRef.current = prefs.navView; }, [prefs.navView]);

  const isNavigationMode = navStarted;

  // Indoor maps: the venue on screen once zoomed in (a station's platforms,
  // halls and doors), its floor picker, and the space tapped.
  // The Navigo indoor map: peeking at a venue as you zoom in, or inside it
  // (its own map: the street quieted, the plans at their own bearing), with
  // its floors, the space tapped, and the way through it.
  const indoor = useNavigoIndoor(viewCenter, viewZoom, !isNavigationMode, me ? { lat: me.latitude, lng: me.longitude } : null);
  const [indoorFeatureId, setIndoorFeatureId] = useState<string | null>(null);
  const [indoorSearchOpen, setIndoorSearchOpen] = useState(false);
  const setIndoorLevel = indoor.setLevelId;
  const pickIndoorLevel = useCallback((levelId: string) => {
    setIndoorFeatureId(null);
    setIndoorLevel(levelId);
  }, [setIndoorLevel]);
  const openIndoorSearch = useCallback(() => { setIndoorFeatureId(null); setIndoorSearchOpen(true); }, []);
  // Inside, the building is the map: a stop picked outside lets go (the place you went in
  // from stays, and its sheet comes back when you leave). Leaving closes the building's sheets.
  const indoorInside = indoor.inside;
  useEffect(() => {
    if (indoorInside) setSelected(null);
    else { setIndoorFeatureId(null); setIndoorSearchOpen(false); }
  }, [indoorInside]);

  const indoorVenue = indoor.venue;
  const indoorBearing = indoorVenue?.venue.view_bearing ?? 0;
  /** The camera onto part of the venue: tilted, turned to the plans' bearing, clear of the sheet. */
  const indoorFrame = useCallback((coords: number[][], bottom: number, duration: number, minZoom = 17.4) => {
    const { width, height } = Dimensions.get("window");
    const fit = computeFit(coords.map(([lng, lat]) => ({ latitude: lat, longitude: lng })), { top: 150, right: 50, bottom, left: 80 }, width, height);
    if (!fit) return;
    setFollowMe(false);
    camera.animateTo({
      center: { longitude: fit.center[0], latitude: fit.center[1] },
      zoom: Math.min(20, Math.max(minZoom, fit.zoom + 0.3)),
      heading: indoorBearing,
      pitch: 46,
      padding: fit.padding,
      duration,
      mode: "flyTo",
    });
  }, [camera, indoorBearing]);

  // Going in: the camera turns to the building at the plans' own bearing, tilted so rooms read as rooms.
  const enteredUuid = indoor.inside ? indoorVenue?.venue.uuid ?? null : null;
  const wasInside = useRef(false);
  useEffect(() => {
    if (enteredUuid && indoorVenue) {
      wasInside.current = true;
      const outline = indoorVenue.venue.outline;
      const ring = outline?.type === "Polygon" ? outline.coordinates[0] : outline?.type === "MultiPolygon" ? outline.coordinates[0][0] : null;
      const pt = indoorVenue.venue.display_point?.coordinates;
      indoorFrame(ring ?? (pt ? [pt] : []), 120, 1100);
    } else if (!enteredUuid && wasInside.current) {
      // Coming out: flat and north up again, at street level.
      wasInside.current = false;
      camera.animateTo({ heading: 0, pitch: 0, zoom: 16, duration: 700, mode: "easeTo" });
    }
    // Only on going in or out: once inside, the camera is the rider's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enteredUuid]);

  // A new route: its first floor, framed from the start to where it leaves that floor.
  const indoorRoute = indoor.route;
  useEffect(() => {
    if (!indoorRoute) return;
    setIndoorLevel(indoorRoute.from.levelId);
    setIndoorFeatureId(null);
    const first = indoorRoute.legs[0];
    indoorFrame(first && first.coords.length ? first.coords : [indoorRoute.from.at], 300, 800);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indoorRoute]);

  /** A step tapped: its floor and its place. A floor change goes to where it takes you. */
  const focusIndoorStep = useCallback((step: IndoorStep) => {
    const levelId = step.toLevelId ?? step.levelId;
    setIndoorLevel(levelId);
    const leg = indoorRoute?.legs.find((l) => l.levelId === levelId);
    if (step.toLevelId && leg && leg.coords.length > 1) indoorFrame(leg.coords, 300, 650);
    else indoorFrame([step.toAt ?? step.at], 300, 650, 19);
  }, [setIndoorLevel, indoorRoute, indoorFrame]);

  /** "Inside" on a sheet: into the venue there, or just there when nothing is mapped. */
  const goInsideRef = useRef<(lat: number, lng: number) => void>(() => {});

  // ── NATIVE FOLLOW (#18) ──
  // Puck + camera follow run on the native/UI thread: the engine feeds 1 Hz
  // snapped fixes into CustomLocationProvider, Mapbox interpolates the puck
  // at 60 fps and followUserLocation drives the camera — immune to JS stalls.
  // prefs.nativeFollow=false restores the JS glide + camera loops.
  const nativeFollowPref   = prefs.nativeFollow;
  const nativeFollowActive = nativeFollowPref && isNavigationMode && followMe;

  // Flat overview pulls back to zoom 15.5 automatically
  const targetZoom = useMemo(() => {
    if (!headingUp) return 15.5;
    const kph = (me?.speed ?? 0) * 3.6;
    if (navCamera) return navCamera.zoom(kph);
    if (isVehicleMode) {
      return kph < 5 ? 17.2 : kph < 30 ? 17.2 - ((kph - 5) / 25) * 0.8 : kph < 80 ? 16.4 - ((kph - 30) / 50) * 0.9 : 15.5;
    }
    return kph < 5 ? 19.2 : kph < 30 ? 19.2 - ((kph - 5) / 25) * 1.2 : 18.0;
  }, [headingUp, me?.speed, isVehicleMode, navCamera]);
  // The zoom the camera follows at: steady through a matatu's stop-and-go
  // (TestFlight: the camera "bugging"), so it only moves for a real change.
  const followZoomRef = useRef(targetZoom);
  followZoomRef.current = steadyZoom(followZoomRef.current, targetZoom);
  const followZoom = followZoomRef.current;
  /** Where a flight back to the rider lands: right where the follow camera takes over (no second move). */
  const followTargetRef = useRef({ heading: 0, pitch: 0, zoomUp: 17.2 });

  // Flat overview drops pitch to 0 automatically
  const followPitch = headingUp ? (navCamera?.pitch ?? (isVehicleMode ? 65 : 55)) : 0;

  // Keep the screen on for the whole navigation session.
  useEffect(() => {
    if (!isNavigationMode) return;
    activateKeepAwakeAsync("navigo-nav").catch(() => {});
    return () => { deactivateKeepAwake("navigo-nav"); };
  }, [isNavigationMode]);

  // Camera loop reads nav state (route bearing) without re-subscribing.
  const navStateRef = useRef(navState);
  useEffect(() => { navStateRef.current = navState; }, [navState]);

  // Target of the most recent programmatic flight — the camera loop adopts it
  // when it resumes, instead of slowly re-slewing from a stale zoom (the
  // "recenter works once, then everything re-animates slowly" glitch).
  const flightCamRef = useRef<{ zoom: number; pitch: number; at: number } | null>(null);

  useHeadingTracker();

  const [beamHeading, setBeamHeading] = useState(() => useHeadingStore.getState().heading);
  useEffect(() => {
    return useHeadingStore.subscribe((s) => {
      setBeamHeading((prev) => {
        const delta = Math.abs(((s.heading - prev + 540) % 360) - 180);
        // Drop threshold to 0.5 for real-time 60fps tracking
        return delta >= 0.5 ? s.heading : prev;
      });
    });
  }, []);

  // Puck heading, which the camera follows and the vehicle faces. On foot:
  // the compass, for true FPV. In a vehicle: where it's going (TestFlight:
  // the camera spun with the phone in a matatu): the route's bearing when
  // on the line, else the GPS course while moving, else where it last faced.
  // Never the compass: a phone in a passenger's hand points anywhere.
  const vehicleHeadingRef = useRef<number | null>(null);
  const puckHeading = useMemo(() => {
    if (!isVehicleMode) {
      vehicleHeadingRef.current = null;
      return beamHeading;
    }
    const h = vehicleHeading({
      routeBearing: navState?.routeBearing,
      distanceFromRouteM: navState?.distanceFromRouteM,
      gpsCourse: me?.heading,
      speedMps: me?.speed,
      last: vehicleHeadingRef.current ?? beamHeading,
    });
    vehicleHeadingRef.current = h;
    return h;
  }, [isVehicleMode, navState?.routeBearing, navState?.distanceFromRouteM, me?.heading, me?.speed, beamHeading]);
  followTargetRef.current = {
    heading: puckHeading,
    pitch: navCamera?.pitch ?? (isVehicleMode ? 65 : 45),
    // The heading-up zoom, also while the overview is showing (for the toggle back).
    zoomUp: Math.round((navCamera?.zoom((me?.speed ?? 0) * 3.6) ?? 17.2) * 4) / 4,
  };

  const meRef = useRef(me);
  useEffect(() => { meRef.current = me; }, [me]);

  const reportFetchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reportReqId      = useRef(0);

  const reportLayerRef      = useRef<ReportLayerHandle>(null);
  const isUserGesturingRef  = useRef(false);
  const isProgrammaticFlightRef = useRef(false);
  const isFlatOverviewRef = useRef(false);
  // Timestamps exactly when the camera was locked
  const lockEngagedAtRef = useRef<number>(0);

  const followMeRef = useRef(followMe);
  useEffect(() => { followMeRef.current = followMe; }, [followMe]);

  // Ref so that handleRegionChange and Mapbox callbacks can read nativeFollowActive
  // without a re-render cycle. Updated inline (synchronous with every render) AND
  // immediately in any handler that changes follow state — this closes the race window
  // where Mapbox fires onRegionIsChanging between setState and the next render.
  const nativeFollowActiveRef = useRef(nativeFollowActive);
  nativeFollowActiveRef.current = nativeFollowActive; // Always in sync with current render

  const prevRegionRef = useRef<{ lat: number; lng: number; zoom: number } | null>(null);
  useEffect(() => { prevRegionRef.current = null; }, [navigating]);

  const lastBoundsRef    = useRef<{ north: number; south: number; east: number; west: number } | null>(null);

  const meLat   = me?.latitude  ?? null;
  const meLng   = me?.longitude ?? null;

  // ── Shortcuts at the front of the chip row (utils/mapShortcuts) ──
  // The stage nearest you: fetched once there's a fix, again after moving 300 m.
  const [nearestStage, setNearestStage] = useState<Stop | null>(null);
  const nearestAtRef = useRef<{ lat: number; lng: number } | null>(null);
  useEffect(() => {
    if (meLat == null || meLng == null) return;
    const last = nearestAtRef.current;
    if (last && Math.hypot((meLat - last.lat) * 111_320, (meLng - last.lng) * 111_320 * Math.cos(meLat * Math.PI / 180)) < 300) return;
    nearestAtRef.current = { lat: meLat, lng: meLng };
    StopService.getNearbyStops(meLat, meLng, 1000, 1)
      .then((list) => setNearestStage((list?.[0] as Stop | undefined) ?? null))
      .catch(() => {});
  }, [meLat, meLng]);
  // Your last places (the search screen keeps them), re-read when the map comes back.
  const [recentPlaces, setRecentPlaces] = useState<{ id: string; name: string; lat: number; lng: number }[]>([]);
  useFocusEffect(useCallback(() => {
    Storage?.getItem("location-recents-v1")
      .then((raw) => setRecentPlaces(raw ? (JSON.parse(raw) as typeof recentPlaces) : []))
      .catch(() => {});
  }, []));
  const meSpeed = me?.speed     ?? 0;

  const { walkLegs, transitLegs, nodeMarkers, locMarkers, intermediateStops, steps, routeInfo, routeLoading } =
    useRouteOverlay(activeJourney, camera);

  // ── ROUTE PREVIEW FLY-THROUGH ──
  // ~4 s camera sweep along the whole journey before "Start". Auto-runs once
  // per new route; replayable from the journey sheet; any user gesture,
  // Start, or clearing the journey cancels it instantly.
  const flyThroughActiveRef = useRef(false);
  const flyThroughTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const flyThroughSeenRouteRef = useRef<any>(null);

  const journeyCoords = useMemo(() => {
    const legs = [...walkLegs, ...transitLegs]
      .map((l) => ({ segIdx: parseInt(l.id.split("-")[1], 10) || 0, coords: l.coords }))
      .sort((a, b) => a.segIdx - b.segIdx);
    return legs.flatMap((l) => l.coords);
  }, [walkLegs, transitLegs]);

  const cancelFlyThrough = useCallback(() => {
    if (!flyThroughActiveRef.current) return;
    flyThroughActiveRef.current = false;
    flyThroughTimersRef.current.forEach(clearTimeout);
    flyThroughTimersRef.current = [];
    isProgrammaticFlightRef.current = false;
  }, []);
  // Leaving the map mid-sweep: no camera moves left queued against a map that's gone.
  useEffect(() => () => {
    flyThroughTimersRef.current.forEach(clearTimeout);
    flyThroughTimersRef.current = [];
  }, []);

  const runFlyThrough = useCallback(() => {
    if (flyThroughActiveRef.current || journeyCoords.length < 2) return;
    const frames = buildFlyThroughKeyframes(journeyCoords, 6);
    if (frames.length < 2) return;

    cancelFlyThrough();
    flyThroughActiveRef.current = true;
    isProgrammaticFlightRef.current = true;

    const zoom   = flyThroughZoom(routeInfo?.distance ?? 3000);
    const stepMs = 4000 / frames.length;

    frames.forEach((f, i) => {
      flyThroughTimersRef.current.push(setTimeout(() => {
        if (!flyThroughActiveRef.current) return;
        camera.animateTo({
          center:  { latitude: f.center.latitude, longitude: f.center.longitude },
          zoom,
          pitch:   45,
          heading: f.heading,
          duration: stepMs,
          mode: "linearTo", // Crucial for chaining! Prevents easing to a dead stop at every waypoint.
        });
      }, i * stepMs));
    });

    // Land back on the standard overview fit.
    flyThroughTimersRef.current.push(setTimeout(() => {
      if (!flyThroughActiveRef.current) return;
      flyThroughActiveRef.current = false;
      isProgrammaticFlightRef.current = false;
      camera.fitCoordinates(journeyCoords, { top: 140, right: 40, bottom: 320, left: 40 });
    }, frames.length * stepMs + 100));
  }, [journeyCoords, routeInfo, camera, cancelFlyThrough]);

  // Auto-run once per freshly loaded route (AI routes auto-start nav instead).
  useEffect(() => {
    if (!activeJourney?.route || activeJourney.route.is_ai_derived) return;
    if (navStarted || journeyCoords.length < 2) return;
    if (flyThroughSeenRouteRef.current === activeJourney.route) return;
    flyThroughSeenRouteRef.current = activeJourney.route;
    const t = setTimeout(runFlyThrough, 1100); // let the overview fit settle first
    return () => clearTimeout(t);
  }, [activeJourney, journeyCoords, navStarted, runFlyThrough]);

  useEffect(() => {
    if (activeJourney) {
      setSelected(null);
      setFollowMe(false);
      followMeRef.current = false;
      isFlatOverviewRef.current = true;
    } else {
      setFollowMe(true);
      followMeRef.current = true;
      isFlatOverviewRef.current = false;
    }
  }, [activeJourney]);

  useEffect(() => {
    (async () => {
      const cached = await CacheService.get<Stop[]>(CACHE_KEYS.STOPS_ALL, CACHE_TTL.STOPS);
      if (cached?.length) setAllStops(cached);
      try {
        const live = await StopService.getAllStops();
        const stops = live as unknown as Stop[];
        setAllStops(stops);
        CacheService.set(CACHE_KEYS.STOPS_ALL, stops);
      } catch (e) {
        if (!cached?.length) console.warn("Failed to load all stops", e);
      }
    })();
  }, []);

  useEffect(() => {
    CacheService.get<TransitReport[]>(CACHE_KEYS.REPORTS_VIEWPORT, CACHE_TTL.REPORTS)
      .then((cached) => { if (cached?.length) setActiveReports(cached); })
      .catch(() => {});
  }, []);

  useEffect(() => () => {
    if (reportFetchTimer.current) clearTimeout(reportFetchTimer.current);
  }, []);

  useEffect(() => {
    if (meLat == null || meLng == null || !nearestOpen) return;
    StopService.getNearbyStops(meLat, meLng, 2000, 5)
      .then(setNearestStops)
      .catch((e) => console.warn(e));
  }, [meLat, meLng, nearestOpen]);

  useEffect(() => {
    if (meLat == null || meLng == null || !followMe || isNavigationMode) return;
    if (isProgrammaticFlightRef.current) return; 

    camera.animateTo({ center: { latitude: meLat, longitude: meLng }, zoom: 16, heading: 0, duration: 300 });
  }, [meLat, meLng, followMe, isNavigationMode, camera]);


  const handleRecenter = useCallback(() => {
    lockEngagedAtRef.current = Date.now(); // Stamp lock
    setFollowMe(true);
    followMeRef.current = true;
    if (nativeFollowPref && isNavigationMode) {
      nativeFollowActiveRef.current = true;
      return;
    }
    if (meRef.current) {
      isProgrammaticFlightRef.current = true;
      isUserGesturingRef.current = false;
      flightCamRef.current = { zoom: 16, pitch: 0, at: Date.now() };

      camera.animateTo({
        center: { latitude: meRef.current.latitude, longitude: meRef.current.longitude },
        zoom: 16,
        duration: 1000
      });
      setTimeout(() => { isProgrammaticFlightRef.current = false; }, 1050);
    }
  }, [camera, nativeFollowPref, isNavigationMode]);


  // ── CAMERA LOOP (JS fallback — native followUserLocation owns the camera
  //    when prefs.nativeFollow is on) ──
  useEffect(() => {
    if (!isNavigationMode || !followMe || nativeFollowPref) return;

    let smooth    = useHeadingStore.getState().heading || 0;
    let committed = smooth;

    let anchorGps    = smooth;
    let anchorCmp    = useHeadingStore.getState().heading;
    let lastAnchorMs = 0;

    // Slew-rate-limited zoom & pitch: instead of jumping straight to the
    // speed-derived zoom (pumping) or flipping pitch 45↔70 on mode change,
    // ease toward the target a bounded amount per tick.
    // null = re-adopt on next active tick (start, or after a flight/gesture).
    let slewZoom:  number | null = null;
    let slewPitch: number | null = null;
    const ZOOM_SLEW_PER_TICK  = 0.18; // hard cap ≈1.8 zoom levels / s
    const PITCH_SLEW_PER_TICK = 3.0;  // hard cap ≈30° / s

    if (!headingUpRef.current) {
      camera.animateTo({ heading: 0, duration: 400 });
      lastSentHdgRef.current = 0;
    } else {
      lastSentHdgRef.current = committed;
    }

    const id = setInterval(() => {
      if (isProgrammaticFlightRef.current) {
        // A flight is moving the camera elsewhere; resync slews when we resume.
        slewZoom = null;
        slewPitch = null;
        return;
      }

      const pos = meRef.current;
      if (!pos) return;
      if (isUserGesturingRef.current) {
        slewZoom = null;
        slewPitch = null;
        return;
      }

      const vehicleMode = isVehicleModeRef.current;
      const speed       = pos.speed ?? 0;
      const compass     = useHeadingStore.getState().heading;
      const gpsHeading  = pos.heading ?? null;
      const gpsWeight   = Math.min(1.0, Math.max(0, (speed - 0.5) / 2.5));
      const now         = Date.now();

      if (gpsHeading != null && now - lastAnchorMs >= 2500) {
        anchorGps    = gpsHeading;
        anchorCmp    = compass;
        lastAnchorMs = now;
      }

      let rawHeading: number;
      if (vehicleMode) {
        // In a matatu the compass is junk (metal body) and GPS heading is
        // noisy at low speed. The route bearing at the projected position is
        // the truth — and when the vehicle is at rest, freeze the heading
        // entirely so the camera doesn't spin at stops.
        const routeBearing = navStateRef.current?.routeBearing;
        rawHeading = speed < 0.8
          ? smooth // at rest: hold current heading
          : (routeBearing ?? gpsHeading ?? compass);
      } else {
        // For walking FPV, bypass GPS fusion entirely so it exactly mirrors the beam.
        rawHeading = compass;
      }
      const diff = ((rawHeading - smooth + 540) % 360) - 180;
      // Instant tracking (1.0) for walking, smooth (0.75) for vehicles
      smooth     = (smooth + (vehicleMode ? 0.75 : 1.0) * diff + 360) % 360;

      const delta = Math.abs(((smooth - committed + 540) % 360) - 180);
      // Lower threshold so the camera responds to micro-movements instantly
      if (delta >= 0.5) committed = smooth;

      const isFlat = !headingUpRef.current || navViewRef.current === "flat";

      const speedKphCam = speed * 3.6;
      // Separate zoom curves: walking hugs the street; transit sits further
      // out (a bus at a red light must NOT zoom into 19.2 like a pedestrian).
      const calcZoom = vehicleMode
        ? ( speedKphCam < 5  ? 17.2
          : speedKphCam < 30 ? 17.2 - ((speedKphCam -  5) / 25) * 0.8
          : speedKphCam < 80 ? 16.4 - ((speedKphCam - 30) / 50) * 0.9
          :                    15.5)
        : ( speedKphCam < 5  ? 19.2
          : speedKphCam < 30 ? 19.2 - ((speedKphCam -  5) / 25) * 1.2
          :                    18.0);

      const targetZoom  = isFlat ? 15.5 : Math.max(15.0, Math.min(19.5, calcZoom));
      const targetPitch = isFlat ? 0 : (vehicleMode ? 65 : 45);

      // Adopt on the first tick after start/flight/gesture. A fresh
      // programmatic flight already put the camera at its own target — start
      // from THAT, not from the stale pre-flight zoom (otherwise every
      // recenter is followed by a second slow re-animation).
      if (slewZoom == null || slewPitch == null) {
        const f = flightCamRef.current;
        const freshFlight = f && now - f.at < 4000;
        slewZoom  = freshFlight ? f.zoom  : (prevRegionRef.current?.zoom ?? targetZoom);
        slewPitch = freshFlight ? f.pitch : targetPitch;
      }
      // Proportional chase with a hard cap: fast when far, gentle when close.
      const zErr = targetZoom - slewZoom;
      const pErr = targetPitch - slewPitch;
      slewZoom  += Math.abs(zErr) < 0.02 ? zErr : Math.max(-ZOOM_SLEW_PER_TICK,  Math.min(ZOOM_SLEW_PER_TICK,  zErr * 0.22));
      slewPitch += Math.abs(pErr) < 0.30 ? pErr : Math.max(-PITCH_SLEW_PER_TICK, Math.min(PITCH_SLEW_PER_TICK, pErr * 0.25));

      const finalZoom = slewZoom;

      const mpp = (Math.cos(pos.latitude * Math.PI / 180) * 156543) / Math.pow(2, finalZoom);
      const sheetCompM = Math.min(100, 155 * mpp);
      const netOffsetM = isFlat ? 0 : (vehicleMode ? SH * 0.20 * mpp : 50 - sheetCompM);

      const hRad      = (committed * Math.PI) / 180;
      const cosLat    = Math.cos(pos.latitude * Math.PI / 180);
      const offsetDeg = netOffsetM / 111_320;
      
      const targetHeading = (!isFlat && headingUpRef.current) ? committed : 0;
      const camHRad       = headingUpRef.current ? hRad : 0;

      const centerLat = pos.latitude  + offsetDeg * Math.cos(camHRad);
      const centerLng = pos.longitude + offsetDeg * Math.sin(camHRad) / cosLat;

      const pitch = slewPitch;

      const hdgDelta = Math.abs(((targetHeading - lastSentHdgRef.current + 540) % 360) - 180);
      const hdgThreshold = headingUpRef.current ? 1.0 : (vehicleMode ? 2.0 : 5.0);
      const sendHdg = hdgDelta >= hdgThreshold && (headingUpRef.current || speed >= 0.5) && !compassBusyRef.current;

      const last = lastCamRef.current;
      const moved = 
        Math.abs(centerLat - last.lat) > 0.000005 ||
        Math.abs(centerLng - last.lng) > 0.000005 ||
        Math.abs(finalZoom - last.zoom) > 0.05 ||
        Math.abs(pitch - last.pitch) > 1.0;

      if (moved || sendHdg) {
        if (sendHdg) lastSentHdgRef.current = targetHeading;
        lastCamRef.current = { lat: centerLat, lng: centerLng, zoom: finalZoom, pitch };
        
        // PERFECT SYNC
        camera.animateTo({
          center:   { latitude: centerLat, longitude: centerLng },
          zoom:     finalZoom,
          ...(sendHdg ? { heading: targetHeading } : {}),
          pitch,
          duration: 100, 
        });
      }
    }, 100); 

    return () => clearInterval(id);
  }, [isNavigationMode, followMe, camera, nativeFollowPref]);

  // Tapping one of our POIs opens the place sheet (same sheet as search).
  // Glide to a place so it sits in the middle of the map area left visible
  // above the place sheet (330 px peek). Bottom padding is screen-space, so
  // this holds when the map is rotated (a latitude shift would push the place
  // sideways); animateTo resets padding on every later move.
  /** Where the camera last glided to ("lat,lng"), so a selection isn't animated twice. */
  const lastGlideRef = useRef<string | null>(null);
  const glideToPlace = useCallback((lat: number, lng: number) => {
    lastGlideRef.current = `${lat.toFixed(5)},${lng.toFixed(5)}`;
    setFollowMe(false);
    camera.animateTo({
      center: { latitude: lat, longitude: lng },
      zoom: Math.max(viewZoom, 16),
      padding: { bottom: POI_SHEET_PEEK },
      duration: 650,
      mode: "easeTo",
    });
  }, [viewZoom, camera]);

  goInsideRef.current = (lat: number, lng: number) => {
    indoor.enterAt(lat, lng)
      .then((v) => { if (!v) glideToPlace(lat, lng); })
      .catch(() => glideToPlace(lat, lng));
  };

  const handlePoiPress = useCallback((poi: TappedPoi) => {
    glideToPlace(poi.lat, poi.lng);
    setSelected(null); // a place replaces a stop
    const store = useExploreSearchStore.getState();
    const id = `poi:${poi.id}`;
    // During a search, open the place over the results (closing it returns
    // to the list). Otherwise just show that place: no search header, no
    // results list, and closing it returns to the plain map.
    if (store.active) {
      store.selectPlace(
        store.places.find((p) => p.id === id) ?? {
          id,
          name: poi.name,
          address: "",
          category: poiCategoryMeta(poi.category).label,
          lat: poi.lat,
          lng: poi.lng,
        }
      );
      return;
    }
    store.selectPlace({
      id,
      name: poi.name,
      address: "",
      category: poiCategoryMeta(poi.category).label,
      lat: poi.lat,
      lng: poi.lng,
    });
  }, [glideToPlace]);

  // Category search (chips): results drawn as pins, the POI layer narrowed
  // to that category, and the camera fitted to the nearest results once.
  const searchActive   = useExploreSearchStore((s) => s.active);
  const poiCategory    = useExploreSearchStore((s) => s.poiCategory);
  const searchPlaces   = useExploreSearchStore((s) => s.places);
  const searchLoading  = useExploreSearchStore((s) => s.loading);
  const searchCenter   = useExploreSearchStore((s) => s.searchCenter);
  const selectedPlace  = useExploreSearchStore((s) => s.selectedPlace);
  const categoryActive = searchActive && !!poiCategory;
  // "Go inside" is offered for what's selected (a place or a stop), when it's the venue on screen.
  const selectedAt = selectedPlace ? { lat: selectedPlace.lat, lng: selectedPlace.lng } : selected ? { lat: selected.lat, lng: selected.lng } : null;
  const offerInside = useMemo(
    () => !!indoor.venue && !!selectedAt && venueHas(indoor.venue, selectedAt),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [indoor.venue, selectedAt?.lat, selectedAt?.lng]
  );
  const resultPlaces = useMemo(
    () => (categoryActive ? searchPlaces.filter((p) => p.id.startsWith("poi:")) : []),
    [categoryActive, searchPlaces]
  );
  const resultPoiIds = useMemo(() => resultPlaces.map((p) => p.id.slice(4)), [resultPlaces]);

  const handleResultPress = useCallback((place: ExplorePlaceItem) => {
    Haptics.selectionAsync();
    setSelected(null); // a place replaces a stop
    glideToPlace(place.lat, place.lng);
    useExploreSearchStore.getState().selectPlace(place);
  }, [glideToPlace]);

  // Every selected place gets the camera glide, whatever selected it: a pin,
  // a list row, a POI on the map, or the search screen (which switches to the
  // map with the place already selected). Waits for the map style to load.
  const glideRef = useRef(glideToPlace);
  glideRef.current = glideToPlace;
  useEffect(() => {
    if (!selectedPlace || !styleLoaded) return;
    const key = `${selectedPlace.lat.toFixed(5)},${selectedPlace.lng.toFixed(5)}`;
    if (lastGlideRef.current === key) return;
    const t = setTimeout(() => glideRef.current(selectedPlace.lat, selectedPlace.lng), 80);
    return () => clearTimeout(t);
  }, [selectedPlace, styleLoaded]);

  const topUiBottom = useTopUiBottom();
  const lastFitKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!categoryActive || searchLoading || selectedPlace || !resultPlaces.length || !searchCenter) return;
    const key = `${poiCategory}:${searchCenter.lat}:${searchCenter.lng}`;
    if (lastFitKeyRef.current === key) return;
    lastFitKeyRef.current = key;
    setFollowMe(false);
    const nearest = resultPlaces.slice(0, 12);
    if (nearest.length === 1) {
      glideToPlace(nearest[0].lat, nearest[0].lng);
      return;
    }
    // Keep the pins clear of the top bar and the results sheet (half screen).
    camera.fitCoordinates(
      nearest.map((p) => ({ latitude: p.lat, longitude: p.lng })),
      { top: topUiBottom + 24, right: 56, bottom: Math.round(SH * 0.5) + 28, left: 40 },
      700
    );
  }, [categoryActive, searchLoading, selectedPlace, resultPlaces, searchCenter, poiCategory, camera, glideToPlace, topUiBottom]);
  useEffect(() => {
    if (!categoryActive) lastFitKeyRef.current = null;
  }, [categoryActive]);

  const handleReportPress = useCallback((r: TransitReport, count: number) => {
    setReportSheetOpen(false);
    setSelectedReport({ report: r, count });
  }, []);

  // Keep the map's copy of a report in sync after a vote, so reopening its
  // card shows the new counts and vote; drop it once the community dismissed it.
  const handleReportVoted = useCallback((id: string, res: ReportVoteResult) => {
    setActiveReports((prev) =>
      res.status === "dismissed"
        ? prev.filter((r) => r.id !== id)
        : prev.map((r) =>
            r.id === id
              ? { ...r, upvotes: res.upvotes, downvotes: res.downvotes, my_vote: res.my_vote }
              : r
          )
    );
  }, []);

  const handleClearJourney = useCallback(() => {
    cancelFlyThrough();
    stopNavigation();
    clearJourney();
    setNavStarted(false);
    setSelectedIntermStop(null);
  }, [stopNavigation, clearJourney, cancelFlyThrough]);

  /**
   * The trip ends, arrived or ended by the rider: the snapshot for the
   * summary (utils/journeySummary), and the trip for "My trips", sent now or
   * kept until it can be (services/trips). Signed out, nothing is sent.
   */
  const finishTrip = useCallback((status: "arrived" | "ended"): FinishedJourney | null => {
    const { activeJourney: j, startedAt } = useJourneyStore.getState();
    const finished = summarizeJourney(j, startedAt, Date.now(), { status, path: TripPath.peek() });
    if (finished?.trip && useAuthStore.getState().isAuthenticated) TripsService.record(finished.trip).catch(() => {});
    return finished;
  }, []);

  /**
   * Navigation stopped by hand before arriving (End Navigation, or ✕): a trip
   * that went somewhere is kept and summed up, like an arrival. Starting again
   * afterwards is a new trip.
   */
  const endTripByHand = useCallback(() => {
    const { tripStatus: status, startedAt } = useJourneyStore.getState();
    if (status === "ARRIVED" || status === "IDLE" || startedAt === null) return;
    const finished = finishTrip("ended");
    useJourneyStore.setState({ startedAt: null });
    if (!finished?.trip) return; // too short to keep or show
    usePostJourneyStore.getState().setFinished(finished);
    setTimeout(() => {
      if (arrivalShownRef.current === finished.key) return;
      arrivalShownRef.current = finished.key;
      router.push("/journey-complete");
    }, 700);
  }, [finishTrip, router]);

  const handleCloseJourney = useCallback(() => {
    endTripByHand();
    handleClearJourney();
  }, [endTripByHand, handleClearJourney]);

  // ── ARRIVAL SEQUENCE ──
  // 1. Snapshot the journey (utils/journeySummary): the "You've arrived" screen
  //    must never read the live store, which is cleared underneath it.
  // 2. End the journey: close JourneyDetailsSheet, drop the nav camera.
  // 3. Then open the screen (app/journey-complete). It asks for a store review,
  //    now and then, once it closes.
  useEffect(() => {
    if (tripStatus !== "ARRIVED") return;

    const finished = finishTrip("arrived");
    if (finished) usePostJourneyStore.getState().setFinished(finished);

    const tEnd  = setTimeout(() => { handleClearJourney(); }, 600);
    const tPost = setTimeout(() => {
      if (!finished || arrivalShownRef.current === finished.key) return;
      arrivalShownRef.current = finished.key;
      router.push("/journey-complete");
    }, 1200);
    return () => { clearTimeout(tEnd); clearTimeout(tPost); };
  }, [tripStatus, handleClearJourney, finishTrip, router]);

  const handleSelectStop = useCallback((s: Stop) => {
    stopNavigation();
    setFollowMe(false);
    // One thing selected at a time: the stop replaces a place (its sheet steps aside, and
    // closing the stop brings a search's results back).
    useExploreSearchStore.getState().selectPlace(null);
    setSelected(s);
    setNearestOpen(false);
    camera.animateTo({ center: { latitude: s.lat, longitude: s.lng }, zoom: 17.2, duration: 500 });
  }, [stopNavigation, camera]);

  const handleGoToStop = useCallback(async () => {
    if (!me || !selected) return;

    const fromLoc: UnifiedLocation = {
      id: "current_location", name: "Current Location", _type: "location",
      lat: me.latitude, lng: me.longitude,
    };
    const toLoc: UnifiedLocation = {
      id: selected.id, name: selected.name, _type: "stop",
      lat: selected.lat, lng: selected.lng,
    };

    try {
      const routes = await RouteService.calculateJourney(fromLoc, toLoc, prefs.maxWalkMeters);
      if (routes.length > 0) {
        setJourney(fromLoc, toLoc, routes[0]);
      } else {
        Alert.alert("No route found", "We couldn't find a transit route to this stop right now. Try again later.");
      }
    } catch (e) {
      console.warn("Failed to calculate route to stop", e);
      Alert.alert("Error", "Failed to calculate route. Please check your connection.");
    }
  }, [me, selected, setJourney, prefs.maxWalkMeters]);
  
  const handleToggleNav = useCallback((nextState: boolean) => {
    cancelFlyThrough();
    if (nextState) {
      lockEngagedAtRef.current = Date.now();
      isFlatOverviewRef.current = false;
      startNavigation();
      setFollowMe(true);
      followMeRef.current = true;
      setNavStarted(true);
      setHeadingUp(true);
      headingUpRef.current = true;
      // Stamp immediately — Mapbox fires onRegionIsChanging before the next render,
      // and the guard in handleRegionChange reads this ref.
      nativeFollowActiveRef.current = nativeFollowPref;

      // Native follow engages via Camera props — no manual intro flight
      // (setCamera would fight followUserLocation).
      if (prefs.nativeFollow) return;

      if (meRef.current) {
        isProgrammaticFlightRef.current = true;
        isUserGesturingRef.current = false;

        const startZoom  = isVehicleModeRef.current ? followTargetRef.current.zoomUp : 19.2;
        const startPitch = isVehicleModeRef.current ? followTargetRef.current.pitch : 45;
        const startHdg = isVehicleModeRef.current ? followTargetRef.current.heading : (useHeadingStore.getState().heading || 0);
        lastSentHdgRef.current = startHdg;
        flightCamRef.current = { zoom: startZoom, pitch: startPitch, at: Date.now() };

        camera.animateTo({
          center: { latitude: meRef.current.latitude, longitude: meRef.current.longitude },
          zoom: startZoom,
          pitch: startPitch,
          heading: startHdg,
          duration: 1200,
        });

        setTimeout(() => {
          isProgrammaticFlightRef.current = false;
        }, 1250);
      }
    } else {
      isFlatOverviewRef.current = false;
      endTripByHand();
      stopNavigation();
      setFollowMe(false);
      followMeRef.current = false;
      nativeFollowActiveRef.current = false; // stamp immediately on nav stop
      setNavStarted(false);
      setHeadingUp(false);
      headingUpRef.current = false;

      isProgrammaticFlightRef.current = true;
      camera.animateTo({ pitch: 0, heading: 0, zoom: 15, duration: 600 });
      setTimeout(() => { isProgrammaticFlightRef.current = false; }, 650);
    }
  }, [startNavigation, stopNavigation, camera, prefs.nativeFollow, nativeFollowPref, cancelFlyThrough, endTripByHand]);

  const handleCompassPress = useCallback(() => {
    // 1. Native Follow Handling
    if (prefs.nativeFollow && isNavigationMode) {
      if (!followMe) {
        lockEngagedAtRef.current = Date.now(); // 🛠️ Stamp lock
        setFollowMe(true);
        followMeRef.current = true;
        nativeFollowActiveRef.current = true;
        return;
      }
      setHeadingUp((h) => {
        headingUpRef.current = !h;
        return !h;
      });
      return;
    }

    // 2. Free-roam Mode (Not Navigating)
    if (!isNavigationMode) {
      isProgrammaticFlightRef.current = true;
      isUserGesturingRef.current = false;
      camera.animateTo({ heading: 0, pitch: 0, duration: 800, mode: "easeTo" });
      setCameraHeading(0);
      setTimeout(() => { isProgrammaticFlightRef.current = false; }, 850);
      return;
    }

    // 3. JS Nav Loop: Recenter if currently unlocked
    if (!followMe) {
      lockEngagedAtRef.current = Date.now(); // 🛠️ Stamp lock
      setFollowMe(true);
      followMeRef.current = true;

      if (meRef.current) {
        isProgrammaticFlightRef.current = true;
        isUserGesturingRef.current = false;

        const targetPitch = !headingUpRef.current ? 0 : (isVehicleModeRef.current ? followTargetRef.current.pitch : 45);
        const targetZoom  = !headingUpRef.current ? 15.5 : (isVehicleModeRef.current ? followTargetRef.current.zoomUp : 19.2);
        const targetHdg   = !headingUpRef.current ? 0
          : isVehicleModeRef.current ? followTargetRef.current.heading : (useHeadingStore.getState().heading || 0);
        
        flightCamRef.current = { zoom: targetZoom, pitch: targetPitch, at: Date.now() };

        camera.animateTo({
          center: { latitude: meRef.current.latitude, longitude: meRef.current.longitude },
          zoom: targetZoom,
          pitch: targetPitch,
          heading: targetHdg,
          duration: 1200, 
          mode: "easeTo", // 🛠️ Forces a smooth glide
        } as any);

        setTimeout(() => { isProgrammaticFlightRef.current = false; }, 1250);
      }
      return;
    }

    // 4. JS Nav Loop: Toggle FPV / Flat Overview
    setHeadingUp((h) => {
      const next = !h;
      headingUpRef.current = next;

      isProgrammaticFlightRef.current = true;
      isUserGesturingRef.current = false;

      const vehicle     = isVehicleModeRef.current;
      const targetPitch = next ? (vehicle ? followTargetRef.current.pitch : 45) : 0;
      const targetZoom  = next ? (vehicle ? followTargetRef.current.zoomUp : 19.2) : 15.5;
      const targetHdg   = next ? (vehicle ? followTargetRef.current.heading : (useHeadingStore.getState().heading || 0)) : 0;

      flightCamRef.current = { zoom: targetZoom, pitch: targetPitch, at: Date.now() };

      camera.animateTo({
        pitch: targetPitch,
        heading: targetHdg,
        zoom: targetZoom,
        duration: 1200, // 🛠️ Lengthened for elegance
        mode: "easeTo", // 🛠️ Forces a smooth glide
      } as any);

      setTimeout(() => { isProgrammaticFlightRef.current = false; }, 1250);

      return next;
    });

    compassBusyRef.current = true;
    setTimeout(() => { compassBusyRef.current = false; }, 500);
  }, [isNavigationMode, followMe, camera, prefs.nativeFollow]);

  const handleLongPress = useCallback((feature: any) => {
    const [longitude, latitude] = (feature?.geometry?.coordinates as [number, number]) ?? [0, 0];
    setLongPressCoord({ latitude, longitude });
    setLongPressName("Dropped pin");
    MapService.reverseGeocode(latitude, longitude)
      .then((name: string | null) => { if (name) setLongPressName(name); })
      .catch(() => {});
  }, []);

  const fetchReportsForBounds = useCallback(
    (north: number, south: number, east: number, west: number) => {
      // One request serves both layers: reports + TomTom pins (Live reports)
      // and TomTom jam lines (Traffic).
      const { reports: showReports, traffic: showTraffic } = useMapLayersStore.getState().layers;
      if (!showReports && !showTraffic) return;
      if (![north, south, east, west].every(Number.isFinite)) return;
      const reqId = ++reportReqId.current;
      ReportService.getViewport(north, south, east, west)
        .then(({ reports, incidents }) => {
          if (reqId !== reportReqId.current) return;
          const { pins, jams } = splitIncidents(incidents);
          // Merged, not replaced: outside these bounds the pins we had stay
          // (until they expire), and an unchanged answer keeps the same list.
          setActiveReports((prev) =>
            mergeViewportReports(prev, [...reports, ...pins], { north, south, east, west })
          );
          setTrafficJams(jams);
          CacheService.set(CACHE_KEYS.REPORTS_VIEWPORT, reports);
        })
        .catch((err) => console.warn("Failed to fetch viewport reports", err));
    },
    []
  );

  /**
   * Reads what's on screen now and fetches its reports (after a short
   * pause, so a burst of camera moves makes one request).
   */
  const refreshReportsInView = useCallback((delayMs = 400) => {
    if (reportFetchTimer.current) clearTimeout(reportFetchTimer.current);
    reportFetchTimer.current = setTimeout(async () => {
      try {
        const bounds = await mapRef.current?.getVisibleBounds();
        if (bounds) {
          const [[maxLng, maxLat], [minLng, minLat]] = bounds;
          lastBoundsRef.current = { north: maxLat, south: minLat, east: maxLng, west: minLng };
        }
      } catch {}
      const b = lastBoundsRef.current;
      if (b) fetchReportsForBounds(b.north, b.south, b.east, b.west);
    }, delayMs);
  }, [fetchReportsForBounds]);

  const prevJourneyRouteRef = useRef<any>(null);
  useEffect(() => {
    if (!activeJourney) { prevJourneyRouteRef.current = null; return; }
    if (activeJourney.route === prevJourneyRouteRef.current) return;
    prevJourneyRouteRef.current = activeJourney.route;

    if (activeJourney.route.is_ai_derived) {
      setTimeout(() => { handleToggleNav(true); }, 350);
    }
  }, [activeJourney, handleToggleNav]);

  const handleRegionChange = useCallback((feature: any) => {
    if (isProgrammaticFlightRef.current) return;

    if (flyThroughActiveRef.current && feature?.properties?.isUserInteraction) {
      cancelFlyThrough();
    }

    const isGesture = feature?.properties?.isUserInteraction;
    const timeSinceLock = Date.now() - lockEngagedAtRef.current;

    if (isGesture) {
      isUserGesturingRef.current = true;
      
      // INSTANT RECENTER DETECTION
      // Shield the lock for 500ms from Mapbox's fake native snap gesture.
      // After 500ms, ANY swipe instantly drops the camera lock and shows the recenter button.
      if (followMeRef.current && timeSinceLock > 500) {
        followMeRef.current = false;
        setFollowMe(false);
        nativeFollowActiveRef.current = false; // Stamp immediately
      }
      setFollowingBus(false);
    }

    const newZoom = feature?.properties?.zoomLevel;
    if (newZoom != null) {
      setViewZoom((prev) => {
        const crossedReports = (prev >= 11.5) !== (newZoom >= 11.5);
        const crossedStops   = (prev >= 13.0) !== (newZoom >= 13.0);
        if (crossedReports || crossedStops || Math.abs(prev - newZoom) > 0.5) {
          return newZoom;
        }
        return prev;
      });
    }
  }, [cancelFlyThrough]);

  const onRegionChangeComplete = useCallback(async (feature: any) => {
    // The camera's own moves skip the follow bookkeeping below, but the
    // reports where it landed still load.
    if (isProgrammaticFlightRef.current) { refreshReportsInView(1200); return; }

    const [lng, lat] = (feature?.geometry?.coordinates as [number, number]) ?? [DEFAULT_REGION.longitude, DEFAULT_REGION.latitude];
    const newZoom   = feature?.properties?.zoomLevel    ?? 13;
    const isGesture = feature?.properties?.isUserInteraction ?? false;

    if (isGesture) {
      isUserGesturingRef.current = false;
      // The buggy 'isPinch' logic has been completely removed. 
      // Once unlocked, it stays unlocked until the user taps Recenter.
    }

    prevRegionRef.current = { lat, lng, zoom: newZoom };
    if (feature?.properties?.heading != null) setCameraHeading(feature.properties.heading);
    setViewZoom(newZoom);
    setViewCenter({ lat, lng });
    reportLayerRef.current?.project();

    refreshReportsInView();
  }, [navigating, refreshReportsInView]);

  const handleSelectCorridorRoute = useCallback(
    async (routeId: string) => {
      setCorridorLoading(true);
      setCorridorDir("0");
      setSelected(null);
      try {
        const data = await StopService.getRouteCorridor(routeId);
        setCorridorData(data);
        const pts = data.directions["0"]?.points ?? [];
        if (pts.length >= 2) {
          camera.fitCoordinates(
            pts.map(([lng, lat]) => ({ latitude: lat, longitude: lng })),
            { top: 120, right: 40, bottom: 320, left: 40 }
          );
        }
      } catch {
        Alert.alert("Error", "Could not load route corridor.");
      } finally {
        setCorridorLoading(false);
      }
    },
    [camera]
  );

  // A stop, a line or the report sheet asked for from outside the map (the
  // Transit, Saved and Contribute tabs): shown as if tapped here.
  const mapIntent = useMapIntentStore((s) => s.intent);
  useEffect(() => {
    if (!mapIntent) return;
    const i = useMapIntentStore.getState().consume();
    if (!i) return;
    if (i.kind === "stop") handleSelectStop(i.stop);
    else if (i.kind === "line") handleSelectCorridorRoute(i.routeId);
    else {
      setReportInitialType(i.type ?? null);
      setReportSheetOpen(true);
    }
  }, [mapIntent, handleSelectStop, handleSelectCorridorRoute]);

  // Live while the layer is on: right away (and once the map has loaded,
  // before anyone touches it), every 45 s while the map sits still (new
  // reports come, expired ones go), and on coming back to the app.
  useEffect(() => {
    if (!layers.reports && !layers.traffic) return;
    if (!styleLoaded) return;
    refreshReportsInView(0);
    const tick = setInterval(() => {
      if (AppState.currentState === "active") refreshReportsInView(0);
    }, REPORTS_REFRESH_MS);
    const sub = AppState.addEventListener("change", (st) => { if (st === "active") refreshReportsInView(0); });
    return () => { clearInterval(tick); sub.remove(); };
  }, [layers.reports, layers.traffic, styleLoaded, refreshReportsInView]);

  // Engine steps are one per leg; the overlay's steps are two per ride (board,
  // alight). Index them by leg, or after the first ride the banner ran a step
  // behind ("Board Line 45K" while on board, "Alight at…" on the last walk).
  const legIdx = navState?.stepIndex ?? 0;
  const nextStep = useMemo(() => {
    const ofLeg = steps.filter((s) => s.segIndex === legIdx);
    return ofLeg.length ? ofLeg[ofLeg.length - 1] : steps[legIdx];
  }, [steps, legIdx]);
  const nextPreview = prefs.navHints === "off" || !nextStep ? null : humanizeStep(nextStep);
  const nextNextStep = useMemo(
    () => steps.find((s) => (s.segIndex ?? -1) > legIdx) ?? null,
    [steps, legIdx]
  );

  const nextNextPreview = useMemo(() => {
    if (prefs.navHints === "off" || !nextNextStep) return null;
    if (nextNextStep.type === "depart") {
      const m = nextNextStep.instruction?.match(/^Board (Line \S+)/);
      return m ? `Board ${m[1]}` : humanizeStep(nextNextStep);
    }
    return humanizeStep(nextNextStep);
  }, [nextNextStep, prefs.navHints]);

  // Live ride feed from the current segment (engine steps are 1:1 with segments).
  const rideSeg: any = isNavigationMode
    ? (activeJourney?.route?.segments as any[] | undefined)?.[navState?.stepIndex ?? -1]
    : null;
  const rideCueNow = useMemo(() => {
    if (!rideSeg?.stops?.length || !navState || (rideSeg.coordinates?.length ?? 0) < 2) return null;
    return rideCue({
      along: rideSeg.landmarks_along,
      progressM: progressAlong(rideSeg.coordinates, navState.projectedPoint),
      stopsRemaining: navState.stopsRemaining,
      alightStopName: rideSeg.to.name,
      alightLandmark: asLandmark(rideSeg.to.landmark),
    });
  }, [rideSeg, navState]);
  const journeyPoiIds = useMemo(() => journeyLandmarkIds(activeJourney?.route), [activeJourney?.route]);

  const stepEta = (navState?.stepETAs?.[navState?.stepIndex ?? 0]) ?? null;

  // Street legs: the next turn, from the progress along the road (useNavigation).
  const navTurn = isNavigationMode && legProf?.turns ? turn : null;

  // Waiting at the stage: which line, where, and the next departure.
  const waitInfo = useMemo(() => {
    if (!isNavigationMode || phase !== "wait") return null;
    const segs = (activeJourney?.route?.segments as any[] | undefined) ?? [];
    const ride = segs[legIdx]?.mode !== "WALK" ? segs[legIdx] : segs[legIdx + 1];
    if (!ride) return null;
    return {
      line: ride.route_name ?? null,
      stop: ride.from?.name ?? null,
      next: ride.next_departures?.[0]?.eta_label ?? null,
      mode: String(ride.mode ?? "BUS"),
    };
  }, [isNavigationMode, phase, activeJourney?.route, legIdx]);

  // Waiting for a boda or a taxi: where to (to show the rider) and the usual fare.
  const pickupInfo = useMemo(() => {
    if (!isNavigationMode || phase !== "pickup") return null;
    const fare = (activeJourney?.route as any)?.fare;
    return {
      destination: activeJourney?.toLoc?.name ?? null,
      fare: fare?.min != null && fare?.max != null ? `About KES ${fare.min}–${fare.max}` : null,
    };
  }, [isNavigationMode, phase, activeJourney?.route, activeJourney?.toLoc?.name]);

  // Walking to a stage: where the walk ends ("· To Kencom").
  const walkDestination = useMemo(() => {
    if (!isNavigationMode || navState?.currentSegmentMode !== "WALK") return null;
    const segs = activeJourney?.route?.segments as any[] | undefined;
    const nextSeg = segs?.[legIdx + 1];
    return nextSeg && nextSeg.mode !== "WALK" ? (nextSeg.from?.name ?? null) : null;
  }, [isNavigationMode, navState?.currentSegmentMode, activeJourney?.route, legIdx]);

  // AR guidance is a walk-leg tool: auto-dismiss when boarding or ending.
  useEffect(() => {
    if (arOpen && (isVehicleMode || !isNavigationMode)) setArOpen(false);
  }, [arOpen, isVehicleMode, isNavigationMode]);

  // AR arrow target: the current step's endpoint (stage / boarding stop).
  const arTarget = nextStep?.location ?? null; // [lng, lat]

  const boardingNodeId = (tripStatus === "WAITING_FOR_BUS" && navStarted)
    ? (() => {
        const segs = activeJourney?.route?.segments as any[] | undefined;
        if (!segs) return null;
        const idx = segs.findIndex((seg) => seg.mode !== "WALK");
        return idx >= 0 ? `node-from-${idx}` : null;
      })()
    : null;

  // Active segment = engine step index (the engine builds exactly one step
  // per route segment), so leg dim/trim state comes straight from the engine
  // instead of a nearest-point scan that froze during transit legs.
  const activeSegIdx = isNavigationMode ? (navState?.stepIndex ?? -1) : -1;

  // Quantize the user position fed to the overlay (~1 m) so active-leg
  // trimming doesn't rebuild geometry at the 10 Hz glide rate.
  const overlayUserLat = isNavigationMode && meLat != null ? Math.round(meLat * 1e5) / 1e5 : undefined;
  const overlayUserLng = isNavigationMode && meLng != null ? Math.round(meLng * 1e5) / 1e5 : undefined;


  // ── 2D User Location (Beam + Pulse + Dot) ──
  // In navigation the 3D model (vehicle, or the walking marker) takes its place.
  const unifiedUserLocationGeoJson = useMemo(() => {
    if (meLat == null || meLng == null || isNavigationMode) return null;

    const showBeam = !isVehicleMode;
    // The beam visual must ALWAYS use the device compass (beamHeading),
    // even when the map camera tracking is snapped to the route.
    const effectiveHeading = beamHeading;
    const beamFeature = showBeam
      ? headingArcGeoJson(meLat, meLng, effectiveHeading, viewZoom, isNavigationMode)
      : null;

    const dotFeature: GeoJSON.Feature<GeoJSON.Point> = {
      type: "Feature",
      geometry: { type: "Point", coordinates: [meLng, meLat] },
      properties: { 
        layer: "dot" 
      },
    };

    return {
      type: "FeatureCollection",
      features: beamFeature ? [beamFeature, dotFeature] : [dotFeature],
    };
  }, [meLat, meLng, beamHeading, viewZoom, isVehicleMode, isNavigationMode]); // Ensure dependencies are accurate

  // ── Immersive navigation: the leg's vehicle, the models, the light ──
  const navLeg = useMemo(
    () => (activeSegIdx < 0 ? null : transitLegs.find((l) => Number(l.id.split("-")[1]) === activeSegIdx) ?? null),
    [transitLegs, activeSegIdx]
  );
  // The ride being taken: this leg, or, boarded at an earlier stage, the next
  // one, or still aboard past its end, the last one. Never none while riding:
  // a guessed vehicle might not be one the journey loaded, and then nothing
  // is drawn (TestFlight: the model disappearing).
  const rideLeg = useMemo(() => {
    if (navLeg) return navLeg;
    if (!isVehicleMode) return null;
    const idx = (l: { id: string }) => Number(l.id.split("-")[1]);
    return transitLegs.find((l) => idx(l) > activeSegIdx)
      ?? [...transitLegs].reverse().find((l) => idx(l) < activeSegIdx)
      ?? null;
  }, [navLeg, isVehicleMode, transitLegs, activeSegIdx]);
  const navMode = isNavigationMode
    ? (isVehicleMode ? (rideLeg?.mode ?? navState?.currentSegmentMode ?? "BUS") : "WALK")
    : null;
  const navModel = navMode ? vehicleFor(navMode, rideLeg?.routeId, rideLeg?.routeName) : null;

  // The zoom the models are sized for: the follow camera's while following,
  // else the map's (updated when a pinch ends). Rounded, so tiny camera
  // changes don't restyle the layers.
  const modelZoom = Math.round((isNavigationMode && followMe ? followZoom : viewZoom) * 4) / 4;

  // The models drawn now: the vehicle, or a whole train (locomotive + coaches).
  const liveModels = useMemo(
    () => new Set<string>(
      navModel && isRailMode(navMode) && rideLeg ? trainConsist(rideLeg.routeId) : navModel ? [navModel] : []
    ),
    [navModel, navMode, rideLeg]
  );

  // Boarding and getting off crossfade the walking marker and the vehicle
  // (600 ms) instead of swapping them in one frame.
  const [fadeFrom, setFadeFrom] = useState<string | null>(null);
  const shownModelRef = useRef<string | null>(null);
  useEffect(() => {
    const prev = shownModelRef.current;
    shownModelRef.current = navModel;
    if (!prev || !navModel || prev === navModel) return;
    setFadeFrom(prev);
    const id = setTimeout(() => setFadeFrom(null), 650);
    return () => clearTimeout(id);
  }, [navModel]);
  // Every model the journey can need, registered while navigating only.
  // (The model drawn now is always among them, whatever the legs say.)
  const journeyModels = useMemo(() => {
    if (!isNavigationMode) return [];
    const all = modelsFor(transitLegs);
    return navModel && !all.includes(navModel) ? [...all, navModel] : all;
  }, [isNavigationMode, transitLegs, navModel]);
  // Copied to local files first (see useModelUris): Mapbox gets file:// URLs.
  const journeyModelUris = useModelUris(journeyModels);

  // The light and the weather of the place the camera is looking at
  // (hooks/useMapAmbience), on the map and in navigation alike: dawn, day,
  // dusk or night from the sun there, and rain or snow when it falls there.
  // While following the user in navigation, that's where they are (the
  // camera's own moves don't update viewCenter).
  const mapLight   = usePrefsStore((s) => s.prefs.mapLight);
  const mapWeather = usePrefsStore((s) => s.prefs.mapWeather);
  const lookingAtUser = isNavigationMode && followMe;
  const { lightPreset, precip } = useMapAmbience({
    lat: lookingAtUser ? meLat : (viewCenter?.lat ?? meLat),
    lng: lookingAtUser ? meLng : (viewCenter?.lng ?? meLng),
    timeOfDay: mapLight !== "day",
    weather: mapWeather !== false,
  });
  // Standard's light applies to the Standard style only; the phone's dark
  // mode and satellite have styles of their own, dark already.
  const standardStyle = activeStyleURL === process.env.EXPO_PUBLIC_MAPBOX_STYLE_URL;
  const mapIsDark = !standardStyle || lightPreset === "night";
  const emissive = EMISSIVE[standardStyle ? lightPreset : "night"];

  // Where the vehicle was last drawn: a fix that drops out for a moment
  // (a tunnel, a GPS restart) keeps it there instead of removing it.
  const lastModelAtRef = useRef<{ lat: number; lng: number } | null>(null);
  if (!isNavigationMode) lastModelAtRef.current = null;
  else if (meLat != null && meLng != null) lastModelAtRef.current = { lat: meLat, lng: meLng };
  const modelLat = lastModelAtRef.current?.lat ?? null;
  const modelLng = lastModelAtRef.current?.lng ?? null;

  const navModelsGeoJson = useMemo(() => {
    if (!isNavigationMode || modelLat == null || modelLng == null || !navModel) return null;
    const meLat = modelLat, meLng = modelLng;

    // A train is drawn car by car along its line, so it bends through curves.
    if (isRailMode(navMode) && rideLeg) {
      const cars = trainCars(rideLeg.coords, { latitude: meLat, longitude: meLng }, trainConsist(rideLeg.routeId), followZoom);
      return {
        type: "FeatureCollection",
        features: cars.map((c) => ({
          type: "Feature",
          geometry: { type: "Point", coordinates: c.coord },
          properties: { model: c.model, modelRot: [0, 0, modelYaw(c.bearing + (c.flip ? 180 : 0))] },
        })),
      } as GeoJSON.FeatureCollection;
    }

    // Vehicles face their course over ground (the route bearing when snapped);
    // the walking marker points where the phone points (the compass).
    // (The vehicle faces the same way the camera follows, so it never looks
    // sideways or backwards on screen.)
    const at = (model: string) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [meLng, meLat] },
      properties: { model, modelRot: [MODEL_TILT_X, 0, modelYaw(model === "puck" ? beamHeading : puckHeading)] },
    });
    // While crossfading, the model going away stays drawn until it has faded.
    const features = fadeFrom && fadeFrom !== navModel ? [at(fadeFrom), at(navModel)] : [at(navModel)];
    return { type: "FeatureCollection", features } as GeoJSON.FeatureCollection;
  }, [modelLat, modelLng, puckHeading, beamHeading, isNavigationMode, navModel, navMode, rideLeg, followZoom, fadeFrom]);

  // Home, Work, your stage, your last places: one tap from the map.
  const shortcutChips = useMemo<MapShortcutChip[]>(() => {
    const home = savedPlaces.find((p) => p.pin === "home");
    const work = savedPlaces.find((p) => p.pin === "work");
    const goTo = (lat: number, lng: number, name: string) =>
      router.push({ pathname: "/route", params: { tLat: String(lat), tLng: String(lng), tName: name } } as any);
    return buildShortcuts({
      home: home ? { id: home.id, name: home.name, lat: Number(home.lat), lng: Number(home.lng) } : null,
      work: work ? { id: work.id, name: work.name, lat: Number(work.lat), lng: Number(work.lng) } : null,
      nearestStage,
      me: meLat != null && meLng != null ? { lat: meLat, lng: meLng } : null,
      recents: recentPlaces,
      hour: new Date().getHours(),
    }).map((sc) => ({
      key: sc.key,
      label: sc.label,
      sub: sc.sub,
      icon: sc.kind === "home" ? "home" : sc.kind === "work" ? "business" : sc.kind === "stage" ? "bus" : "time-outline",
      iconColor: sc.kind === "stage" ? "#2563EB" : sc.kind === "recent" ? "#6B7280" : "#FF6F00",
      onPress: () => {
        if (sc.kind === "stage" && nearestStage) handleSelectStop(nearestStage);
        else goTo(sc.point.lat, sc.point.lng, sc.kind === "home" ? "Home" : sc.kind === "work" ? "Work" : sc.label);
      },
    }));
  }, [savedPlaces, nearestStage, meLat, meLng, recentPlaces, router, handleSelectStop]);

  return (
    <View style={{ flex: 1, backgroundColor: BG }}>
      <MapboxMapView
        ref={mapRef}
        style={{ flex: 1 }}
        styleURL={activeStyleURL}
        logoEnabled={false}
        compassEnabled={false}
        attributionEnabled={false}
        scaleBarEnabled={false}
        pitchEnabled={false}
        onRegionIsChanging={handleRegionChange}         
        onRegionDidChange={onRegionChangeComplete}      
        onLongPress={handleLongPress}
        onDidFinishLoadingStyle={() => setLoadedStyleURL(activeStyleRef.current)}
      >
        <MapboxCamera
          ref={cameraRef}
          {...KENYA_MAP_LIMITS}
          maxZoomLevel={19.5}
          defaultSettings={{
            centerCoordinate: [startAt.lng, startAt.lat],
            zoomLevel: 13,
          }}
          followUserLocation={nativeFollowActive}
          {...(nativeFollowActive
            ? {
                // 'course' freezes at 0 speed. 'compass' perfectly tracks device hardware rotation when walking.
                followUserMode: (headingUp ? (isVehicleMode ? "course" : "compass") : "normal") as any,
                followZoomLevel: followZoom,
                followPitch,
                followPadding: { paddingBottom: navCamera?.paddingBottom ?? 200 },
              }
            : {})}
          onUserTrackingModeChange={(e: any) => {
            if (nativeFollowActiveRef.current && e?.nativeEvent?.payload?.followUserMode == null) {
              followMeRef.current = false;
              setFollowMe(false);
              nativeFollowActiveRef.current = false;
            }
          }}
        />

        {/* CustomLocationProvider tells the Camera where to follow — no visual. */}
        {/* Decoupled from `nativeFollowActive`. It must stay mounted during the whole nav session so Mapbox always has coordinates ready the instant you hit Recenter. */}
        {prefs.nativeFollow && isNavigationMode && meLat != null && meLng != null && (
          <CustomLocationProvider coordinate={[meLng, meLat]} heading={puckHeading} />
        )}

        {/* Navigo's own models (tools: navigo-models), bundled; only the
            journey's are registered, and only while navigating. */}
        {styleLoaded && Object.keys(journeyModelUris).length > 0 && <NativeModels models={journeyModelUris} />}

        {/* Terrain while navigating: hills, the Rift Valley, the SGR line in relief. */}
        {styleLoaded && isNavigationMode && (
          <NativeRasterDemSource id="navigo-dem" url="mapbox://mapbox.mapbox-terrain-dem-v1" tileSize={514} maxZoomLevel={14}>
            <NativeTerrain style={{ exaggeration: 1.2 }} />
          </NativeRasterDemSource>
        )}

        {/* Offline tiles: native vector packs + ambient cache are served by
            Mapbox automatically when the device is offline — no source swap. */}

        {styleLoaded && (
          <>

            {unifiedUserLocationGeoJson && (
              <NativeShapeSource id="user-bundle-src" shape={unifiedUserLocationGeoJson}>
                
                <NativeFillLayer id="user-beam-fill" filter={["==", ["get", "layer"], "beam"]} style={{ fillColor: "#FF6F00", fillOpacity: 0.18 }} />

                <NativeCircleLayer id="user-dot-pulse" filter={["==", ["get", "layer"], "dot"]} style={{ circleRadius: 18, circleColor: "#FF6F00", circleOpacity: 0.15, circlePitchAlignment: "viewport" }} />

                {!isVehicleMode && (
                  <NativeCircleLayer
                    id="user-dot-core"
                    filter={["==", ["get", "layer"], "dot"]}
                    style={{
                      circleRadius: 9,
                      circleColor: "#FF6F00",
                      circleStrokeColor: "#FFFFFF",
                      circleStrokeWidth: 3,
                      circlePitchAlignment: "viewport",
                    }}
                  />
                )}

              </NativeShapeSource>
            )}

            {navModelsGeoJson && (
               <NativeShapeSource id="nav-models-src" shape={navModelsGeoJson}>
                  {/* One layer per model: each keeps its own on-screen size at every zoom. */}
                  {journeyModels.map((m) => (
                    <NativeModelLayer
                      key={m}
                      id={`nav-model-${m}`}
                      filter={["==", ["get", "model"], m]}
                      style={{
                        modelId: m,
                        // The same size on screen at every zoom (a plain value: see modelScaleArr).
                        modelScale: modelScaleArr(m, modelZoom),
                        modelRotation: ["get", "modelRot"],
                        // The current model shows; the others fade out (boarding, getting off).
                        modelOpacity: liveModels.has(m) && journeyModelUris[m] ? 1 : 0,
                        modelOpacityTransition: { duration: 600, delay: 0 },
                        modelCastShadows: true,
                        modelReceiveShadows: true,
                        // Head and tail lights, neon and lit signs glow after dark.
                        modelEmissiveStrength: emissive,
                      }}
                    />
                  ))}
               </NativeShapeSource>
            )}

            {/* The inside of the venue on screen, under everything else we draw. */}
            <NavigoIndoorMap
              venue={indoor.venue}
              levelId={indoor.levelId}
              inside={indoor.inside}
              selectedId={indoorFeatureId}
              route={indoor.route}
              dark={mapIsDark}
              onPressFeature={setIndoorFeatureId}
              onPressLevel={pickIndoorLevel}
            />

            {/* Our POIs (Overture + console), below routes, stops and reports. */}
            <PoiLayer
              visible
              navigating={isNavigationMode}
              focusCategory={categoryActive && !activeJourney ? poiCategory : null}
              excludeIds={isNavigationMode || activeJourney ? journeyPoiIds : resultPoiIds}
              standardStyle={standardStyle}
              lightPreset={lightPreset}
              hide3d={indoor.inside}
              dark={dark}
              onPress={handlePoiPress}
            />

            {/* Category-search results as pins (always mounted: no source churn). */}
            <PoiResultsLayer
              places={categoryActive && !activeJourney ? resultPlaces : []}
              category={(poiCategory ?? "services") as PoiCategory}
              selectedId={selectedPlace?.id ?? null}
              dark={dark}
              onPress={handleResultPress}
            />

            {/* The place open in the place sheet: enlarged, ringed and named. */}
            <SelectedPlaceLayer place={activeJourney ? null : selectedPlace} dark={dark} />

            {/* The journey's landmarks, named: board, get off after, pass, turn. */}
            {activeJourney?.route && (
              <JourneyLandmarksLayer route={activeJourney.route} dark={dark} />
            )}

            <RouteOverlay
              walkLegs={walkLegs}
              transitLegs={transitLegs}
              nodeMarkers={nodeMarkers}
              locMarkers={locMarkers}
              intermediateStops={intermediateStops}
              onIntermStopPress={setSelectedIntermStop}
              boardingNodeId={boardingNodeId}
              activeSegIdx={activeSegIdx}
              userLat={overlayUserLat}
              userLng={overlayUserLng}
              immersive={isNavigationMode}
            />

            {corridorData && !activeJourney && (
              <RouteCorridorMapLayers
                corridor={corridorData}
                direction={corridorDir}
                onSelectStop={handleSelectStop}
              />
            )}

            {longPressCoord && !activeJourney && (
              <DroppedPin
                key={`pin-${Math.round(longPressCoord.latitude * 1e5)},${Math.round(longPressCoord.longitude * 1e5)}`}
                coord={longPressCoord}
                name={longPressName}
              />
            )}

            {!activeJourney && (
              <StopsLayer
                allStops={allStops}
                viewCenter={viewCenter}
                viewZoom={viewZoom}
                selected={selected}
                onPress={handleSelectStop}
              />
            )}

            {!activeJourney && layers.bus && (
              <BusLayer
                zoom={viewZoom}
                selectedBusId={selectedBus?.id}
                onBusPress={(info) => { 
                  setSelectedBus(info); 
                  setFollowingBus(true); 
                  lastFollowCoordRef.current = null; 
                  camera.animateTo({ zoom: 16.5, duration: 600 });
                }}
                followBusId={followingBus ? selectedBus?.id : null}
                onFollowPosition={(coords) => {
                  if (isUserGesturingRef.current) {
                    setFollowingBus(false);
                    return;
                  }
                  const last = lastFollowCoordRef.current;
                  if (last && Math.abs(coords[0] - last[0]) < 0.000001 && Math.abs(coords[1] - last[1]) < 0.000001) return;
                  lastFollowCoordRef.current = coords;
                  camera.animateTo({ center: { longitude: coords[0], latitude: coords[1] }, duration: 100 });
                }}
              />
            )}
            
          {/* Traffic layer: live TomTom jams, under the report pins; hidden
              while a journey is on screen (its route has its own colours). */}
          <TrafficIncidentLayer jams={trafficJams} visible={layers.traffic && !activeJourney} />

          {/* Always mounted: switching the layer off hides it (no source churn). */}
          <ReportLayer
            ref={reportLayerRef}
            reports={activeReports}
            mapRef={mapRef}
            visible={layers.reports}
            onPress={handleReportPress}
          />
          </>
        )}

        {/* Rain or snow where the camera is looking, from street zoom (and
            all through navigation, whose camera zoom viewZoom doesn't track). */}
        {styleLoaded && precip && (isNavigationMode || viewZoom >= PRECIP_MIN_ZOOM) && (
          <WeatherEffect
            kind={precip.kind}
            level={precip.level}
            dark={mapIsDark}
            navigating={isNavigationMode}
          />
        )}
      </MapboxMapView>

      {!me && (
        <View style={s.locatingOverlay}>
          <ActivityIndicator size="large" color="#FF6F00" />
        </View>
      )}

      {locationPermissionDenied && (
        <Pressable onPress={openLocationSettings} style={s.permissionBanner}>
          <Text style={s.permissionText}>
            Location needed for navigation, tap to enable in Settings
          </Text>
        </Pressable>
      )}

      {!isOnline && (
        offlinePack ? (
          <OfflineNotice variant="active" dark={dark} />
        ) : (
          <OfflineNotice
            variant={isAuthenticated ? "download" : "login"}
            dark={dark}
            onPress={() =>
              router.push((isAuthenticated ? "/(account)/offline-maps" : "/(auth)/login") as any)
            }
          />
        )
      )}

      {indoor.venue && !isNavigationMode && indoor.inside && (
        <IndoorHeader
          venue={indoor.venue}
          levelId={indoor.levelId}
          dark={dark}
          top={topUiBottom + 10}
          onSearch={openIndoorSearch}
          onExit={indoor.exit}
        />
      )}
      {/* Outside: "Go inside" only for the selected place, when it's this venue. Inside: the floors. */}
      {indoor.venue && !indoor.inside && !isNavigationMode && offerInside && (
        <IndoorGoInside
          key={`in-${indoor.venue.venue.uuid}`}
          venue={indoor.venue}
          dark={dark}
          top={topUiBottom + 12}
          onEnter={indoor.enter}
        />
      )}
      {indoor.venue && indoor.inside && !isNavigationMode && (
        <IndoorFloorSelector
          key={indoor.venue.venue.uuid}
          venue={indoor.venue}
          levelId={indoor.levelId}
          inside={indoor.inside}
          routeLevels={indoor.route?.levels ?? []}
          dark={dark}
          top={topUiBottom + 12 + (indoor.inside ? INDOOR_HEADER_H + 10 : 0)}
          onPick={pickIndoorLevel}
          onEnter={indoor.enter}
          onSearch={openIndoorSearch}
        />
      )}

      <MapFloatingUI
        shortcuts={shortcutChips}
        onRecenter={handleRecenter}
        onOpenSearch={() => {
          if (chipJustPressedRef.current) { chipJustPressedRef.current = false; return; }
          router.push("/search");
        }}
        onOpenReport={() => setReportSheetOpen(true)}
        onOpenLayers={() => setLayersOpen(true)}
        onOpenKwame={() => { chipJustPressedRef.current = true; setNearestOpen(false); router.push("/kwame"); }}
        navigating={isNavigationMode}
        followMe={followMe}
        waitingForBus={tripStatus === "WAITING_FOR_BUS" && navStarted}
        onToggleNav={() => handleToggleNav(!isNavigationMode)}
        nextPreview={nextPreview}
        nextStep={nextStep}
        showNavSub={prefs.navHints === "detailed"}
        eta={navState?.eta ?? null}
        remainingDistanceM={navState?.remainingDistanceM ?? null}
        distanceToNextStepM={navState?.distanceToNextStepM ?? null}
        navStatus={navState?.status ?? null}
        stopsRemaining={navState?.stopsRemaining ?? null}
        arrivalSoonShown={navState?.status === "arrived"}
        gpsLost={gpsLost}
        wrongDirection={wrongDirection && isNavigationMode}
        currentSpeedKph={isNavigationMode ? speedKph : undefined}
        activeJourney={activeJourney}
        onClearJourney={handleCloseJourney}
        nextNextPreview={nextNextPreview}
        rideCue={rideCueNow}
        approachPhase={navState?.approachPhase ?? null}
        cameraHeading={cameraHeading}
        onResetNorth={handleCompassPress}
        headingUp={headingUp}
        stepEta={stepEta}
        turn={navTurn}
        legKind={legProf?.kind ?? null}
        legRole={legProf?.role ?? null}
        onSwitchRole={legProf && roleSwitchable(legProf.kind) ? switchRole : undefined}
        headingAway={headingAway && isNavigationMode}
        phase={isNavigationMode ? phase : null}
        phaseNotice={isNavigationMode ? phaseNotice : null}
        onUndoPhase={undoPhase}
        hazard={isNavigationMode ? hazard : null}
        onHazardVote={voteHazard}
        toast={isNavigationMode ? toast : null}
        waitInfo={waitInfo}
        pickupInfo={pickupInfo}
        canAlight={isNavigationMode ? canAlight : false}
        onAlight={alightTransit}
        onStartRide={startRide}
        destinationName={activeJourney?.toLoc?.name ?? null}
        walkDestination={walkDestination}
        canBoardTransit={canBoardTransit && (isNavigationMode || tripStatus === "WAITING_FOR_BUS")}
        onBoardTransit={boardTransit}
        isIndoor={isIndoor && isNavigationMode}
        paused={tripPaused}
        onResume={resumeNavigation}
        showAR={isNavigationMode && !isVehicleMode && navState?.currentSegmentMode === "WALK"}
        areaLat={viewCenter?.lat ?? meLat}
        areaLng={viewCenter?.lng ?? meLng}
        onOpenAR={() => setArOpen(true)}
      />

      {selectedReport && (
        <ReportDetailCard
          key={selectedReport.report.id}
          report={selectedReport.report}
          clusterCount={selectedReport.count}
          onClose={() => setSelectedReport(null)}
          onVoted={handleReportVoted}
        />
      )}

      {indoor.venue && indoor.inside && indoorSearchOpen && (
        <IndoorSearchSheet
          venue={indoor.venue}
          onClose={() => setIndoorSearchOpen(false)}
          onPick={(hit: IndoorHit) => {
            // Directions open: the way there instead.
            if (indoor.to) { indoor.directionsTo(hit.featureId); return; }
            // Its floor, selected, in view.
            setIndoorLevel(hit.levelId);
            setIndoorFeatureId(hit.featureId);
            const f = indoor.venue?.features.features.find((x) => x.properties.id === hit.featureId);
            const at = f ? middleOf(f.geometry) : null;
            if (at) camera.animateTo({ center: { longitude: at[0], latitude: at[1] }, zoom: Math.max(viewZoom, 19.2), duration: 700 });
          }}
        />
      )}

      {indoor.venue && indoor.inside && indoorFeatureId && !indoorSearchOpen && !indoor.to && (
        <IndoorFeatureSheet
          key={indoorFeatureId}
          venue={indoor.venue}
          featureId={indoorFeatureId}
          onClose={() => setIndoorFeatureId(null)}
          onDirections={() => { indoor.directionsTo(indoorFeatureId); setIndoorFeatureId(null); }}
        />
      )}

      {indoor.venue && indoor.to && !indoorSearchOpen && !isNavigationMode && (
        <IndoorDirectionsSheet
          venue={indoor.venue}
          to={indoor.to}
          from={indoor.from}
          entrances={indoor.entrances}
          profile={indoor.profile}
          route={indoor.route}
          failure={indoor.failure}
          computing={indoor.computing}
          steps={indoor.steps}
          levelId={indoor.levelId}
          onFrom={indoor.setFrom}
          onProfile={indoor.setProfile}
          onStep={focusIndoorStep}
          onClose={indoor.clearDirections}
        />
      )}

      {reportSheetOpen && (
        <ReportSheet
          onClose={() => { setReportSheetOpen(false); setReportInitialType(null); }}
          userLat={meLat}
          userLng={meLng}
          initialType={reportInitialType}
        />
      )}


      <ARWalkView
        visible={arOpen}
        onClose={() => setArOpen(false)}
        userLat={meLat}
        userLng={meLng}
        targetLat={arTarget ? arTarget[1] : null}
        targetLng={arTarget ? arTarget[0] : null}
        targetName={walkDestination ?? activeJourney?.toLoc?.name ?? null}
        instruction={navTurn?.instruction ?? nextPreview}
        distanceM={navTurn?.distanceM ?? navState?.distanceToNextStepM ?? null}
      />

      <BusDetailsSheet
        bus={selectedBus}
        following={followingBus}
        onFollow={() => setFollowingBus((f) => !f)}
        onDismiss={() => { setSelectedBus(null); setFollowingBus(false); }}
      />

      {!selected && !activeJourney && !indoor.inside && (
        <NearestStopsSheet nearestOpen={nearestOpen} setNearestOpen={setNearestOpen} nearest={nearestStops} me={me} onSelect={handleSelectStop} />
      )}

      {/* Places and search results: not under a stop's sheet, nor inside a building (both come back). */}
      {!activeJourney && !corridorData && !selected && !indoor.inside && (
        <MapSearchContextSheet
          userLat={meLat}
          userLng={meLng}
          onSelectStopOnMap={handleSelectStop}
          onFocusCoords={glideToPlace}
          onGoInside={(lat, lng) => goInsideRef.current(lat, lng)}
          onSelectCorridorRoute={handleSelectCorridorRoute}
        />
      )}

      {/* Tapping any stop on the map opens the unified KakaoMap StopDetailsSheet directly */}
      {selected && !activeJourney && !indoor.inside && (
        <StopDetailsSheet
          stop={selected}
          allStops={allStops}
          onSelectStop={handleSelectStop}
          onSelectRouteCorridor={(routeId) => {
            setSelected(null);
            handleSelectCorridorRoute(routeId);
          }}
          onClose={() => {
            setSelected(null);
          }}
          onGoToStop={handleGoToStop}
          onGoInside={(lat, lng) => {
            setSelected(null);
            goInsideRef.current(lat, lng);
          }}
        />
      )}

      {!activeJourney && (corridorData || corridorLoading) && (
        <RouteCorridorSheet
          corridor={corridorData}
          loading={corridorLoading}
          direction={corridorDir}
          onChangeDirection={(d) => {
            setCorridorDir(d);
            const pts = corridorData?.directions[d]?.points ?? [];
            if (pts.length >= 2) {
              camera.fitCoordinates(
                pts.map(([lng, lat]) => ({ latitude: lat, longitude: lng })),
                { top: 120, right: 40, bottom: 320, left: 40 }
              );
            }
          }}
          onFocusStop={(lat, lng) =>
            camera.animateTo({
              center: { latitude: lat, longitude: lng },
              zoom: 16.5,
              duration: 450,
            })
          }
          onOpenStopDetails={(st) => {
            setCorridorData(null);
            handleSelectStop(st);
          }}
          onClose={() => setCorridorData(null)}
        />
      )}

      {selectedIntermStop && (
        <IntermStopInfoCard
          stop={selectedIntermStop}
          onClose={() => setSelectedIntermStop(null)}
          onInspectStop={(st) => {
            setSelectedIntermStop(null);
            handleSelectStop(st);
          }}
          dark={dark}
        />
      )}

      {activeJourney && (
        <JourneyDetailsSheet
          activeJourney={activeJourney}
          routeLoading={routeLoading}
          routeInfo={routeInfo}
          navigating={isNavigationMode}
          paused={tripPaused}
          onPauseToggle={tripPaused ? resumeNavigation : pauseNavigation}
          onPreview={!isNavigationMode ? runFlyThrough : undefined}
          onToggleNav={handleToggleNav}
          onClose={handleCloseJourney}
          mToNice={mToNice}
          sToMin={sToMin}
          isSaved={isSaved}
          onSave={handleSaveJourney}
          onUnsave={handleUnsaveJourney}
          scrollRef={stepsScrollRef}
          eta={navState?.eta ?? null}
          remainingDistanceM={navState?.remainingDistanceM ?? null}
        >
          <RouteStepsList
            steps={steps}
            nextStepIdx={navState?.stepIndex ?? 0}
            navigating={isNavigationMode}
            selectedName={activeJourney.toLoc.name}
            stopsRemaining={navState?.stopsRemaining ?? null}
            stepETAs={navState?.stepETAs}
            scrollRef={stepsScrollRef}
            onSelectIntermStop={(stop, routeName, routeColor) => {
              camera.animateTo({
                center: { latitude: stop.lat, longitude: stop.lng },
                zoom: 16.5,
                duration: 450,
              });
              setSelectedIntermStop({
                id: stop.stop_id || stop.name,
                stop_id: stop.stop_id,
                coord: { latitude: stop.lat, longitude: stop.lng },
                color: routeColor,
                name: stop.name,
                routeName,
              } as any);
            }}
          />
        </JourneyDetailsSheet>
      )}

      <SaveWall
        visible={showSaveWall}
        onDismiss={() => setShowSaveWall(false)}
        dark={dark}
      />

      <MapLayersSheet
        visible={layersOpen}
        onDismiss={() => setLayersOpen(false)}
        dark={dark}
      />
    </View>
  );
}

const s = StyleSheet.create({
  locatingOverlay: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  permissionBanner: {
    position: "absolute", bottom: 100, left: 16, right: 16,
    backgroundColor: "#FF3B30", borderRadius: 12,
    paddingVertical: 12, paddingHorizontal: 16,
    zIndex: 20,
    shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 }, elevation: 10,
  },
  permissionText: { color: "#FFFFFF", fontSize: 14, fontWeight: "600", textAlign: "center" },
});
