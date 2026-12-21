// Survey only the shipped regions. Run with --write to refresh the small map index.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { inRing } from '../js/stores/site.js';
import { footprintClear } from '../js/parkspot.js';
import { units } from '../js/palac/units.js';
import { indoorWalk, approach, worldAt } from '../js/palac/plan.js';

const names = ['New Yorker', 'H&M', 'KiK', 'Pepco', 'Takko Fashion', 'Sinsay', 'C&A'];
const key = (s) =>
  s
    ?.toLowerCase?.()
    .replace(/\s+/g, '')
    .replace(/^takko$/, 'takkofashion');
const brand = (f) => names.findIndex((n) => [key(f.n), key(f.b)].includes(key(n)));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const round = (n) => Math.round(n * 10) / 10;
const root = 'public/data/regions/';
const out = {};
// Project a venue onto the nearest free section of the surrounding facade.
// Check adjacent buildings, fences, trees, roads, water and tracks as well.
function counter(t, f, p, rows) {
  const ring = f.o ?? t.buildings.find((b) => b.o && inRing(b.o, ...p))?.o;
  const cell = {};
  const range = 50 + Math.max(0, ...(ring ?? []).map((q) => dist(q, p)));
  for (const layer of ['buildings', 'water', 'barriers', 'roads', 'rails', 'trees', 'furniture', 'signs']) {
    cell[layer] = (t[layer] ?? []).filter((b) => {
      const v = b.o ?? b.p ?? b;
      return Array.isArray(v[0]) ? v.some((q) => dist(q, p) < range) : dist(v, p) < range;
    });
  }
  const city = { ...cell, chunkIndex: { get: () => cell, has: () => true }, pois: t.pois };
  const clear = (q) =>
    !rows.some((r) => dist(q, r) < 5) && footprintClear(city, ...q, 0, 1.3, 1.3, { rails: true, paths: false });
  if (!ring && clear(p)) return p;
  const candidates = [];
  if (ring)
    ring.forEach(([x, z], i) => {
      const [u, v] = ring[(i + 1) % ring.length],
        a = u - x,
        b = v - z,
        l = Math.hypot(a, b);
      if (l < 0.1) return;
      const k = Math.max(0, Math.min(1, ((p[0] - x) * a + (p[1] - z) * b) / (l * l)));
      for (const r of [2, -2, 4, -4])
        for (const s of [k, 0.5, 0.2, 0.8]) {
          candidates.push([round(x + s * a + (r * b) / l), round(z + s * b - (r * a) / l)]);
        }
    });
  const point = candidates.sort((a, b) => dist(a, p) - dist(b, p)).find(clear);
  if (point) return point;
  for (let r = 1; r < 180; r += 2)
    for (let i = 0; i < 32; i++) {
      const q = [round(p[0] + r * Math.sin((i * Math.PI) / 16)), round(p[1] + r * Math.cos((i * Math.PI) / 16))];
      if (clear(q)) return q;
    }
  throw Error('No clear counter near ' + p);
}
for (const region of readdirSync(root).sort()) {
  const rows = (out[region] = []),
    seen = [];
  let buildings = 0,
    venues = 0,
    duplicates = 0,
    inside = 0,
    far = 0;
  const dir = root + region + '/tiles/';
  for (const file of readdirSync(dir).sort()) {
    if (!/\.(atc|json)$/.test(file)) continue;
    const b = readFileSync(dir + file),
      t = file.endsWith('.atc') ? decodeMap(gunzipSync(b)) : JSON.parse(b);
    for (const f of [...t.buildings, ...(t.venues ?? [])]) {
      const id = brand(f);
      if (id < 0) continue;
      if (f.o) buildings++;
      else venues++;
      const p = f.p ?? [0, 1].map((i) => round(f.o.reduce((s, q) => s + q[i], 0) / f.o.length));
      if (region === 'cz' && indoorWalk(...p)) {
        inside++;
        console.log('Palác', f.n, p);
        continue;
      }
      if (seen.some((s) => s.id === id && (dist(s.p, p) < 12 || (s.o && inRing(s.o, ...p))))) {
        duplicates++;
        continue;
      }
      const q = counter(t, f, p, rows);
      if (dist(p, q) > 50) far++;
      seen.push({ p, id, o: f.o });
      rows.push([...q, id]);
    }
  }
  if (region === 'cz')
    for (const t of units) {
      const id = brand({ n: t.name });
      if (id < 0) continue;
      const { x, z } = worldAt(...approach(t));
      rows.push([round(x), round(z), id, t.level]);
    }
  console.log(region, {
    buildings,
    venues,
    duplicates,
    inside,
    far,
    points: rows.length,
    counts: names.map((n, i) => n + ' ' + rows.filter((r) => r[2] === i).length),
  });
}
const path = 'js/stores/clothing-data.js';
const code =
  '// scripts/scan-clothing.mjs. Rows contain x, z, brand index and optional Palác floor.\nexport const brands = ' +
  JSON.stringify(names) +
  ';\nexport default {\n' +
  Object.entries(out)
    .map(
      ([id, rows]) =>
        '  ' +
        JSON.stringify(id) +
        ': [\n' +
        rows.map((r) => '    ' + JSON.stringify(r) + ',').join('\n') +
        '\n  ],',
    )
    .join('\n') +
  '\n};\n';
if (process.argv.includes('--write')) writeFileSync(path, code);
else if (readFileSync(path, 'utf8') !== code) throw Error('Clothing map changed');
