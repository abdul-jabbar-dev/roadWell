#!/usr/bin/env python3
"""Draws the Bahonix logo as SVG (text as paths, so no font is needed to view it) and PNG previews."""
import pathlib, subprocess
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen

OUT = pathlib.Path(__file__).parent
FONTS = OUT.parent.parent / 'mobile/assets/fonts'
GREEN, AMBER, WHITE, INK = '#0d443e', '#f5a623', '#ffffff', '#4a6b66'

def text(word, weight, size, x, y, color, spacing=0):
    font = TTFont(FONTS / f'Inter-{weight}.ttf')
    glyphs, cmap, k = font.getGlyphSet(), font.getBestCmap(), size / font['head'].unitsPerEm
    out, cx = [], x
    for ch in word:
        g = glyphs[cmap[ord(ch)]]
        pen = SVGPathPen(glyphs); g.draw(pen)
        out.append(f'<path transform="translate({cx:.1f} {y}) scale({k:.5f} {-k:.5f})" d="{pen.getCommands()}"/>')
        cx += g.width * k + spacing
    return f'<g fill="{color}">{"".join(out)}</g>', cx

def mark(bg, road, _unused=None, dashes=True):
    """512x512: the letter B drawn as a road. Without dashes for very small sizes."""
    d = 'M170 412V112H264a70 70 0 0 1 0 140H170M264 252H278a80 80 0 0 1 0 160H170'
    out = f'<rect width="512" height="512" rx="112" fill="{bg}"/><path d="{d}" fill="none" stroke="{road}" stroke-width="72" stroke-linecap="round" stroke-linejoin="round"/>'
    if dashes:
        out += f'<path d="{d}" fill="none" stroke="{AMBER}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="24 30"/>'
    return out

def save(name, w, h, body, png_width):
    svg = OUT / f'{name}.svg'
    svg.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">{body}</svg>\n')
    subprocess.run(['inkscape', str(svg), f'--export-filename={OUT / (name + ".png")}', f'--export-width={png_width}'], check=True, capture_output=True)

def lockup(name, icon, word_color, tag_color):
    word, end = text('Bahonix', 'ExtraBold', 250, 580, 300, word_color, -4)
    tag, end2 = text('NO HARDWARE · NO HASSLE · LOW COST', 'SemiBold', 47, 590, 410, tag_color, 3)
    save(name, int(max(end, end2)) + 30, 512, icon + word + tag, 1400)

if __name__ == '__main__':
    save('icon', 512, 512, mark(GREEN, WHITE, GREEN), 1024)
    save('icon-small', 512, 512, mark(GREEN, WHITE, dashes=False), 64)
    lockup('logo', mark(GREEN, WHITE, GREEN), GREEN, INK)
    lockup('logo-on-dark', mark(WHITE, GREEN, WHITE), WHITE, '#bcd8d2')

    # one sheet to look at everything, including small sizes
    subprocess.run(['magick', '-size', '1800x1100', 'xc:#eef1f0',
        '(', str(OUT / 'logo.png'), '-resize', '1100x', ')', '-geometry', '+50+40', '-composite',
        '(', str(OUT / 'logo-on-dark.png'), '-background', GREEN, '-flatten', '-resize', '1100x', ')', '-geometry', '+50+500', '-composite',
        '(', str(OUT / 'icon.png'), '-resize', '96x96', ')', '-geometry', '+50+960', '-composite',
        '(', str(OUT / 'icon.png'), '-resize', '48x48', ')', '-geometry', '+200+984', '-composite',
        '(', str(OUT / 'icon-small.png'), '-resize', '24x24', ')', '-geometry', '+300+996', '-composite',
        str(OUT / 'preview.png')], check=True)
