"""
Makes every app icon from the logo (assets/images/navigo-logo.png).

    python scripts/make-icons.py

Expo builds the per-density files (iOS icon set, Android mipmaps) from these
at prebuild; the store sizes go in assets/images/store/.
  - app-icon.png              1024, opaque, dark ground (iOS, and Expo's default icon)
  - android-icon-foreground   1024, transparent, logo inside the adaptive safe zone;
                              the ground is adaptiveIcon.backgroundColor (dark), so the
                              icon is never transparent
  - android-icon-monochrome   1024, white silhouette (Android 13 themed icons)
  - notification-icon.png     96, white silhouette (Android shows only the alpha)
  - splash-icon.png           1024, transparent logo
  - favicon.png               48 (web)
  - logo-mark.png             the logo alone, 144 px tall, for screens (the wordmark is text)
  - store/app-store-1024.png, store/play-store-512.png
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
IMAGES = ROOT / "assets" / "images"
GROUND = (15, 15, 16)  # #0F0F10, the app's dark background

logo = Image.open(IMAGES / "navigo-logo.png").convert("RGBA")
logo = logo.crop(logo.getchannel("A").getbbox())


def placed(size: int, share: float, image: Image.Image = logo) -> Image.Image:
    """The logo centred on a transparent square, its longer side = share * size."""
    w, h = image.size
    scale = share * size / max(w, h)
    fitted = image.resize((round(w * scale), round(h * scale)), Image.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.alpha_composite(fitted, ((size - fitted.width) // 2, (size - fitted.height) // 2))
    return canvas


def on_ground(size: int, share: float) -> Image.Image:
    ground = Image.new("RGBA", (size, size), GROUND + (255,))
    ground.alpha_composite(placed(size, share))
    return ground.convert("RGB")


def silhouette(image: Image.Image) -> Image.Image:
    white = Image.new("RGBA", image.size, (255, 255, 255, 0))
    white.putalpha(image.getchannel("A"))
    return white


(IMAGES / "store").mkdir(exist_ok=True)
on_ground(1024, 0.66).save(IMAGES / "app-icon.png", optimize=True)
on_ground(1024, 0.66).save(IMAGES / "store" / "app-store-1024.png", optimize=True)
on_ground(512, 0.66).save(IMAGES / "store" / "play-store-512.png", optimize=True)
# Adaptive icons show the middle 66 of 108 dp at least: keep the logo in ~58%.
placed(1024, 0.58).save(IMAGES / "android-icon-foreground.png", optimize=True)
silhouette(placed(1024, 0.58)).save(IMAGES / "android-icon-monochrome.png", optimize=True)
silhouette(placed(96, 0.84)).save(IMAGES / "notification-icon.png", optimize=True)
placed(1024, 0.92).save(IMAGES / "splash-icon.png", optimize=True)
placed(48, 0.94).save(IMAGES / "favicon.png", optimize=True)
logo.resize((round(logo.width * 144 / logo.height), 144), Image.LANCZOS).save(IMAGES / "logo-mark.png", optimize=True)
print("Icons written to", IMAGES)
