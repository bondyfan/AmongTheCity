import { vestibuleFinish } from './panel-lobby.js';
import { region } from './regions.js';
import { streetNumber } from './premium/homes/catalog.js';

// Positive z faces the pavement. Keep the end of the bottom tread at the
// 1.19 m joint used by frontageAccess, including in the economy model.
const zinc = 0xc3c5bf, seal = 0x252928;
const stones = [0x898275, 0x868179, 0x887e72, 0x8e877e];
const caps = [0x915c43, 0x546467, 0x8b523b, 0x754a3b];

export function portal(at, block, w, h, door, floor, labels) {
  const index = door ? block.entrances.indexOf(door.entry) : 0;
  const variant = (block.seed + 11 * index) & 3;
  const apron = block.type === 'tower' ? 3.8 : block.type === 'slab' ? 3.2 : 2.7;
  const detailed = !!floor || (!door && !!block.cores);
  const stone = stones[variant];
  const landing = w + .24, step = w + .37;
  // Full-depth skirts continue below the terrain and support both noses.
  at(0, -.26, .423, landing, .498, .846, stone, 'entryStone');
  at(0, -.322, 1.018, step, .386, .344, stone, 'entryStone');
  at(0, h + .157, .704, apron, .128, 1.54, block.ink, 'entryMetal');
  at(0, h + .132, 1.487, apron + .022, .144, .055, zinc, 'entryMetal');
  // Flush coir inlay between the sill and the anti-slip strips. Use the
  // block seed across both the economy entrance and the walkable lobby.
  if (region().czech && block.seed%7<2 && w>=1.2) {
    const u=(block.seed&1 ? 1 : -1)*Math.min(.22,w*.5-.48);
    at(u,-.005,.452,.86,.012,.446,0x383531);
    at(u,.002,.452,.791,.006,.383,0x896144);
    if (detailed) for (const s of [-1,1]) {
      at(u+s*.13,.006,.455,.153,.003,.258,0x74533d);
      at(u+s*.34,.006,.452,.024,.004,.377,0x433832);
    }
  }

  // Reserve the first 24 cm beside each jamb for existing facade posts.
  const space = ((door?.entry.len ?? 5) - w) * .5;
  const panel = Math.min(.229, space - .268);
  const backing = panel + .018;
  const x = w / 2 + Math.min(.414, space - backing / 2 - .006);
  const rows = block.type === 'tower' ? 9 : 6 + (variant & 1);
  const height = .187 + rows * .06;
  at(-x, 1.33, .036, backing, height + .014, .085, seal);
  at(-x, 1.33, .086, panel, height, .028, zinc, 'entryMetal');
  if (!detailed) {
    for (let i = 0; i < rows; i++) at(-x, 1.33 - height / 2 + .055 + .06 * i, .105, panel * .67, .028, .016, 0xe7e2c7);
    return;
  }

  canopy(at, h, apron, variant);
  threshold(at, w, landing, step);
  intercom(at, x, panel, height, rows, variant);
  if (!door || !labels) return;
  const a = door.angle ?? 0;
  const sign = (text, u, y, z, width, height, bg, fg) => labels.push({
    text, angle:a, u:door.u + u * Math.cos(a) + z * Math.sin(a),
    v:door.v + u * Math.sin(a) - z * Math.cos(a), y:floor.y + y, w:width, h:height, bg, fg,
  });
  // Allow for the projection of the post when approaching diagonally.
  const plateWidth = Math.min(.37, space - .315), plateHeight = plateWidth * .64;
  const plateX = w / 2 + .294 + plateWidth / 2;
  at(plateX, 1.82, .034, plateWidth + .012, plateHeight + .014, .078, 0x541e19, 'entryMetal');
  const number = streetNumber(door.entry) ?? 100 + (block.seed % 730) + index;
  sign(String(number), plateX, 1.82, .076, plateWidth, plateHeight, '#882119', '#fdf6e3');
  for (const side of [-1, 1]) for (const edge of [-1, 1])
    at(plateX + side * (plateWidth / 2 - .019), 1.82 + edge * (plateHeight / 2 - .02), .078, .009, .009, .006, zinc);
  for (let j = 0; j < rows; j++) {
    const y = 1.33 - height / 2 + .055 + j * .06;
    sign('BYT ' + (j + 1), -x - .017, y, .115, panel * .57, .033, '#dfdbca', '#453c34');
  }
  vestibuleFinish(at, door, floor, variant);
}

function canopy(at, h, span, variant) {
  const edge = span / 2;
  // Folded zinc flashing wraps both cheeks. The outer lip clears the
  // narrower fascia of the facade kit at z = 1.535.
  at(0, h + .233, .728, span + .035, .028, 1.58, 0x69716c, 'entryMetal');
  at(0, h + .132, 1.525, span - .32, .109, .032, caps[variant], 'entryMetal');
  at(0, h + .068, 1.524, span + .038, .018, .06, 0xe1ded5, 'entryMetal');
  at(0, h + .184, 1.547, span - .314, .012, .017, 0x988278, 'entryMetal');
  at(0, h + .055, .075, span - .11, .081, .14, seal);
  for (const s of [-1, 1]) {
    at(s * edge, h + .145, .727, .036, .165, 1.555, zinc, 'entryMetal');
    at(s * (edge - .056), h + .086, .761, .045, .029, 1.438, seal);
    for (const k of [.15, .55, .91])
      at(s * (edge - .18) * k, h + .126, 1.545, .018, .018, .012, zinc, 'entryMetal');
  }
}

function threshold(at, w, landing, step) {
  for (const [width, y, edge] of [[landing, -.011, .846], [step, -.129, 1.19]]) {
    at(0, y - .018, edge, width + .008, .033, .029, 0x978d7b, 'entryStone');
    at(0, y - .04, edge, width, .011, .007, 0x635e56);
    for (const off of [.06, .08]) at(0, y + .001, edge - off, width - .097, .003, .008, 0x615e56);
  }
  at(0, .003, .018, w, .025, .24, 0x918b82, 'entryMetal');
  for (const z of [.075, .093, .111]) at(0, .017, z, w - .028, .006, .006, seal);
  for (const s of [-1, 1]) {
    at(s * (w / 2 + .047), .126, .075, .083, .268, .097, seal);
    at(s * (w / 2 + .047), .268, .075, .084, .019, .102, zinc, 'entryMetal');
  }
}

function intercom(at, x, w, height, rows, variant) {
  const top = 1.33 + height / 2;
  for (let j = 0; j < 5; j++) at(-x, top - .049 - j * .013, .101, w * .6, .007, .004, seal);
  at(-x, top - .134, .103, w * .19, .019, .012, seal);
  at(-x, top - .134, .112, .012, .007, .007, variant & 1 ? 0x8fea93 : 0xffb05a, 'white');
  for (const side of [-1, 1]) for (const edge of [-1, 1])
    at(-x + side * (w / 2 - .016), 1.33 + edge * (height / 2 - .017), .102, .009, .009, .006, 0x494741);
  for (let j = 0; j < rows; j++) {
    const y = 1.33 - height / 2 + .055 + j * .06;
    at(-x - .017, y, .105, w * .63, .042, .015, 0x544e43);
    const bx = -x + w * .353;
    for (const [z, d, colour] of [[.105, .038, seal], [.113, .028, 0xe4ded0]]) {
      const button = at(bx, y, z, d, .014, d, colour, 'round');
      button.pitch = Math.PI / 2;
    }
  }
}
