"""Build the app icon set from the official OpenWorker icon.

Usage: python3 scripts/make-icons.py <openworker checkout>/surfaces/gui/assets/icon.png assets/images
"""
import sys
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
BLUE = (37, 99, 235)  # #2563eb, the OpenWorker cobalt

im = Image.open(src).convert('RGB')
W = im.width
# The blue rounded square sits inside a white margin; take its bounding box.
px = im.load()
xs = [x for x in range(W) if px[x, W // 2][2] > 200 and px[x, W // 2][0] < 80]
left, right = xs[0], xs[-1]
sq = im.crop((left, left, right + 1, right + 1))
S = sq.width
cx = cy = S / 2

# Star alpha: white = 1, the blue = 0, anti-aliased edges in between. Ignore the white
# corners outside the rounded square by keeping only the central disc.
alpha = Image.new('L', (S, S), 0)
a = alpha.load(); p = sq.load()
blue_g = BLUE[1]
for y in range(S):
    for x in range(S):
        if (x - cx) ** 2 + (y - cy) ** 2 > (0.42 * S) ** 2:
            continue
        g = p[x, y][1]
        a[x, y] = max(0, min(255, round((g - blue_g) * 255 / (255 - blue_g))))
star = alpha.crop(alpha.getbbox())
print('star box', star.size, 'of square', S)

def star_on(canvas_size, star_frac, bg):
    c = Image.new('RGBA', (canvas_size, canvas_size), bg)
    side = round(canvas_size * star_frac)
    s = star.resize((side, round(side * star.height / star.width)), Image.LANCZOS)
    white = Image.new('RGBA', s.size, (255, 255, 255, 255))
    c.paste(white, ((canvas_size - s.width) // 2, (canvas_size - s.height) // 2), s)
    return c

ratio = star.width / S  # star width relative to the blue square in the original
star_on(1024, ratio, BLUE + (255,)).convert('RGB').save(f'{out}/icon.png')               # iOS: full bleed, no alpha
star_on(1024, ratio * 0.62, (0, 0, 0, 0)).save(f'{out}/android-icon-foreground.png')       # inside the 66% safe zone
Image.new('RGB', (1024, 1024), BLUE).save(f'{out}/android-icon-background.png')
star_on(1024, ratio * 0.62, (0, 0, 0, 0)).save(f'{out}/android-icon-monochrome.png')
star_on(512, 0.7, (0, 0, 0, 0)).save(f'{out}/splash-icon.png')                             # white star on the blue splash
star_on(48, ratio, BLUE + (255,)).convert('RGB').save(f'{out}/favicon.png')
print('written to', out)
