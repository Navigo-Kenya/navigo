// app.config.js
require("dotenv").config();

const IS_DEV = process.env.APP_ENV === "development";
const IS_PREVIEW = process.env.APP_ENV === "preview";

const getBundleId = () => {
  // if (IS_DEV) return "com.navigo.ke.dev";
  // if (IS_PREVIEW) return "com.navigo.ke.preview";
  return "com.navigo.ke";
};

module.exports = {
  expo: {
    name: "Navigo",
    slug: "navigo",
    version: "1.0.0",
    orientation: "portrait",
    icon: "./assets/images/app-icon.png",
    scheme: "navigo",
    userInterfaceStyle: "automatic",
    newArchEnabled: true,

    ios: {
      usesAppleSignIn: true,
      bundleIdentifier: "com.navigo.ke",
      // expo-store-review falls back to these when the native dialog isn't available.
      appStoreUrl: "https://apps.apple.com/app/id6778482373",
      appleTeamId: "R7YXJ7XRCN",
      associatedDomains: [
        "applinks:navigo.co.ke"
      ],
      buildNumber: "1",
      supportsTablet: false,
      // iOS Maps Config
      config: {
        googleMapsApiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || "",
      },
      infoPlist: {
        NSLocationWhenInUseUsageDescription: "Navigo uses your location to show nearby transit stops, plan routes, and display your position on the map.",
        NSLocationAlwaysAndWhenInUseUsageDescription: "Navigo uses your location in the background to track your journey, announce upcoming stops, and alert you when to board or alight, even when the app is not on screen.",
        NSLocationAlwaysUsageDescription: "Navigo uses your location in the background to track your journey, announce upcoming stops, and alert you when to board or alight, even when the app is not on screen.",
        NSCameraUsageDescription: "Allow $(PRODUCT_NAME) to use your camera to take photos and short videos of stops and places for your reviews, to show Kwame a stage or a sign, and to update your profile picture.",
        NSPhotoLibraryUsageDescription: "Allow $(PRODUCT_NAME) to access your photo library to add photos and short videos of stops and places to your reviews, to show Kwame a photo, and to choose a profile picture.",
        // Apple Maps "Routing Apps": Navigo is offered for transit directions
        // in the areas of assets/routing/coverage.geojson (uploaded in App Store
        // Connect); modules/navigo-directions reads the hand-off.
        MKDirectionsApplicationSupportedModes: ["MKDirectionsModeBus", "MKDirectionsModeTrain", "MKDirectionsModePedestrian", "MKDirectionsModeOther"],
        CFBundleDocumentTypes: [
          { CFBundleTypeName: "MKDirectionsRequest", LSItemContentTypes: ["com.apple.maps.directionsrequest"] },
        ],
        NSPhotoLibraryAddUsageDescription: "Allow $(PRODUCT_NAME) to save photos to your library.",
        ITSAppUsesNonExemptEncryption: false,
        UIBackgroundModes: ["location", "remote-notification", "audio"],
        NSMicrophoneUsageDescription: "Navigo uses your microphone so you can speak your destination to the built-in AI trip-planning assistant, and to record sound in the short videos you add to a review.",
        NSSpeechRecognitionUsageDescription: "Navigo transcribes your voice so the AI assistant can understand your destination and plan your matatu journey.",
      },
    },

    android: {
      package: "com.navigo.ke",
      playStoreUrl: "https://play.google.com/store/apps/details?id=com.navigo.ke",
      googleServicesFile: process.env.GOOGLE_SERVICES_JSON || "./google-services.json",
      intentFilters: [
        {
          "action": "VIEW",
          "autoVerify": true,
          "data": [
            // Shared links (utils/shareLinks.ts): journeys, stops, places, short links.
            { "scheme": "https", "host": "navigo.co.ke", "pathPrefix": "/route" },
            { "scheme": "https", "host": "navigo.co.ke", "pathPrefix": "/s/" },
            { "scheme": "https", "host": "navigo.co.ke", "pathPrefix": "/p/" },
            { "scheme": "https", "host": "navigo.co.ke", "pathPrefix": "/l/" }
          ],
          "category": [
            "BROWSABLE",
            "DEFAULT"
          ]
        },
        // "Open with Navigo" for location and directions links from other apps
        // (a shared location, an address in a message, "Navigate" buttons):
        // app/+native-intent.tsx reads them (utils/mapIntents).
        {
          "action": "VIEW",
          "data": [{ "scheme": "geo" }],
          "category": ["BROWSABLE", "DEFAULT"]
        },
        {
          "action": "VIEW",
          "data": [{ "scheme": "google.navigation" }],
          "category": ["BROWSABLE", "DEFAULT"]
        }
      ],
      versionCode: 1,
      // Android Maps Config (Added to fix potential blank map issues)
      config: {
        googleMaps: {
          apiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || "",
        },
      },
      // A dark ground behind the logo, never transparent (scripts/make-icons.py).
      adaptiveIcon: {
        backgroundColor: "#0F0F10",
        foregroundImage: "./assets/images/android-icon-foreground.png",
        monochromeImage: "./assets/images/android-icon-monochrome.png",
      },
      edgeToEdgeEnabled: true,
      predictiveBackGestureEnabled: false,
      permissions: [
        "ACCESS_FINE_LOCATION",
        "ACCESS_COARSE_LOCATION",
        "ACCESS_BACKGROUND_LOCATION",
        "FOREGROUND_SERVICE",
        "FOREGROUND_SERVICE_LOCATION",
        "FOREGROUND_SERVICE_DATA_SYNC",
        "POST_NOTIFICATIONS",
        "VIBRATE",
        "CAMERA",
        "READ_MEDIA_IMAGES",
        "READ_EXTERNAL_STORAGE",
        "WRITE_EXTERNAL_STORAGE",
      ],
    },

    web: {
      output: "static",
      favicon: "./assets/images/favicon.png",
    },

    plugins: [
      // Raise iOS deployment target — required by @notifee (iOS 15+) and ActivityKit (iOS 16.1+)
      [
        "expo-build-properties",
        {
          ios: {
            deploymentTarget: "16.1",
          },
        },
      ],
      // Phase 3 extension targets — iOS ActivityKit + WidgetKit, Android Glance widget
      "@bacons/apple-targets",
      require("./plugins/withLiveActivity"),
      require("./plugins/withAndroidWidget"),
      require("./plugins/withWorkManagerFix"),
      require("./plugins/withKwameVoiceService"),
      "expo-asset",
      "expo-router",
      "expo-secure-store",
      "expo-task-manager",
      "expo-apple-authentication",
      "expo-audio",
      "expo-quick-actions",
      [
        "@sentry/react-native/expo",
        {
          organization: "navigo-k5",
          project: "react-native",
        },
      ],
      [
        "expo-camera",
        {
          cameraPermission: "Navigo uses the camera for AR walking guidance, a live view with a direction arrow to your stage.",
        },
      ],
      [
        "expo-image-picker",
        {
          photosPermission: "Allow $(PRODUCT_NAME) to access your photo library to add photos and short videos of stops and places to your reviews, to show Kwame a photo, and to choose a profile picture.",
          cameraPermission: "Allow $(PRODUCT_NAME) to use your camera to take photos and short videos of stops and places for your reviews, to show Kwame a stage or a sign, and to update your profile picture.",
          microphonePermission: "Navigo uses your microphone so you can speak your destination to the built-in AI trip-planning assistant, and to record sound in the short videos you add to a review.",
          isAccessMediaLocationEnabled: true,
        },
      ],
      [
        "expo-calendar",
        {
          calendarPermission: "Navigo reads your upcoming events so the AI assistant can plan trips to your meetings.",
        },
      ],
      [
        "expo-location",
        {
          locationWhenInUsePermission: "Allow $(PRODUCT_NAME) to use your location to show nearby stops and pick map locations.",
          backgroundPermission: "Navigo uses your location in the background to keep your journey on track.",
        },
      ],
      [
        "expo-notifications",
        {
          // Android draws only the alpha: a white silhouette, tinted orange.
          icon: "./assets/images/notification-icon.png",
          color: "#FF6F00",
          iosDisplayInForeground: true,
        },
      ],
      [
        "@rnmapbox/maps",
        { RNMapboxMapsDownloadToken: process.env.RNMAPBOX_MAPS_DOWNLOAD_TOKEN ?? "" },
      ],
      // Short videos attached to place reviews (playback; no background or PiP).
      "expo-video",
      [
        "expo-splash-screen",
        {
          image: "./assets/images/splash-icon.png",
          imageWidth: 200,
          resizeMode: "contain",
          backgroundColor: "#ffffff",
          dark: {
            backgroundColor: "#000000",
          },
        },
      ],
    ],

    experiments: {
      typedRoutes: true,
      reactCompiler: true,
    },

    extra: {
      router: {},
      googleMapsApiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY,
      eas: {
        projectId: "4f1cbaeb-8f43-4f47-9479-ac2fde23a3c2",
      },
    },

    owner: "navigo-kenya",
  },
};