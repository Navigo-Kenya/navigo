# Store screenshots

The App Store and Google Play screenshots, made from real captures of the app:
Navigo's colour across the top, a big two-line headline, and the phone with the
real screen, cut off at the bottom.

```bash
npm run store                     # every screen, every size, into store/out/
npm run store -- --only ios-6.9   # one size: ios-6.9, ios-6.5, android
```

1. **Capture** each screen on a phone (a recent iPhone gives the sharpest
   result; any phone works) and save it as `store/raw/<id>.png`, with the ids
   in `screens.json`. What each one shows is in `screens.json` (`shows`) and in
   navigo-docs `product/store-listing.md`. Real routes and stops, no
   placeholder names, no personal details, and no moving bus shown as if it
   were live.
2. **Render**: `npm run store`. Chrome renders them headless (set
   `CHROME_PATH` if it isn't found). A screen without its capture yet shows
   what to put there.
3. **Upload** `store/out/ios-6.9` (and `ios-6.5`) to App Store Connect and
   `store/out/android` to the Play Console, in order.

| File | What it is |
|---|---|
| `screens.json` | The screens in store order (headline, band colour, what to capture) and the sizes |
| `screen.html` | The layout, one screen |
| `render.mjs` | Frames each capture at each size |
| `raw/` | The captures (kept, so the screenshots can be made again) |
| `out/` | What to upload (not kept: `npm run store` makes it) |

Sizes: iPhone 6.9" 1320 × 2868, iPhone 6.5" 1284 × 2778, Android phone 1080 × 1920.
