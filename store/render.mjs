// store/render.mjs: the App Store and Google Play screenshots.
//
//   npm run store                       every screen, every size, into store/out/
//   npm run store -- --only ios-6.9     one size
//   npm run store -- --raw <dir>        captures from somewhere else
//
// Each screen (store/screens.json) is its raw capture from the app
// (store/raw/<id>.png) framed in store/screen.html: Navigo's colour across
// the top, the headline, the phone cut off at the bottom. Rendered by the
// Chrome already on this computer, headless (set CHROME_PATH if it isn't
// found). Nothing to install.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const rawDir = path.resolve(opt("raw") ?? path.join(here, "raw"));
const outDir = path.resolve(opt("out") ?? path.join(here, "out"));
const only = opt("only");

const { screens, sizes } = JSON.parse(readFileSync(path.join(here, "screens.json"), "utf8"));
const template = readFileSync(path.join(here, "screen.html"), "utf8");
const font = pathToFileURL(path.join(here, "..", "node_modules", "@expo-google-fonts", "inter", "800ExtraBold", "Inter_800ExtraBold.ttf")).href;

function chrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    path.join(os.homedir(), "AppData/Local/Google/Chrome/Application/chrome.exe"),
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  const found = candidates.find((c) => existsSync(c));
  if (!found) throw new Error("Chrome not found: set CHROME_PATH to the browser's executable.");
  return found;
}

/** Width / height of a PNG, from its header. */
function pngRatio(file) {
  const b = readFileSync(file);
  if (b.toString("ascii", 1, 4) !== "PNG") return null;
  return b.readUInt32BE(16) / b.readUInt32BE(20);
}

function rawFor(id) {
  for (const ext of [".png", ".PNG"]) {
    const f = path.join(rawDir, `${id}${ext}`);
    if (existsSync(f)) return f;
  }
  return null;
}

const escape = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function page(screen, size) {
  const raw = rawFor(screen.id);
  const ratio = (raw && pngRatio(raw)) || 9 / 19.5;
  // Taller canvases (iPhone) take a wider phone; the 16:9 Play canvas a narrower one so the screen still shows.
  const tall = size.height / size.width > 2;
  const vars = {
    "--w": `${size.width}px`, "--h": `${size.height}px`, "--shot-ratio": String(ratio),
    "--title-top": tall ? "0.075" : "0.07", "--phone-top": tall ? "0.255" : "0.3", "--phone-w": tall ? "0.76" : "0.64",
  };
  const shot = raw
    ? `<img src="${pathToFileURL(raw).href}" alt="">`
    : `<div class="missing">Add store/raw/${screen.id}.png<br><br>${escape(screen.shows)}</div>`;
  return template
    .replace("<html>", `<html style="${Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(";")}">`)
    .replace("__FONT__", font)
    .replace("__BAND__", screen.band === "dark" ? "dark" : "orange")
    .replace("__HEADLINE__", escape(screen.headline))
    .replace("__DEVICE__", size.device)
    .replace("__SHOT__", shot);
}

const browser = chrome();
const work = path.join(os.tmpdir(), `navigo-store-${process.pid}`);
mkdirSync(work, { recursive: true });
let made = 0;
for (const [name, size] of Object.entries(sizes)) {
  if (only && only !== name) continue;
  mkdirSync(path.join(outDir, name), { recursive: true });
  for (const screen of screens) {
    const html = path.join(work, `${name}-${screen.id}.html`);
    writeFileSync(html, page(screen, size));
    const out = path.join(outDir, name, `${screen.id}.png`);
    const r = spawnSync(browser, [
      "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1",
      "--allow-file-access-from-files", `--window-size=${size.width},${size.height}`, `--screenshot=${out}`, pathToFileURL(html).href,
    ], { stdio: "pipe" });
    if (r.status !== 0 || !existsSync(out)) {
      console.error(`✗ ${name}/${screen.id}: ${r.stderr?.toString().trim() || "Chrome made no image"}`);
      continue;
    }
    made++;
    console.log(`✓ ${name}/${screen.id}.png${rawFor(screen.id) ? "" : "  (no capture yet: store/raw/" + screen.id + ".png)"}`);
  }
}
rmSync(work, { recursive: true, force: true });
console.log(`${made} screenshots in ${path.relative(process.cwd(), outDir) || "."}`);
