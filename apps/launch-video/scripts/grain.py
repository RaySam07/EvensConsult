"""Film grain tile for the launch film: soft monochrome noise, tiled and shifted every frame."""
import sys

import numpy as np
from PIL import Image

rng = np.random.default_rng(3)
n = rng.standard_normal((512, 512))
n = (n + np.roll(n, 1, 0) + np.roll(n, 1, 1)) / 3  # a touch of clumping, like real grain
g = np.clip(128 + n * 52, 0, 255).astype(np.uint8)
Image.fromarray(g, "L").save(sys.argv[1] if len(sys.argv) > 1 else "grain.png")
