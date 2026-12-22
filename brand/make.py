"""Makes every icon and logo of the web page and the two phone apps from brand/logo-*.png.
Run it again after changing a logo:  python3 brand/make.py   (needs pillow, numpy, scipy)"""
import os
import re
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

ROOT = Path(__file__).resolve().parent.parent
BACK = {'student': '#fff4d0', 'driver': '#e3f3e7'}  # behind the launcher icon
SIZES = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}


def save(im, path, **options):
    path = ROOT / path
    path.parent.mkdir(parents=True, exist_ok=True)
    new = path.with_name('new-' + path.name)  # a full disk must not leave half a picture
    im.save(new, **options)
    os.replace(new, path)


def trim(im):
    return im.crop(im.getchannel('A').point(lambda a: 255 * (a > 20)).getbbox())


def fit(im, size, share, back=None, dy=0):
    """The picture in the middle of a square, filling this share of it."""
    out = Image.new('RGBA', (size, size), back or (0, 0, 0, 0))
    k = size * share / max(im.size)
    small = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
    out.alpha_composite(small, ((size - small.width) // 2, (size - small.height) // 2 + round(size * dy)))
    return out


def cut(im, shape):
    big = Image.new('L', (im.width * 4, im.height * 4))
    d, box = ImageDraw.Draw(big), (0, 0, im.width * 4 - 1, im.height * 4 - 1)
    d.ellipse(box, fill=255) if shape == 'circle' else d.rounded_rectangle(box, big.width * 0.22, fill=255)
    im = im.copy()
    im.putalpha(big.resize(im.size, Image.LANCZOS))
    return im


def parts(logo):
    """(seal with bus, bus alone): without the words, the road and, for the bus, the seal."""
    a = np.array(logo).astype(int)
    light = a[..., :3] @ [0.3, 0.59, 0.11]
    a[800:] = 0
    road = np.zeros(light.shape, bool)
    road[763:] = True  # only the dark wheels stay below this line
    a[..., 3] = np.where(road, a[..., 3] * np.clip((74 - light) / 20, 0, 1), a[..., 3]).astype(int)
    mark = Image.fromarray(a.astype('uint8'))
    seen, _ = nd.label((light > 66) & (a[..., 3] > 100))
    seal = nd.binary_dilation(seen == seen[400, 340], iterations=2)
    seal[:515] = True
    a[..., 3][seal] = 0
    seen, n = nd.label(a[..., 3] > 60)
    bus = seen == 1 + np.argmax(nd.sum(seen > 0, seen, range(1, n + 1)))
    a[..., 3][~nd.binary_dilation(bus)] = 0
    return trim(mark), trim(Image.fromarray(a.astype('uint8')))


for who in ('student', 'driver'):
    logo = Image.open(ROOT / f'brand/logo-{who}.png').convert('RGBA')
    mark, bus = parts(logo)
    back = BACK[who]
    whole = trim(logo)
    whole = whole.resize((560, round(560 * whole.height / whole.width)), Image.LANCZOS)
    small = fit(mark, 256, 1)

    # Web
    save(whole, f'web/public/{who}/logo.webp', quality=88)
    save(small, f'web/public/{who}/mark.webp', quality=88)
    save(fit(bus, 64, 1), f'web/public/{who}/favicon.png', optimize=True)
    save(fit(mark, 180, 0.86, back).convert('RGB'), f'web/public/{who}/apple-touch.png', optimize=True)
    save(cut(fit(mark, 192, 0.86, back), 'square'), f'web/public/{who}/icon-192.png', optimize=True)
    save(cut(fit(mark, 512, 0.86, back), 'square'), f'web/public/{who}/icon-512.png', optimize=True)
    save(fit(mark, 512, 0.7, back, dy=-0.04).convert('RGB'), f'web/public/{who}/maskable-512.png', optimize=True)

    # Inside the phone apps
    save(whole, f'mobile/assets/logo-{who}.webp', quality=88)
    save(small, f'mobile/assets/mark-{who}.webp', quality=88)

    # Launcher icons. The student app lays its own files over those of the driver app.
    res = Path('mobile/student/res' if who == 'student' else 'mobile/android/app/src/main/res')
    for name, k in SIZES.items():
        save(fit(mark, round(108 * k), 0.58, dy=-0.035), res / f'mipmap-{name}/ic_launcher_foreground.webp', quality=92)
        save(cut(fit(mark, round(48 * k), 0.86, back), 'square'), res / f'mipmap-{name}/ic_launcher.webp', quality=92)
        save(cut(fit(mark, round(48 * k), 0.82, back, dy=-0.04), 'circle'), res / f'mipmap-{name}/ic_launcher_round.webp', quality=92)
        save(fit(whole, round(200 * k), 1), res / f'drawable-{name}/splashscreen_logo.png', optimize=True)
    if who == 'driver':
        save(fit(mark, 1024, 0.86, back).convert('RGB'), 'mobile/assets/icon.png', optimize=True)
        save(fit(mark, 1024, 0.58, dy=-0.035), 'mobile/assets/adaptive.png', optimize=True)
    colors = ROOT / res / ('values/student.xml' if who == 'student' else 'values/colors.xml')
    colors.write_text(re.sub(r'(iconBackground">)#\w+', r'\g<1>' + back, colors.read_text()))

# While the app opens: the logo in the middle of a white screen, not stretched over it.
styles = ROOT / 'mobile/android/app/src/main/res/values/styles.xml'
styles.write_text(styles.read_text().replace('@drawable/splashscreen_logo', '@drawable/ic_launcher_background'))
