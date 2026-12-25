/** Draws the street map of the site: `npm run city`. The two pictures are in git, so a build does not need this. */
import { writeFileSync } from 'node:fs';
import { HEIGHT, LEFT, TOP, warp, WIDTH, type XY } from '../src/lib/city.ts';

let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const between = (from: number, to: number, least: number, more: number) => {
  const all: number[] = [];
  for (let v = from; v < to; v += least + random() * more) all.push(v);
  return all;
};
/** Short numbers: steps from point to point, whole units. */
function line(a: XY, b: XY, steps: number) {
  let d = '', last: XY = [0, 0];
  for (let i = 0; i <= steps; i++) {
    const p = warp([a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps]).map(Math.round) as unknown as XY;
    d += i ? `${i === 1 ? 'l' : ' '}${p[0] - last[0]} ${p[1] - last[1]}` : `M${p[0]} ${p[1]}`;
    last = p;
  }
  return d;
}

const xs = between(-250, 2050, 38, 44), ys = between(-250, 1350, 34, 40);
let streets = '';
for (const x of xs) for (let i = 0; i < ys.length - 1; i += 3) if (random() > 0.2) streets += line([x, ys[i]!], [x, ys[Math.min(i + 3, ys.length - 1)]!], 3);
for (const y of ys) for (let i = 0; i < xs.length - 1; i += 3) if (random() > 0.2) streets += line([xs[i]!, y], [xs[Math.min(i + 3, xs.length - 1)]!, y], 3);
const roads = [130, 390, 650, 850].map((y) => line([-300, y], [2100, y], 44)).join('') + [560, 930, 1230, 1590].map((x) => line([x, -300], [x, 1400], 32)).join('');
const parks = [[1330, 420, 170, 150], [520, 150, 190, 130], [300, 700, 150, 170], [1010, 60, 90, 110], [1480, 620, 130, 90]]
  .map(([x, y, w, h]) => `M${[[x!, y!], [x! + w!, y!], [x! + w!, y! + h!], [x!, y! + h!]].map((p) => warp(p as unknown as XY).map(Math.round).join(' ')).join('L')}Z`).join('');

const draw = (c: { land: string; park: string; street: string; road: string; water: string }) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="${LEFT} ${TOP} ${WIDTH} ${HEIGHT}" fill="none">`
  + `<path fill="${c.land}" d="M${LEFT} ${TOP}h${WIDTH}v${HEIGHT}H${LEFT}z"/><path d="${parks}" fill="${c.park}" stroke="${c.park}" stroke-width="16" stroke-linejoin="round"/>`
  + `<path d="${streets}" stroke="${c.street}" stroke-width="7"/><path d="${roads}" stroke="${c.road}" stroke-width="19"/>`
  + `<path d="M-60 -300C90 60 -40 330 170 560S130 980 330 1400H-300V-300Z" fill="${c.water}"/></svg>\n`;

const at = (name: string) => new URL(`../src/images/${name}`, import.meta.url);
writeFileSync(at('city.svg'), draw({ land: '#dfe9e5', park: '#c3dccb', street: '#f7faf9', road: '#fff', water: '#b5d3d6' }));
writeFileSync(at('city-night.svg'), draw({ land: '#0d443e', park: '#125048', street: '#17564e', road: '#17564e', water: '#08302c' }));
