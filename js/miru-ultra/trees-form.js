import * as THREE from 'three';

const V = THREE.Vector3;
const tau = Math.PI * 2;
export const radial = (a, r, y) => new V(Math.cos(a) * r, y, Math.sin(a) * r);

export function stream(seed) {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}

export class Surface {
  pos = [];
  uv = [];
  col = [];
  norm = [];
  index = [];
  point(p, n, u, v, r, g, b) {
    this.pos.push(p.x, p.y, p.z);
    this.norm.push(n.x, n.y, n.z);
    this.col.push(r, g, b);
    this.uv.push(u, v);
  }
  finish() {
    const geo = new THREE.BufferGeometry();
    for (const [k, v] of Object.entries({ position: this.pos, normal: this.norm, color: this.col, uv: this.uv }))
      geo.setAttribute(k, new THREE.Float32BufferAttribute(v, k === 'uv' ? 2 : 3));
    geo.setIndex(this.index);
    geo.computeBoundingSphere();
    geo.boundingSphere.radius += 0.1;
    return geo;
  }
}

// Parallel transport keeps the grain running along a bending limb. At the
// collar, the raised ribs line up with the individual surface roots.
function limb(mesh, path, radii, sides, rand, roots) {
  const x = new V(1, 0, 0),
    z = new V(),
    t = new V(),
    r = new V(),
    p = new V();
  const phase = rand() * tau,
    repeat = Math.max(1, Math.round((tau * radii[0]) / 0.5));
  let v = rand();
  for (let j = 0; j < path.length; j++) {
    const lo = Math.max(0, j - 1),
      hi = Math.min(path.length - 1, j + 1);
    t.subVectors(path[hi], path[lo]);
    const slope = (radii[lo] - radii[hi]) / t.length();
    t.normalize();
    if (Math.abs(t.dot(x)) > 0.96) {
      if (Math.abs(t.y) < 0.9) x.set(0, 1, 0);
      else x.set(0, 0, 1);
    }
    z.crossVectors(x, t).normalize();
    x.crossVectors(t, z);
    if (j) v += path[j].distanceTo(path[j - 1]) * (sides < 9 ? 2.4 : 0.77);
    for (let i = 0; i <= sides; i++) {
      const o = mesh.pos.length / 3,
        a = (tau * i) / sides;
      const profile =
        0.034 * Math.cos(a * 5 + phase + v) +
        0.025 * Math.sin(a * 9 + phase - v * 0.7) +
        0.014 * Math.cos(a * 15 + v * 3);
      let rib = 0;
      if (roots && path[j].y < 0.8) {
        for (const { angle, size } of roots) {
          const d = Math.cos(a - angle + path[j].y * 0.39);
          rib += size * Math.exp((d - 1) * 32 - 5 * Math.max(0, path[j].y));
        }
      }
      r.copy(x).multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a));
      p.copy(path[j]).addScaledVector(r, radii[j] * (1 + profile + rib));
      r.addScaledVector(t, slope).normalize();
      // The underside of a fork and the cleft where it enters its parent
      // see less sky than the outer lip.
      const foot = 0.21 + 0.79 * THREE.MathUtils.smoothstep(p.y, 0.015, 0.35);
      const collar = !roots && j < 2 ? 0.78 - 0.22 * r.y : 1;
      const light = foot * collar * (1 + profile * 2.5 + rib * 0.35);
      mesh.point(
        p,
        r,
        (i / sides) * repeat + phase + 0.023 * Math.sin(4 * v),
        v,
        0.208 * light,
        0.175 * light,
        0.14 * light,
      );
      if (i < sides && j) mesh.index.push(o - sides - 1, o, o - sides, o - sides, o, o + 1);
    }
  }
}

// Branch centres, measured in metres above the grate. Draw each lateral
// from a ring of the parent. Successive forks retain some of the parent's
// bearing, so the foliage follows the scaffold rather than a crown envelope.
export function linden(seed) {
  const rand = stream(seed);
  const wood = new Surface(), buds = [];
  const vary = (range) => (rand() - 0.5) * 2 * range;
  const roots = Array.from({ length: 7 }, (_, i) => ({
    angle: ((i + rand() * 0.45) * tau) / 7,
    size: 0.24 + rand() * 0.37,
  }));
  const lean = rand() * tau, extension = 1 + vary(0.09);
  const trunk = [-0.24, -0.03, 0.065, 0.18, 0.34, 0.62, 1.05, 1.39, 1.73, 1.99, 2.29, 2.55,
    2.93, 3.24, 3.56, 3.85, 4.12, 4.43, 4.71].map((h, i) => {
    const lift = Math.max(0, h - 2);
    const y = h + lift * (extension - 1) + (i >= 8 ? vary(0.072) : 0);
    const bend = radial(lean + 0.67 * y, 0.021 * y + 0.06 * lift, y);
    return bend.add(radial(i * 2.4, i < 8 ? 0.006 : 0.023 + 0.014 * lift, 0));
  });
  limb(wood, trunk, [
    0.2, 0.187, 0.169, 0.153, 0.144, 0.138, 0.133, 0.127, 0.138, 0.116, 0.101, 0.089,
    0.082, 0.067, 0.056, 0.045, 0.033, 0.023, 0.012,
  ], 28, rand, roots);
  for (const { angle: a, size } of roots) {
    limb(wood, [
      radial(a - 0.15, 0.086, 0.32),
      radial(a - 0.05, 0.13, 0.16),
      radial(a, 0.172, 0.065),
      radial(a + 0.07, 0.192 + size * 0.091, 0.027),
      radial(a + 0.18, 0.265 + size * 0.058, -0.041),
    ], [0.048, 0.06, 0.05, 0.035, 0.013], 10, rand);
  }

  const step = (p, angle, reach, rise) => p.clone().add(radial(angle, reach, rise));

  // Short, alternating side buds along the last two orders of branching.
  function twig(p, a, up, size) {
    const mid = step(p, a, size * 0.47, up * 0.54);
    const tip = step(mid, a + vary(0.51), size * 0.55, up * 0.46 + vary(0.051));
    limb(wood, [p, mid, tip], [0.006, 0.0038, 0.0007], 3, rand);
    buds.push({ p: tip, d: tip.clone().sub(mid).normalize() });
    if (rand() < 0.51) {
      const lateral = step(mid, a + (rand() < 0.5 ? 1 : -1) * 1.08, 0.112, up * 0.33 + vary(0.063));
      limb(wood, [mid, lateral], [0.003, 0.0005], 3, rand);
      buds.push({ p: lateral, d: lateral.clone().sub(mid).normalize() });
    }
  }

  function fork(p, a, up, width, sign) {
    const bend = step(p, a, 0.14 + vary(0.045), up * 0.55);
    const end = step(bend, a + sign * 0.36, 0.124 + vary(0.053), up * 0.45 + vary(0.05));
    limb(wood, [p, bend, end], [width, width * 0.63, 0.0033], 4, rand);
    twig(bend, a - sign * (0.97 + vary(0.43)), up * 0.54 + vary(0.12), 0.16 + vary(0.062));
    twig(end, a + sign * (0.89 + vary(0.43)), up * 0.5 + vary(0.1), 0.17 + vary(0.08));
    twig(end, a + vary(0.41), up * 0.65 + vary(0.09), 0.2 + vary(0.075));
  }

  function branch(p, a, rise, length, width, side) {
    const joint = step(p, a, length * 0.38, rise * 0.36);
    const elbow = step(joint, a + side * 0.29, length * 0.3, rise * 0.36 + vary(0.058));
    const end = step(elbow, a + vary(0.41), length * 0.32, rise * 0.28);
    width = Math.max(0.01, width);
    limb(wood, [p, joint, elbow, end], [width, width * 0.7, width * 0.53, Math.min(0.007, width * 0.37)], 6, rand);
    const up = rise * 0.57;
    fork(joint, a - side * 1.24, up + vary(0.14), 0.011, -side);
    fork(elbow, a + side * 1.09, up + vary(0.16), 0.009, side);
    fork(end, a - side * 0.55, up + vary(0.15), 0.008, -side);
    if (rand() < 0.82) fork(end, a + side * 0.45, up + vary(0.15), 0.007, side);
  }

  for (let i = 0; i < 11; i++) {
    const start = trunk[i + 8], top = i / 10;
    const a = -1.57 + i * (2.4 + vary(0.05)) + vary(0.17);
    const turn = vary(0.52);
    // A side with more sky develops longer, lower scaffolds.
    const freeSide = Math.max(0, Math.sin(a));
    const reach = (1.07 + 0.21 * freeSide + vary(0.22)) * (1 - 0.84 * top ** 3);
    const rise = (1.225 + vary(0.17)) * (1 - 0.76 * top ** 3);
    const thick = [0.082, 0.069, 0.061, 0.055, 0.049, 0.046, 0.042, 0.036, 0.03, 0.024, 0.015][i];
    // Flare at the junction, then rise at a changing angle. The four
    // daughter limbs leave different rings, including the last fork.
    const neck = step(start, a, reach * 0.08, rise * 0.115);
    const heel = step(neck, a + turn * 0.44, reach * 0.09, rise * 0.089);
    const lower = step(heel, a + turn, reach * 0.255, rise * 0.217 + vary(0.069));
    const upper = step(lower, a + turn * 1.36, reach * 0.225, rise * 0.23 + vary(0.08));
    const knee = step(upper, a + turn + vary(0.33), reach * 0.17, rise * 0.19);
    const end = step(knee, a + turn * 0.3, reach * 0.15, rise * 0.154);
    const path = [start, neck, heel, lower, upper, knee, end];
    limb(wood, path, [1.47, 1.31, 1.01, 0.75, 0.56, 0.39, 0.21].map(k => k * thick), i < 5 ? 12 : 7, rand);
    const sign = rand() < 0.5 ? 1 : -1;
    const spread = 1 - 0.37 * top ** 2;
    const pitch = 0.305 + vary(0.124);
    for (let j = 0; j < 5; j++) {
      if (j === 0 && (i > 8 || rand() < 0.19)) continue;
      const side = j % 2 ? -sign : sign;
      const az = a + turn + side * (1.46 - 0.278 * j + vary(0.21));
      const length = (0.49 + vary(0.165)) * spread;
      const lift = pitch + vary(0.197) + (j === 4 ? 0.17 : 0);
      const width = Math.min(0.012 + thick * (0.34 - j * 0.059), thick * (0.72 - j * 0.108));
      branch(path[Math.min(j + 3, 6)], az, lift, length, width, side);
    }
  }
  return { wood: wood.finish(), buds };
}
