#!/usr/bin/env python3
"""Builds docs/assets/hero.png (the README banner) and docs/assets/logo.png from the app icon
and the screenshots in docs/screenshots. Run from the repository root after retaking them:

    python3 scripts/make-hero.py
"""
from PIL import Image, ImageDraw, ImageFilter

SHOTS = ['ios-light-1-sessions', 'ios-light-2-session', 'ios-dark-6-automation', 'android-light-2-session']
W, H, PHONE_H, GAP, RADIUS = 2400, 1240, 1080, 70, 56


def rounded(im, r):
    mask = Image.new('L', im.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, im.size[0] - 1, im.size[1] - 1], r, fill=255)
    out = Image.new('RGBA', im.size, (0, 0, 0, 0))
    out.paste(im.convert('RGBA'), (0, 0), mask)
    return out


def logo():
    icon = Image.open('assets/images/icon.png').convert('RGBA').resize((256, 256), Image.LANCZOS)
    rounded(icon, 58).save('docs/assets/logo.png', optimize=True)


def hero():
    bg = Image.new('RGBA', (W, H))
    d = ImageDraw.Draw(bg)
    for y in range(H):
        c = int(243 + 12 * y / H)
        d.line([(0, y), (W, y)], fill=(c, c, min(255, c + 2), 255))
    phones = []
    for name in SHOTS:
        im = Image.open(f'docs/screenshots/{name}.png').convert('RGB')
        w = int(im.width * PHONE_H / im.height)
        phones.append(rounded(im.resize((w, PHONE_H), Image.LANCZOS), RADIUS))
    x = (W - sum(p.width for p in phones) - GAP * (len(phones) - 1)) // 2
    y = (H - PHONE_H) // 2
    for p in phones:
        shadow = Image.new('RGBA', (p.width + 80, p.height + 80), (0, 0, 0, 0))
        ImageDraw.Draw(shadow).rounded_rectangle(
            [40, 52, p.width + 40, p.height + 52], RADIUS, fill=(15, 23, 42, 60)
        )
        bg.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(22)), (x - 40, y - 40))
        frame = Image.new('RGBA', (p.width + 12, p.height + 12), (0, 0, 0, 0))
        ImageDraw.Draw(frame).rounded_rectangle(
            [0, 0, p.width + 11, p.height + 11], RADIUS + 6, fill=(229, 231, 235, 255)
        )
        bg.alpha_composite(frame, (x - 6, y - 6))
        bg.alpha_composite(p, (x, y))
        x += p.width + GAP
    bg.convert('RGB').save('docs/assets/hero.png', optimize=True)


if __name__ == '__main__':
    logo()
    hero()
