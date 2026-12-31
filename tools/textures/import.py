"""Turn painted images (from Gemini / GPT, see docs/superpowers/texture-prompts.md) into Weaver's textures.

    python3 tools/textures/import.py <image or folder> [...]

The file name says what it is (`stairs-wood.png`, `wall-stone.webp`, `fence-wood.png`…). For each:
- a flat green (#00FF00-ish) background becomes transparent;
- transit images are fitted to their shape (stairs and ladders 1:3, the rest 1:1) and saved as
  assets/textures/<name>.webp;
- wall materials (square, seamless) become a 5:1 strip: the middle band, scaled to 1000x200, saved as
  assets/textures/walls/<name>.webp; fences and railings keep their own band (trimmed to what is drawn).
Then add the name to PAINTED (scripts/levels/connectors.js) or PAINTED_WALLS (scripts/core/wall-profiles.js).
"""
import os, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TALL = ("stairs-", "ladder-")
TRANSIT = ("stairs-", "ladder-", "hatch-", "trapdoor-", "lift-", "shaft-")
FENCES = ("fence-", "railing-")


def key_green(img):
    """Flat green background → transparent (soft edge for pixels that are mostly green)."""
    img = img.convert("RGBA")
    px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = px[x, y]
            excess = g - max(r, b)
            if g > 120 and excess > 60:
                px[x, y] = (r, max(r, b), b, 0)
            elif g > 100 and excess > 25:
                px[x, y] = (r, max(r, b), b, int(a * (1 - (excess - 25) / 35)))
    return img


def has_green(img):
    small = img.convert("RGB").resize((32, 32))
    corners = [small.getpixel(p) for p in ((0, 0), (31, 0), (0, 31), (31, 31))]
    return all(g > 150 and g - max(r, b) > 80 for r, g, b in corners)


def fit(img, ratio, long_side):
    """Centre-crop to width:height = ratio, then scale so the long side is long_side."""
    w, h = img.size
    if w / h > ratio:
        nw = int(h * ratio)
        img = img.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
    else:
        nh = int(w / ratio)
        img = img.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
    w, h = img.size
    scale = long_side / max(w, h)
    return img.resize((round(w * scale), round(h * scale)), Image.LANCZOS)


def convert(path):
    name = os.path.splitext(os.path.basename(path))[0].lower()
    img = Image.open(path)
    if has_green(img):
        img = key_green(img)
    if name.startswith(TRANSIT):
        out = fit(img, 1 / 3 if name.startswith(TALL) else 1, 1536 if name.startswith(TALL) else 1024)
        dest = os.path.join(ROOT, "assets/textures", f"{name}.webp")
    elif name.startswith("wall-"):
        sq = fit(img.convert("RGB"), 1, 1000)
        out = sq.crop((0, 400, 1000, 600))
        dest = os.path.join(ROOT, "assets/textures/walls", f"{name}.webp")
    elif name.startswith(FENCES):
        img = img.convert("RGBA")
        box = img.getchannel("A").getbbox() or (0, 0, img.width, img.height)
        band = img.crop((0, box[1], img.width, box[3]))
        out = band.resize((1000, 200), Image.LANCZOS)
        dest = os.path.join(ROOT, "assets/textures/walls", f"{name}.webp")
    else:
        print(f"skip {path}: the name does not say what it is")
        return None
    out.save(dest, "WEBP", quality=88, method=6)
    print(f"{path} -> {os.path.relpath(dest, ROOT)} {out.size}")
    return name


if __name__ == "__main__":
    files = []
    for arg in sys.argv[1:]:
        files += [os.path.join(arg, f) for f in sorted(os.listdir(arg))] if os.path.isdir(arg) else [arg]
    done = [n for f in files if f.lower().endswith((".png", ".webp", ".jpg", ".jpeg")) and (n := convert(f))]
    print("painted:", ", ".join(done) or "none")
