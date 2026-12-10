"""Generate the ILOVETOEIC app icon set (book + heart/pen-nib mark).

Requires Pillow. Original artwork, drawn procedurally; no gradients.
Outputs into assets/brand/: app-icon, app-icon-dark, app-icon-tinted,
adaptive-foreground, adaptive-monochrome, splash-icon, favicon.
"""
from pathlib import Path
import math
from PIL import Image, ImageDraw, ImageFilter

root = Path(__file__).resolve().parents[1]
out = root / 'assets/brand'
NAVY, DEEP, YELLOW = (27, 42, 74), (17, 35, 74), (255, 199, 44)
SS = 4            # supersampling factor
S = 1024 * SS


def bez(p0, p1, p2, n=48):
    return [((1-t)**2*p0[0]+2*(1-t)*t*p1[0]+t*t*p2[0], (1-t)**2*p0[1]+2*(1-t)*t*p1[1]+t*t*p2[1])
            for t in (i/n for i in range(n+1))]


def page(side):
    """One page of the open book in 1024-space; side=-1 left, +1 right."""
    def X(dx): return 512 + side*dx
    top = bez((X(14), 330), (X(170), 255), (X(344), 262))      # spine -> outer, curved top
    bot = bez((X(344), 640), (X(170), 640), (X(14), 700))      # outer -> spine
    return top + bot


def heart(cx, cy, w):
    pts = []
    for i in range(361):
        t = math.radians(i)
        x = 16*math.sin(t)**3
        y = 13*math.cos(t)-5*math.cos(2*t)-2*math.cos(3*t)-math.cos(4*t)
        pts.append((cx + x*w/32, cy - y*w/32))
    return pts


def mark_mask():
    """L mask (S x S) of the mark: yellow where 255. Drawn in 1024 space."""
    k = SS
    m = Image.new('L', (S, S), 0)
    d = ImageDraw.Draw(m)
    sc = lambda pts: [(x*k, y*k) for x, y in pts]
    for side in (-1, 1):
        d.polygon(sc(page(side)), fill=255)
    # cover / base lip under the pages, with a spine notch
    base = (bez((168, 676), (330, 690), (498, 742)) + [(512, 752)] +
            bez((526, 742), (694, 690), (856, 676)) +
            [(856, 756)] + bez((856, 756), (690, 750), (524, 800)) + [(512, 808)] +
            bez((500, 800), (334, 750), (168, 756)))
    d.polygon(sc(base), fill=255)
    # heart cut-out
    d.polygon(sc(heart(512, 470, 250)), fill=0)
    # pen-nib slit and hole inside the heart (added back as yellow)
    d.polygon(sc([(512, 392), (540, 458), (512, 548), (484, 458)]), fill=255)  # nib body
    d.ellipse([(512-11)*k, (452-11)*k, (512+11)*k, (452+11)*k], fill=0)        # breather hole
    d.line([(512*k, 463*k), (512*k, 540*k)], fill=0, width=int(7*k))           # slit
    return m


MASK = mark_mask()
BBOX = (168, 262, 856, 808)  # mark extents in 1024 space


def place(scale):
    """Mask scaled about bbox center and centered on canvas, downsampled to 1024."""
    cx, cy = (BBOX[0]+BBOX[2])/2*SS, (BBOX[1]+BBOX[3])/2*SS
    w = int(S*scale)
    sm = MASK.resize((w, w), Image.LANCZOS)
    c = Image.new('L', (S, S), 0)
    c.paste(sm, (int(S/2 - cx*scale), int(S/2 - cy*scale)))
    return c.resize((1024, 1024), Image.LANCZOS)


def compose(mask, color, bg=None):
    if bg is None:
        img = Image.new('RGBA', mask.size, color + (0,))
        img.putalpha(mask)
        return img
    img = Image.new('RGB', mask.size, bg)
    img.paste(Image.new('RGB', mask.size, color), mask=mask)
    return img


def tight(mask_img, size):
    bb = mask_img.getbbox()
    return mask_img.crop(bb), bb


# iOS light: opaque RGB, mark ~ 68% wide
compose(place(1.0), YELLOW, NAVY).save(out/'app-icon.png', optimize=True)
# iOS dark: dark bg, same mark (opaque is fine; transparent bg lets iOS supply it) -> transparent
compose(place(1.0), YELLOW).save(out/'app-icon-dark.png', optimize=True)
# iOS tinted: grayscale mark on black-ish transparent; iOS applies tint
tint = Image.new('LA', (1024, 1024), (255, 0))
tint.putalpha(place(1.0))
tint.convert('RGBA').save(out/'app-icon-tinted.png', optimize=True)
# Android adaptive: mark inside central 66% safe circle (diameter 676)
adapt = place(0.68)
compose(adapt, YELLOW).save(out/'adaptive-foreground.png', optimize=True)
compose(adapt, (0, 0, 0)).save(out/'adaptive-monochrome.png', optimize=True)
# Splash: tight crop with padding, transparent
bb = place(1.0).getbbox()
crop = compose(place(1.0), YELLOW).crop(bb)
pad = 40
sp = Image.new('RGBA', (crop.width+2*pad, crop.height+2*pad), YELLOW + (0,))
sp.paste(crop, (pad, pad))
sq = max(sp.size)
splash = Image.new('RGBA', (sq, sq), YELLOW + (0,))
splash.paste(sp, ((sq-sp.width)//2, (sq-sp.height)//2))
splash.resize((512, 512), Image.LANCZOS).save(out/'splash-icon.png', optimize=True)
# Favicon 48px: navy rounded tile with mark
fav = compose(place(1.05), YELLOW, NAVY).resize((48, 48), Image.LANCZOS)
fav.save(out/'favicon.png', optimize=True)
