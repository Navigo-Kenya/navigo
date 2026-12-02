// utils/appPath.ts
//
// Where a link goes in the app, with no imports (notifications use it, and
// must not pull the api client or native modules in with it).

export const SHARE_SITE = process.env.EXPO_PUBLIC_SHARE_URL ?? "https://navigo.co.ke";
/**
 * Where a link goes in the app: an app path ("/route") as is; a Navigo link
 * (https://navigo.co.ke/l/abc, /s/12, /p/7, /route?…) as its path, which the
 * app's routes open (app/l, app/s, app/p, app/route). Anything else: null.
 * Used by notifications (their data.screen or data.url) and the inbox.
 */
export function appPathOf(target: unknown): string | null {
  if (typeof target !== "string" || !target) return null;
  if (target.startsWith("/")) return target;
  const m = /^https?:\/\/([^/?#]+)(\/[^#]*)?/i.exec(target);
  if (!m) return null;
  const host = m[1].toLowerCase();
  const site = SHARE_SITE.replace(/^https?:\/\//i, "").replace(/\/.*$/, "").toLowerCase();
  if (host !== site && host !== `www.${site}`) return null;
  return m[2] && m[2] !== "/" ? m[2] : "/(tabs)/map";
}
