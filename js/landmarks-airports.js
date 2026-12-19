// The worker owns the opaque wings. The central spans, windows, signs and
// passengers stream together with airportLife. Keep the original features
// in the spatial index for trees, collisions and the mapped apron exit.
import { K } from './landmarkskit.js';
import { PRG, SEZ, LGG, wings, hallSolids } from './airport-halls.js';

function terminal(plan, name, at, area, top) {
  return {
    id: plan.id + '-terminal',
    region: plan.id,
    name,
    at,
    area,
    top,
    build(kit, f) {
      if (plan === LGG) return; // glazed on all four sides, no opaque wings
      for (const ring of wings(plan, f.o)) {
        kit.set(plan === PRG ? 0x526576 : 0xe9e3ca, K.panel);
        const rows = [1, 4.2, 7.4, 10.6]
          .filter((y) => y + 2.3 < top)
          .map((y) => ({ y: y + 2, h: 2.25, w: 2.22, hex: 0x245364, glow: 0.32 }));
        kit.ringWalls(ring, -2, top, () => ({ pitch: 2.35, rows, seed: 8 }));
        kit.set(plan === PRG ? 0xc3cbd1 : 0x417b77, K.metal);
        kit.ringWalls(ring, top, top + 0.45);
        kit.cap(ring, null, top + 0.45);
      }
    },
    solids(f) {
      return hallSolids(plan, f.o, f._gy);
    },
  };
}

// Retain the mapped jetways and return door on the long non-Schengen pier.
const pierB = {
  id: 'prg-pier-b',
  region: 'prg',
  name: 'Prst B',
  at: [-106788.19, -8566.74],
  area: 7411,
  top: 10,
  build(kit, f) {
    kit.set(0x5b717d, K.panel);
    kit.ringWalls(f.o, -2, 4.2, () => ({ pitch: 3.2, rows: [{ y: 3, h: 2.2, w: 2.65, hex: 0x233d51 }] }));
    kit.set(0xcdd4d8, K.metal);
    kit.ringWalls(f.o, 4.2, 9.3, () => ({
      pitch: 2.48,
      rows: [{ y: 0.52, h: 3.6, w: 2.29, hex: 0x235471, glow: 0.55 }],
      seed: 6,
    }));
    kit.set(0x163663, K.panel);
    kit.ringWalls(f.o, 9.3, 10);
    kit.set(0xa6b1b8, K.metal);
    kit.cap(f.o, f.i, 10);
  },
};

export const PORT_MODELS = [
  pierB,
  { ...terminal(LGG, 'AR.36 - Liege Airport Terminal 1', [-5232, -145922], 8579, 12), r: 22 },
  terminal(PRG, 'Terminál 1', [-106647.24, -8469.05], 36966, 15),
  terminal(SEZ, 'Seychelles International Airport Terminal', [6824.31, -94375.58], 11925, 7.4),
  { id: 'prg-awning', at: [-106618.24, -8435.68], area: 1306, kind: 'roof', hide: true },
  { id: 'sez-awning', at: [6787.83, -94339.93], area: 1009, kind: 'roof', hide: true },
];

export const HALL_CLEAR = [PRG, SEZ, LGG].map((p) => [...p.point(p.left, -46), ...p.point(p.right, -46), 51]);

// The apron is also free of generated vegetation, including the stairs.
HALL_CLEAR.push(
  [...LGG.point(0, -70), ...LGG.point(0, -170), 22],
  [...PRG.point(105, -128), ...PRG.point(105, -314), 50],
  [...PRG.point(153, -297), ...PRG.point(223, -316), 41],
  [...SEZ.point(-40, -80), ...SEZ.point(-40, -198), 46]
);
