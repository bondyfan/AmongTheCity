// ---- landmarks-gothic.js: pieces the Prague old town is made of ----
// WORKER SAFE. The Old Town of Prague is a town of Gothic towers: the Town
// Hall, the two spires of Týn, the Powder Tower and the two bridge towers all
// end the same way, a steep dark slate helmet over a gallery, with a little
// needle turret at every corner of it. Here are that helmet, and figures both in
// relief and in the round. Prague’s two dials live in orloj-dials.js.

import { K } from './landmarkskit.js';
import { GOLD } from './landmarks-parts.js';
import { TYN_SLATE, tynHelmet, tynNeedle } from './landmarks-tyn-spires.js';

export const SLATE = 0x3a3d43, SLATE_DK = 0x2c2f34, SANDSTONE = 0xa29379, SANDSTONE_DK = 0x7d715f,
  BRONZE = 0x3d4a3f, LEAD = 0x5b6066;

/** A slate needle on an eight-sided turret (the corner turrets of a gallery). */
export function slateNeedle(kit, x, z, y0, shaft, r, tip, hex = SLATE, ball = true) {
  if (hex === TYN_SLATE && ball) return tynNeedle(kit, x, z, y0, shaft, r, tip);
  kit.set(hex, K.slate);
  kit.lathe(x, z, [[r, y0], [r, y0 + shaft], [r * 1.25, y0 + shaft + 0.15], [r * 0.18, tip - 0.4], [0, tip]], 8, Math.PI / 8);
  if (!ball) return;
  kit.set(GOLD, K.metal);
  kit.lathe(x, z, [[0, tip - 0.2], [Math.max(0.12, r * 0.2), tip + 0.05], [0, tip + 0.35]], 6);
}

/**
 * The Gothic tower helmet of the old town, over a square shaft in frame F
 * (half sizes hu, hv about local (u, v)): a gallery slab on a corbel course at
 * yG with a pierced parapet, a turret at each corner, and a steep pyramid from
 * yR to the tip with a lantern of a spire and a gilt knob.
 * o: { over, turretR, turretTop, rise (pyramid top, below tip), tip, roofHex,
 *      stone, parapet (true), lucarnes (count of little dormers per side) }
 */
export function gothicHelmet(kit, F, u, v, hu, hv, yG, yR, o = {}) {
  const S = F.sub(u, v);
  const over = o.over ?? 0.7, stone = o.stone ?? SANDSTONE, roof = o.roofHex ?? SLATE;
  const gu = hu + over, gv = hv + over;
  // the corbel course and the walk
  kit.set(stone, K.stone);
  S.box(-gu + 0.25, gu - 0.25, -gv + 0.25, gv - 0.25, yG - 0.9, yG - 0.35, null, false, true);
  S.box(-gu, gu, -gv, gv, yG - 0.35, yG, null, true, true);
  if (o.parapet !== false) {
    // a parapet pierced with little pointed openings, on all four sides
    const pr = { pitch: 0.9, inset: 0.35, rows: [{ y: 0.2, h: 0.6, w: 0.45, arch: 2, open: true }] };
    const PH = 1.05;
    S.box(-gu, gu, gv - 0.18, gv, yG, yG + PH, { f: pr, b: true, l: true, r: true }, true);
    S.box(-gu, gu, -gv, -gv + 0.18, yG, yG + PH, { b: pr, f: true, l: true, r: true }, true);
    S.box(-gu, -gu + 0.18, -gv + 0.18, gv - 0.18, yG, yG + PH, { l: pr, f: false, b: false, r: true }, true);
    S.box(gu - 0.18, gu, -gv + 0.18, gv - 0.18, yG, yG + PH, { r: pr, f: false, b: false, l: true }, true);
  }
  // the shaft goes on behind the walk to the eaves, with a door each side
  kit.set(stone, K.stone);
  const door = { cols: 1, rows: [{ y: 0.1, h: 2.0, w: 0.9, arch: 2, hex: 0x221a14, kind: K.wood }] };
  S.box(-hu + 0.15, hu - 0.15, -hv + 0.15, hv - 0.15, yG, yR, { f: door, b: door, l: door, r: door }, false);
  if (roof === TYN_SLATE) return tynHelmet(kit, S, hu, hv, yG, yR, o);
  // the helmet: a little eave, then the steep pyramid
  kit.set(roof, K.slate);
  const eu = hu + 0.25, ev = hv + 0.25, top = o.rise ?? yR + (hu + hv) * 2.1;
  S.pyramid(-eu, eu, -ev, ev, yR, top, 0.08);
  // little dormers on the slope, one tier
  const n = o.lucarnes ?? 1;
  if (n > 0) {
    const yd = yR + (top - yR) * 0.22, sh = 1.0;
    for (const [side, turn] of [['f', 0], ['b', Math.PI], ['l', -Math.PI / 2], ['r', Math.PI / 2]]) {
      const half = side === 'f' || side === 'b' ? eu : ev, far = side === 'f' || side === 'b' ? ev : eu;
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0 : (i / (n - 1) - 0.5) * half;
        // inset along the slope to where the roof stands at yd
        const d = far * (1 - (yd - yR) / (top - yR) * 0.92) - 0.15;
        const D = S.sub(0, 0, 0, turn);
        kit.set(roof, K.slate);
        D.box(t - 0.42, t + 0.42, d - 0.9, d + 0.05, yd, yd + sh, { f: { cols: 1, rows: [{ y: 0.12, h: 0.7, w: 0.5, arch: 2, hex: 0x2a2d30, glow: 0.2 }] } }, false);
        D.roof(t - 0.48, t + 0.48, d - 0.9, d + 0.1, yd + sh, yd + sh + 0.7, { alongV: true, over: 0.05 });
      }
    }
  }
  // the spire on the top and its knob
  const [cx, cz] = S.xz(0, 0);
  kit.set(roof, K.slate);
  const tip = o.tip ?? top + 3;
  const rr = Math.min(hu, hv) * 0.16;
  kit.lathe(cx, cz, [[rr, top - 0.5], [rr * 0.55, tip - 0.6], [0, tip]], 8, Math.PI / 8);
  kit.set(GOLD, K.metal);
  kit.lathe(cx, cz, [[0, tip - 0.55], [rr * 0.85 + 0.12, tip - 0.25], [0, tip + 0.15]], 8);
  // the four corner turrets of the gallery
  const tr = o.turretR ?? 0.75, tt = o.turretTop ?? yR + (top - yR) * 0.45;
  for (const su of [-1, 1]) for (const sv of [-1, 1]) {
    const [x, z] = S.xz(su * (gu - tr * 0.75), sv * (gv - tr * 0.75));
    kit.set(stone, K.stone);
    kit.lathe(x, z, [[tr * 0.35, yG - 1.6], [tr, yG - 0.35]], 8, Math.PI / 8);   // corbel
    slateNeedle(kit, x, z, yG - 0.35, (tt - yG) * 0.32, tr, tt, roof);
  }
  return tip;
}

/** The outline of a standing figure in relief, an [u, y] polygon (feet at y0). */
export function figureOutline(uc, y0, h, arms = 0) {
  const s = h / 1.8, w = 0.27 * s;
  const a = arms * s;
  return [[uc - w * 1.2, y0], [uc + w * 1.2, y0], [uc + w * 0.95, y0 + 0.9 * s], [uc + w + a * 0.4, y0 + 1.25 * s],
    [uc + w * 0.9 + a, y0 + 1.45 * s], [uc + w * 0.55, y0 + 1.5 * s], [uc + w * 0.3, y0 + 1.53 * s],
    [uc + w * 0.42, y0 + 1.68 * s], [uc, y0 + 1.8 * s], [uc - w * 0.42, y0 + 1.68 * s], [uc - w * 0.3, y0 + 1.53 * s],
    [uc - w * 0.55, y0 + 1.5 * s], [uc - w * 0.9, y0 + 1.45 * s], [uc - w, y0 + 1.25 * s], [uc - w * 0.95, y0 + 0.9 * s]];
}

/**
 * A figure in the round: a robed saint, a soldier, the Virgin on her column.
 * A six-sided robe, shoulders, a head, and (when `halo`) a gilt ring of stars.
 * h is the figure's height; the plinth is the caller's.
 */
export function figure(kit, x, z, y, h, hex = 0x4a443b, kind = K.stone, phase = 0) {
  const s = h / 1.8;
  kit.set(hex, kind);
  kit.lathe(x, z, [[0.36 * s, y], [0.34 * s, y + 0.25 * s], [0.25 * s, y + 0.95 * s], [0.27 * s, y + 1.3 * s],
    [0.24 * s, y + 1.44 * s], [0.1 * s, y + 1.52 * s]], 6, phase);
  kit.lathe(x, z, [[0, y + 1.5 * s], [0.12 * s, y + 1.56 * s], [0.13 * s, y + 1.68 * s], [0.08 * s, y + 1.78 * s], [0, y + 1.8 * s]], 6, phase);
}
