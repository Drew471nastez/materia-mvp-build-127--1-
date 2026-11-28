import numpy as np, sys
from PIL import Image
def luma(x): return (x[..., 0] * 0.2126 + x[..., 1] * 0.7152 + x[..., 2] * 0.0722)[..., None]
def sat(x, s): l = luma(x); return np.clip(l + (x - l) * s, 0, 1)
def curve(x, lift=0.0, gain=1.0, gamma=1.0, contrast=0.0):
    x = np.clip(x, 0, 1) ** gamma
    if contrast: x = x + contrast * (x - 0.5) * (1 - np.abs(2 * x - 1))
    return np.clip(lift + x * (gain - lift), 0, 1)
def split(x, shadow, high, amt=1.0):
    l = luma(x); w = np.clip(1 - l * 1.6, 0, 1); h = np.clip((l - 0.45) * 1.8, 0, 1)
    return np.clip(x + amt * (w * np.array(shadow) + h * np.array(high)), 0, 1)
def log(x):
    x = sat(x, 0.5)
    x = 0.13 + 0.70 * (np.clip(x, 0, 1) ** 0.62)
    return np.clip(x * np.array([0.99, 1.0, 0.98]), 0, 1)
src, name = sys.argv[1], sys.argv[2]
im = Image.open(src).convert("RGB")
W, H = im.size; th = int(W * 10 / 16); top = int((H - th) * float(sys.argv[3]) if len(sys.argv) > 3 else (H - th) / 2)
im = im.crop((0, top, W, top + th)).resize((1800, 1125), Image.LANCZOS)
x = np.asarray(im).astype(np.float32) / 255
after = sat(split(curve(x, 0.015, 1.0, 1.03, 0.22), [-0.05, 0.02, 0.045], [0.05, 0.015, -0.04]), 1.04)
before = log(x)
for a, n in [(after, "after"), (before, "before")]:
    Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(f"gen/{name}-{n}.webp", quality=82, method=6)
