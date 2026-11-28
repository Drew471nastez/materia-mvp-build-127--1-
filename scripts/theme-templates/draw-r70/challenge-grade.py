import numpy as np
from PIL import Image
def luma(x): return (x[..., 0] * 0.2126 + x[..., 1] * 0.7152 + x[..., 2] * 0.0722)[..., None]
def grade(im, sat=0.16, gamma=1.18, lift=0.025, gain=0.94, vig=0.35, contrast=0.25):
    x = np.asarray(im.convert("RGB")).astype(np.float32) / 255
    l = luma(x); x = l + (x - l) * sat
    x = np.clip(x, 0, 1) ** gamma
    x = x + contrast * (x - 0.5) * (1 - np.abs(2 * x - 1))
    x = lift + x * (gain - lift)
    l = luma(x)
    x = x + (1 - l) * np.array([0.012, 0.004, -0.012]) + l * np.array([0.02, 0.008, -0.02])
    H, W = x.shape[:2]; yy, xx = np.mgrid[0:H, 0:W]
    d = np.sqrt(((xx - W / 2) / (W / 2)) ** 2 + ((yy - H / 2) / (H / 2)) ** 2)
    x = x * (1 - vig * np.clip(d - 0.55, 0, 1) ** 1.5)[..., None]
    rng = np.random.default_rng(7); x = x + rng.normal(0, 0.012, x.shape[:2])[..., None]
    return Image.fromarray((np.clip(x, 0, 1) * 255 + .5).astype(np.uint8))
def crop(src, box, size, **kw):
    im = Image.open(src).crop(box).resize(size, Image.LANCZOS)
    return grade(im, **kw)
S = "dl/speaker.jpg"; S2 = "dl/speaker2.jpg"
jobs = {
 "challenge-video-poster": (S, (1600, 470, 3000, 1258), (1400, 788), {"sat": 0.04}),
 "challenge-host": (S, (1600, 440, 2560, 1640), (960, 1200), {"sat": 0.04}),
 "challenge-host-wide": (S, (1450, 420, 2850, 1470), (1200, 900), {"sat": 0.04}),
 "challenge-host-square": (S, (1530, 430, 2630, 1530), (1000, 1000), {"sat": 0.04}),
 "challenge-oto-poster": (S2, (0, 140, 2400, 1490), (1400, 788), {"sat": 0.12}),
 "challenge-day-1": ("dl/1555993539-1732b0258235.jpg", None, (1200, 900), {"gamma": 1.7, "gain": 0.82, "vig": 0.6}),
 "challenge-day-2": ("dl/1439405326854-014607f694d7.jpg", None, (1200, 900), {"gamma": 1.3}),
 "challenge-day-3": ("dl/1500534314209-a25ddb2bd429.jpg", None, (1200, 900), {"gamma": 1.55, "gain": 0.85, "vig": 0.5}),
 "challenge-day-4": ("dl/1449824913935-59a10b8d2000.jpg", None, (1200, 900), {"gamma": 1.7, "gain": 0.82, "vig": 0.6}),
 "challenge-day-5": ("dl/1602523961358-f9f03dd557db.jpg", None, (1200, 900), {"sat": 0.35}),
}
for name, (src, box, size, kw) in jobs.items():
    im = Image.open(src)
    if box is None:
        W, H = im.size; r = size[0] / size[1]
        if W / H > r: w = int(H * r); box = ((W - w) // 2, 0, (W - w) // 2 + w, H)
        else: h = int(W / r); box = (0, (H - h) // 2, W, (H - h) // 2 + h)
    out = crop(src, box, size, **kw)
    out.save(f"stoic/{name}.webp", quality=82, method=6)
    print(name, out.size)
