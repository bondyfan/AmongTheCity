// Offline footprint audit. It deliberately omits road-side entrance scoring.
// Only the in-game tests exercise the walk controller and live collision grid.
import { readFileSync, readdirSync } from 'node:fs';
import { stampDistricts } from '../js/czech-districts.js';
import { hasInterior, classify, buildingPlan } from '../js/interiors.js';
import { typologyOf } from '../js/typology.js';

const root = new URL('../public/data/tiles/', import.meta.url);
const tiles = readdirSync(root)
  .filter((name) => name.endsWith('.json'))
  .sort();
const types = {};
const fallback = [];
const invalid = [];
let matched = 0;
for (const name of tiles) {
  const { buildings, roads } = JSON.parse(readFileSync(new URL(name, root)));
  buildings.forEach((f, index) => {
    f._id = index + 1;
  });
  for (const _ of stampDistricts(buildings, roads)) {
    /* finish the district pass */
  }
  for (const f of buildings) {
    if (!hasInterior(f) || classify(f) !== 'flats') continue;
    if (typologyOf(f, 'flats') !== 'panel' && f.t !== 'panel') continue;
    matched++;
    const p = buildingPlan(f, null);
    f._plan = null;
    if (!p.block) {
      fallback.push([name, ...f.o[0]]);
      continue;
    }
    const { type, entrances, lifts } = p.block;
    types[type] = (types[type] ?? 0) + 1;
    if (
      !entrances.length ||
      !lifts.length ||
      !p.floors[0].rooms.some((room) => room.kind === 'vestibule') ||
      p.floors.some(
        (floor, i) =>
          (i && !floor.units.length) ||
          (!floor.stair && i < p.storeys - 1) ||
          floor.doors.filter((d) => d.role === 'lift').length !== lifts.length,
      )
    ) {
      invalid.push([name, ...f.o[0]]);
    }
  }
}

console.log(
  JSON.stringify(
    { tiles: tiles.length, matched, planned: matched - fallback.length, fallback: fallback.length, types, invalid },
    null,
    2,
  ),
);
if (process.argv.includes('--list-fallback')) console.log(JSON.stringify(fallback));
if (invalid.length) process.exitCode = 1;
