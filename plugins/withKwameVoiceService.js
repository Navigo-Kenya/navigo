// plugins/withKwameVoiceService.js
//
// Talking to Kwame with the app in the background (Android). Android lets an
// app use the microphone from the background only inside a foreground
// service of the "microphone" type, started while the app was open. Kwame's
// ongoing notification (services/kwameVoiceActivity) is that service: it's
// notifee's ForegroundService, which notifee declares as "shortService" (a few
// minutes at most). This gives it the microphone type instead, and asks for
// the permission that goes with it.
const { AndroidConfig, withAndroidManifest } = require("@expo/config-plugins");

const SERVICE = "app.notifee.core.ForegroundService";

module.exports = function withKwameVoiceService(config) {
  config = AndroidConfig.Permissions.withPermissions(config, [
    "android.permission.FOREGROUND_SERVICE_MICROPHONE",
  ]);
  return withAndroidManifest(config, (c) => {
    const manifest = c.modResults.manifest;
    manifest.$["xmlns:tools"] = manifest.$["xmlns:tools"] ?? "http://schemas.android.com/tools";
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
    app.service = app.service ?? [];
    let service = app.service.find((s) => s.$["android:name"] === SERVICE);
    if (!service) {
      service = { $: { "android:name": SERVICE } };
      app.service.push(service);
    }
    service.$["android:exported"] = "false";
    service.$["android:foregroundServiceType"] = "microphone";
    service.$["tools:replace"] = "android:foregroundServiceType";
    return c;
  });
};
