import * as T from 'three';
import { Parts, sides, tau } from '../airframes/parts.js';
import { mouth, skirt } from './envelope.js';

const leather = 0x512d23, rim = 0x78442b, graphite = 0x263344, steel = 0x99a6aa;
const straw = [0xbb7636, 0xd59b52, 0xc98b43, 0xb37038, 0xdba354];

function wicker(p) {
  p.box(leather, 0, .068, 0, 2.1, .132, 1.25);
  for (const s of sides) {
    p.box(rim, s * .75, .035, 0, .125, .069, 1.31);
    p.box(leather, 0, .6, s * .615, 2.12, .98, .075);
    p.box(leather, s * 1.025, .6, 0, .075, .98, 1.19);
    for (let i = 0; i < 23; i++) {
      const y = .149 + i * .041;
      const d = .027 * y;
      const c = straw[(i + 2 * (i % 3)) % straw.length];
      p.box(c, 0, y, s * (.625 + d), 2.08 + d * 2, .039, .055);
      p.box(c, s * (1.035 + d), y, 0, .055, .039, 1.25 + 2 * d);
    }
    for (let i = -10; i <= 10; i++)
      p.rod(i % 5 ? 0xb87c3a : leather, i % 5 ? .008 : .022,
        [i * .102, .1, s * .653], [i * .105, 1.1, s * .681], undefined, 5);
    p.rod(leather, .071, [-1.06, 1.08, s * .65], [1.06, 1.08, s * .65]);
    p.rod(leather, .071, [s * 1.06, 1.08, -.65], [s * 1.06, 1.08, .65]);
    for (const t of sides) {
      p.rod(rim, .066, [s * 1.02, .08, t * .61], [s * 1.06, 1.08, t * .65]);
      p.rod(graphite, .052, [s * 1.01, 1.09, t * .61], [s * .58, 2.21, t * .46]);
      p.rod(steel, .024, [s * .58, 2.21, t * .46], [s * .47, 2.39, t * .43]);
    }
    p.rod(steel, .024, [-.47, 2.39, s * .43], [.47, 2.39, s * .43]);
    p.rod(steel, .024, [s * .47, 2.39, -.43], [s * .47, 2.39, .43]);
    p.rod(steel, .022, [s * .47, 2.39, 0], [0, 2.39, 0]);
    p.rod(graphite, .137, [s * .161, 2.17, 0], [s * .161, 2.52, 0], .146, 12);
    for (let i = 0; i < 5; i++)
      p.rod(steel, .152, [s * .161, 2.25 + i * .06, 0], [s * .161, 2.28 + i * .06, 0], .152, 12);
  }
  // The valve lever hangs below the burner, back towards the pilot.
  p.rod(steel, .032, [0, 2.01, -.125], [0, 2.28, 0]);
  p.rod(0xc84426, .029, [-.255, 2.01, -.125], [.14, 2.01, -.125]);
  p.rod(graphite, .036, [-.227, 2.01, -.125], [-.053, 2.01, -.125]);
  p.line(0x191f28, .02, [[-.93, 1.02, -.5], [-.78, 1.68, -.42], [-.56, 2.16, -.36], [-.17, 2.18, 0]]);
}

export function rig(close) {
  const p = new Parts();
  if (close) wicker(p);
  else {
    p.box(0x9d6136, 0, .55, 0, 2.15, 1.1, 1.31);
    p.box(leather, 0, 1.06, 0, 2.24, .16, 1.4);
    p.box(graphite, 0, 2.34, 0, .62, .37, .33);
    for (const s of sides) for (const t of sides) {
      p.rod(graphite, .051, [s, 1, t * .6], [s * .47, 2.39, t * .43], .036, 4, true);
    }
  }
  const lines = close ? 24 : 8;
  for (let i = 0; i < lines; i++) {
    const a = i * tau / lines;
    const corner = a + .001;
    const start = [Math.sign(Math.sin(corner)) * .47, 2.39, Math.sign(Math.cos(corner)) * .43];
    const end = [mouth * Math.sin(a), skirt, mouth * Math.cos(a)];
    p.rod(graphite, close ? .011 : .027, start, end, undefined, 5, true);
    if (close) p.rod(rim, .027, end, [mouth * Math.sin(a + tau / lines), skirt, mouth * Math.cos(a + tau / lines)]);
  }
  // Keep the four silhouettes in this same draw until the basket is
  // close enough to resolve individual people. A short index range then
  // hides them without a second copy of the rig.
  const empty = p.idx.length;
  for (const x of sides) for (const z of sides) {
    const jacket = z < 0 ? (x < 0 ? graphite : 0x6da883) : (x < 0 ? 0xe8b7ae : 0xb23a39);
    const h = x === z ? 1.85 : 1.72;
    const at = y => [.41 * x, y, .30 * z];
    p.rod(jacket, .17, at(1), at(h - .30), .21, 7);
    p.oval(0xb87550, ...at(h - .16), .103, .14, .11, 6);
    p.oval(0x402821, ...at(h - .065), .11, .073, .116, 6);
  }
  const geo = p.mesh('Balloon rig').geometry;
  geo.userData.emptyBasket = empty;
  return geo;
}

export function flame() {
  const p = new Parts();
  for (const s of sides) {
    // Two turbulent jets, blue at the nozzles, mixing above the frame.
    const cold = new T.Color(0x639eff), core = new T.Color(0xffe684), tip = new T.Color(0xff5512);
    const first = p.rgb.length;
    p.patch(0xffffff, 12, 16, (u, v) => {
      const a = u * tau, curl = Math.sin(17 * v + s);
      const r = (.063 + .092 * Math.sin(Math.PI * v)) * (1 - v ** 3)
        * (1 + .21 * Math.sin(a * 3 + v * 20) + .11 * Math.cos(a * 5 - v * 7));
      return [s * (.16 - .105 * v) + r * Math.sin(a) + v * .06 * curl,
        v * (2.43 + s * .24 + .18 * Math.sin(4 * a) * (1 - v)),
        r * Math.cos(a) + .08 * v * Math.cos(v * 19)];
    });
    for (let k = first; k < p.rgb.length; k += 3) {
      const v = p.pos[k + 1] / 2.5;
      cold.clone().lerp(core, Math.min(1, v * 5)).lerp(tip, Math.min(1, v * 1.45)).toArray(p.rgb, k);
    }
  }
  const jet = p.mesh('Balloon flame', 'glow');
  jet.material = new T.MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true });
  jet.material.color.multiplyScalar(4.5);
  jet.position.y = 2.52;
  return jet;
}
