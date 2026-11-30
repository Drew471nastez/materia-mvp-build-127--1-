"""Round 72: the challenge template's photographs (Unsplash, see CREDITS.md), cropped and graded one way for the plaster
and ink look: every colour is mapped onto one warm stone ramp, so nothing in a picture is green, blue or any colour
the page does not use. Downloads go in dl/ (images.unsplash.com/photo-<id>?w=2400&q=85), output in out/.
Run: python3 challenge-grade.py <dl dir> <assets out> <products out>"""
import sys
import numpy as np
from PIL import Image

DL, ASSETS, PRODUCTS = sys.argv[1:4]
SHADOW = np.array([0x2a, 0x25, 0x1f]) / 255   # warm umber
MID = np.array([0x9a, 0x8f, 0x80]) / 255      # stone
LIGHT = np.array([0xf5, 0xf1, 0xe9]) / 255    # plaster


def grade(im, gamma=1.0, lift=0.0, gain=1.0, contrast=0.18, vig=0.12):
    x = np.asarray(im.convert("RGB")).astype(np.float32) / 255
    l = x[..., 0] * 0.2126 + x[..., 1] * 0.7152 + x[..., 2] * 0.0722
    l = np.clip(l, 0, 1) ** gamma
    l = l + contrast * (l - 0.5) * (1 - np.abs(2 * l - 1))
    l = lift + l * (gain - lift)
    H, W = l.shape; yy, xx = np.mgrid[0:H, 0:W]
    d = np.sqrt(((xx - W / 2) / (W / 2)) ** 2 + ((yy - H / 2) / (H / 2)) ** 2)
    l = l * (1 - vig * np.clip(d - 0.6, 0, 1) ** 1.5)
    l = l + np.random.default_rng(72).normal(0, 0.008, l.shape)
    l = np.clip(l, 0, 1)[..., None]
    lo = SHADOW + (MID - SHADOW) * np.clip(l / 0.5, 0, 1)
    hi = MID + (LIGHT - MID) * np.clip((l - 0.5) / 0.5, 0, 1)
    out = np.where(l < 0.5, lo, hi)
    return Image.fromarray((np.clip(out, 0, 1) * 255 + .5).astype(np.uint8))


def fit(im, size, cx=0.5, cy=0.5):
    W, H = im.size; r = size[0] / size[1]
    if W / H > r: w, h = int(H * r), H
    else: w, h = W, int(W / r)
    x = int(np.clip(cx * W - w / 2, 0, W - w)); y = int(np.clip(cy * H - h / 2, 0, H - h))
    return im.crop((x, y, x + w, y + h)).resize(size, Image.LANCZOS)


JOBS = {
    # name: (unsplash id, size, centre x, centre y, grade)
    "challenge-hero": ("1575223970966-76ae61ee7838", (1000, 1250), 0.5, 0.5, {"gamma": 0.9, "lift": 0.04}),
    "challenge-lesson-poster": ("1603565816030-6b389eeb23cb", (1400, 788), 0.55, 0.42, {"gamma": 1.05}),
    "challenge-temple": ("1503152394-c571994fd383", (1200, 900), 0.55, 0.5, {"gamma": 1.0}),
    "challenge-desk": ("1455390582262-044cdead277a", (1200, 1500), 0.45, 0.5, {"gamma": 0.95, "lift": 0.03}),
    "challenge-library": ("1535905557558-afc4877a26fc", (1400, 788), 0.5, 0.45, {"gamma": 0.85, "lift": 0.05}),
    "challenge-day-1": ("1555993539-1732b0258235", (1200, 900), 0.5, 0.5, {"gamma": 1.0}),
    "challenge-day-2": ("1439405326854-014607f694d7", (1200, 900), 0.5, 0.5, {"gamma": 0.95}),
    "challenge-day-3": ("1500534314209-a25ddb2bd429", (1200, 900), 0.5, 0.35, {"gamma": 0.9}),
    "challenge-day-4": ("1515542622106-78bda8ba0e5b", (1200, 900), 0.5, 0.5, {"gamma": 1.0}),
    "challenge-day-5": ("1602523961358-f9f03dd557db", (1200, 900), 0.5, 0.5, {"gamma": 0.8, "lift": 0.05}),
}
for name, (pid, size, cx, cy, kw) in JOBS.items():
    out = grade(fit(Image.open(f"{DL}/{pid}.jpg"), size, cx, cy), **kw)
    out.save(f"{ASSETS}/{name}.webp", quality=80, method=6)
    print(name, out.size)
# The blog posts' pictures: three of the days, cropped wider.
for name, src in {"challenge-post-control": "challenge-day-1", "challenge-post-review": "challenge-day-5", "challenge-post-insult": "challenge-day-4"}.items():
    fit(Image.open(f"{ASSETS}/{src}.webp"), (1200, 750)).save(f"{PRODUCTS}/{name}.webp", quality=80, method=6)
    print(name)
