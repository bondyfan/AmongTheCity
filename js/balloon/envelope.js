import * as T from 'three';
import { tau } from '../airframes/parts.js';

// Three repeats of eight gores each. The rising steps are cut from whole
// fabric panels. The two outlines follow the same cut around the back.
const gores = 24;
const ink = 0x182435, sea = 0x12607a, turquoise = 0x18a5a3;
const ivory = 0xffedb5, gold = 0xffb526, orange = 0xfa631e, scarlet = 0xce292a, wine = 0x8b2038;
function panel(i, j) {
  const peak = [0, 1, 2, 3, 3, 2, 1, 0][i];
  if (j === 0) return ink;
  if (j < 4) return [wine, scarlet, orange, gold][peak];
  if (j >= 17) return wine;
  if (j >= 15) return j === 15 ? orange : scarlet;
  const band = j - peak;
  if (band < 4) return orange;
  if (band === 4 || band === 9) return ivory;
  if (band <= 8) return [ink, sea, turquoise, sea][band - 5];
  if (band <= 11) return gold;
  return i % 2 ? scarlet : orange;
}

function fabric() {
  const w = 512, h = 576, data = new Uint8Array(w * h * 4);
  let seed = 193;
  for (let y = 0; y < h; y++) {
    const row = y % 32;
    for (let i = 0; i < 8; i++) {
      const col = panel(i, y >> 5);
      for (let x = 0; x < 64; x++) {
        const k = (y * w + i * 64 + x) * 4;
        // Reinforcement tapes, lap seams and a fine ripstop grain.
        const edge = Math.min(x, 63 - x);
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const weave = .96 + .055 * (seed / 4294967296) + (x % 8 && y % 8 ? 0 : .024);
        const shade = weave * (edge === 0 ? .54 : edge === 1 ? .81 : edge === 2 ? 1.07 : 1)
          * (row === 0 ? .75 : row === 1 ? 1.06 : 1);
        data[k] = Math.min(255, (col >> 16) * shade);
        data[k + 1] = Math.min(255, ((col >> 8) & 255) * shade);
        data[k + 2] = Math.min(255, (col & 255) * shade);
        data[k + 3] = 255;
      }
    }
  }
  const map = new T.DataTexture(data, w, h);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = T.RepeatWrapping;
  map.generateMipmaps = map.needsUpdate = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  return map;
}

// One stationary mask, modulated by the valve opening. Only the throat
// transmits much of the flame. No light source or shadow pass in the city.
function transmission() {
  const w = 64, h = 64, data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = (y / h - .085) / .145;
    const tape = .72 + .28 * Math.sin(Math.PI * (x + .5) / 8) ** 2;
    const f = Math.round(255 * tape * Math.exp(-d * d) * Math.min(1, y / 4));
    data.set([f, f, f, 255], (y * w + x) * 4);
  }
  const map = new T.DataTexture(data, w, h);
  map.wrapS = T.RepeatWrapping;
  map.magFilter = map.minFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export function silk() {
  return new T.MeshStandardMaterial({
    roughness: .93, side: T.DoubleSide, map: fabric(), emissiveMap: transmission(),
    emissive: 0xff721d, emissiveIntensity: 0, transparent: true, fog: false,
  });
}

export const mouth = 1.26, skirt = 4.12;
// Meridian of a natural-shape balloon. The load tapes run almost straight
// from the skirt before rounding out at the shoulders. The cap closes the
// crown, while the bottom is a real hole through to the inside of the bag.
function profile(v) {
  if (v < .56) {
    const t = v / .56;
    return [mouth + (8.85 - mouth) * (1.07 * t + .86 * t * t - .93 * t ** 3), skirt + 13.45 * t];
  }
  const a = (v - .56) / .44 * Math.PI / 2;
  return [8.85 * Math.cos(a), skirt + 13.45 + 8.25 * Math.sin(a)];
}

export function envelope(close) {
  const slices = close ? 8 : 2, n = gores * slices, rows = close ? 54 : 18;
  const pos = [], normals = [], uv = [], idx = [];
  for (let j = 0; j <= rows; j++) {
    const v = j / rows;
    const [r, y] = profile(v), [r0, y0] = profile(v - .001), [r1, y1] = profile(v + .001);
    const slope = (r0 - r1) / (y1 - y0);
    for (let i = 0; i <= n; i++) {
      const a = tau * i / n, c = Math.cos(a), s = Math.sin(a);
      const rib = tau * i / slices;
      const puff = .009 * Math.min(1, v * 20, (1 - v) * 17);
      const radius = r * (1 - puff * Math.cos(rib));
      const twist = puff * gores * Math.sin(rib);
      const l = Math.hypot(1, slope, twist);
      pos.push(radius * s, y, radius * c);
      normals.push((s - twist * c) / l, slope / l, (c + twist * s) / l);
      uv.push(3 * i / n, v);
      if (j && i) {
        const d = j * (n + 1) + i, a = d - n - 2;
        idx.push(a, a + 1, d - 1);
        if (j < rows) idx.push(a + 1, d, d - 1);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
