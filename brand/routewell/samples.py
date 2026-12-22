#!/usr/bin/env python3
"""Six Routewell logo ideas on one sheet, to choose from. Each is also saved on its own in samples/."""
import pathlib, subprocess, sys
sys.path.insert(0, str(pathlib.Path(__file__).parent.parent / 'pothik'))
from make import text, mark, GREEN, AMBER, WHITE

OUT = pathlib.Path(__file__).parent / 'samples'; OUT.mkdir(exist_ok=True)
NAVY, BLUE, ORANGE, CHAR = '#14213d', '#2563eb', '#ea580c', '#1f2937'

def bg(c): return f'<rect width="512" height="512" rx="112" fill="{c}"/>'
def dot(x, y, r, fill, ring=None, w=0):
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{fill}"' + (f' stroke="{ring}" stroke-width="{w}"' if ring else '') + '/>'
def line(d, c, w): return f'<path d="{d}" fill="none" stroke="{c}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"/>'
def bus(x, y, s, body, glass):
    return f'''<g transform="translate({x} {y}) scale({s})">
<rect x="-92" y="-10" width="18" height="44" rx="9" fill="{body}"/><rect x="74" y="-10" width="18" height="44" rx="9" fill="{body}"/>
<rect x="-62" y="70" width="32" height="42" rx="10" fill="{body}"/><rect x="30" y="70" width="32" height="42" rx="10" fill="{body}"/>
<rect x="-76" y="-90" width="152" height="182" rx="34" fill="{body}"/><rect x="-34" y="-75" width="68" height="14" rx="7" fill="{AMBER}"/>
<rect x="-58" y="-49" width="116" height="78" rx="14" fill="{glass}"/>{dot(-44, 60, 12, AMBER)}{dot(44, 60, 12, AMBER)}</g>'''

# name, caption, icon, word colour
r, _ = text('R', 'ExtraBold', 210, 182, 290, GREEN)
ideas = [
    ('1-pin', 'Pin + bus', mark(GREEN, WHITE, GREEN), GREEN),
    ('2-route-r', 'Route diye R', bg(NAVY) + line('M170 412V112H272a84 84 0 0 1 0 168H170M258 280L356 412', WHITE, 54) + dot(170, 412, 32, AMBER, WHITE, 16) + dot(356, 412, 32, AMBER, WHITE, 16), NAVY),
    ('3-road-r', 'Rasta diye R', bg(GREEN) + line('M170 412V112H272a84 84 0 0 1 0 168H170M258 280L356 412', WHITE, 72) + f'<path d="M170 412V112H272a84 84 0 0 1 0 168H170M258 280L356 412" fill="none" stroke="{AMBER}" stroke-width="12" stroke-dasharray="30 24"/>', GREEN),
    ('4-pin-r', 'Pin + R', bg(ORANGE) + f'<path fill="{WHITE}" d="M256 462C214 402 96 316 96 212a160 160 0 0 1 320 0C416 316 298 402 256 462Z"/>'
        + text('R', 'ExtraBold', 220, 182, 290, ORANGE)[0], CHAR),
    ('5-live', 'Live signal', bg(BLUE) + bus(256, 310, 1.35, WHITE, BLUE)
        + line('M196 140q60-52 120 0', AMBER, 26) + line('M150 98q106-92 212 0', AMBER, 26), BLUE),
    ('6-side-bus', 'Cholonto bus', bg(CHAR) + f'<rect x="128" y="162" width="308" height="166" rx="34" fill="{WHITE}"/>'
        + ''.join(f'<rect x="{x}" y="190" width="56" height="58" rx="10" fill="{CHAR}"/>' for x in (154, 224, 294))
        + f'<path fill="{CHAR}" d="M364 190h30a24 24 0 0 1 24 24v34h-54z"/>' + dot(198, 334, 36, CHAR, WHITE, 16) + dot(368, 334, 36, CHAR, WHITE, 16)
        + line('M56 196H100M40 250H100M70 304H100', AMBER, 22) + line('M80 414H432', AMBER, 18), CHAR),
]

tiles = []
for name, caption, icon, color in ideas:
    word, end = text('Routewell', 'ExtraBold', 130, 0, 0, color, -2)
    label, _ = text(f'{name[0]}. {caption}', 'SemiBold', 38, 40, 60, '#6b7280')
    tag, tend = text('NO HARDWARE · NO HASSLE · LOW COST', 'SemiBold', 27, 0, 0, '#6b7280', 1)
    body = (f'<rect width="760" height="660" fill="{WHITE}"/>{label}'
            f'<g transform="translate(220 100) scale(0.625)">{icon}</g>'
            f'<g transform="translate({(760 - end) / 2:.0f} 560)">{word}</g>'
            f'<g transform="translate({(760 - tend) / 2:.0f} 618)">{tag}</g>')
    svg = OUT / f'{name}.svg'
    svg.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 660" width="760" height="660">{body}</svg>\n')
    png = svg.with_suffix('.png')
    subprocess.run(['inkscape', str(svg), f'--export-filename={png}'], check=True, capture_output=True)
    tiles.append(str(png))

subprocess.run(['magick', 'montage', *tiles, '-tile', '3x2', '-geometry', '+12+12', '-background', '#d9dedd', str(OUT / 'all.png')], check=True)
