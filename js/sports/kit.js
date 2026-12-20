// Local coordinates [along, height, across]. Geometry goes into the chunk's
// shared street buffer. Each rigid object has a common datum, with its feet
// sunk into the slope. Ground paint follows the draped surface instead.
import { worldPoint } from './plan.js';

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
  const len = Math.hypot(...a) || 1;
  return a.map((v) => v / len);
};
export const white = 0xfff9e6,
  steel = 0x516471,
  dark = 0x283440,
  line = 0xfffef3;

export function makeKit(sink, b, ground, hexRGB, solids) {
  const yAt = (u, v) => ground?.heightAt(...worldPoint(b, u, v)) ?? 0;
  let base = 0;
  const anchor = (u, v) => {
    base = yAt(u, v) + 0.08;
  };
  const vertex = ([u, h, v]) => {
    const [x, z] = worldPoint(b, u, v);
    return [x, h + base, z];
  };
  const quad = (p, q, r, s, c) => sink.quad(...vertex(p), ...vertex(q), ...vertex(r), ...vertex(s), ...hexRGB(c));
  // A rectangular beam with the cross section following its axis. When
  // horizontal the second dimension is vertical.
  function beam(p, q, w, c, h = w) {
    const axis = unit(add(q, p, -1));
    const a = unit(cross(axis, Math.abs(axis[1]) > 0.999 ? [1, 0, 0] : [0, 1, 0])),
      d = cross(axis, a);
    const ends = (t) =>
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([i, j]) => add(add(t, a, (i * w) / 2), d, (j * h) / 2));
    const m = ends(p),
      n = ends(q);
    quad(m[3], m[2], m[1], m[0], c);
    quad(...n, c);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      quad(m[i], m[j], n[j], n[i], c);
    }
  }
  const box = (u, h, v, l, t, w, c) => beam([u - l / 2, h, v], [u + l / 2, h, v], w, c, t);
  // Double-sided strand. Offset lies in the net plane.
  function cord(p, q, offset, c) {
    const a = add(p, offset, -0.5),
      d = add(p, offset, 0.5),
      b = add(q, offset, -0.5),
      e = add(q, offset, 0.5);
    quad(a, b, e, d, c);
    quad(d, e, b, a, c);
  }
  function solid(u, v, r, height) {
    const [x, z] = worldPoint(b, u, v);
    solids.push(x, z, r, base, height);
  }
  function post(u, v, t, w, c) {
    beam([u, yAt(u, v) - base - 0.12, v], [u, t, v], w, c);
    solid(u, v, Math.max(0.09, w * 0.62), t);
  }
  const onFloor = (u, v, h) => {
    const [x, z] = worldPoint(b, u, v);
    return [x, yAt(u, v) + h, z];
  };
  function stroke(u, v, x, z, w = 0.11, c = line, h = 0.129) {
    const len = Math.hypot(x - u, z - v);
    if (len < 0.001) return;
    const steps = Math.ceil(len / 2.5),
      du = ((v - z) * w) / (len * 2),
      dv = ((x - u) * w) / (len * 2);
    const rgb = hexRGB(c);
    // On a steep bank the ground triangles and the line follow different
    // chords. Allow for that error only at steep edges of the terrain.
    let prev, pair;
    for (let i = 0; i <= steps; i++) {
      const t = u + ((x - u) * i) / steps,
        k = v + ((z - v) * i) / steps;
      const p = onFloor(t - du, k - dv, h),
        q = onFloor(t + du, k + dv, h);
      if (pair) {
        const rise = Math.abs(p[1] - pair.y);
        const lift = Math.min(0.11, Math.max(0, rise - 0.1) * 0.14);
        if (lift > pair.lift) {
          pair.p[1] = pair.y + lift;
          pair.q[1] += lift - pair.lift;
        }
        if (prev) sink.quad(...prev.p, ...prev.q, ...pair.q, ...pair.p, ...rgb);
        prev = pair;
        pair = { p, q, y: p[1], lift };
        p[1] += lift;
        q[1] += lift;
      } else pair = { p, q, y: p[1], lift: 0 };
    }
    sink.quad(...prev.p, ...prev.q, ...pair.q, ...pair.p, ...rgb);
  }
  function arc(u, v, r, start = 0, end = Math.PI * 2, w = 0.11, c = line) {
    const n = Math.max(8, Math.ceil((end - start) * Math.sqrt(r) * 3.2));
    let x = u + r * Math.cos(start),
      z = v + r * Math.sin(start);
    for (let i = 1; i <= n; i++) {
      const a = start + ((end - start) * i) / n,
        p = u + r * Math.cos(a),
        q = v + r * Math.sin(a);
      stroke(x, z, p, q, w, c);
      x = p;
      z = q;
    }
  }
  function rect(a, d, w, c) {
    for (const s of [-1, 1]) {
      stroke(-a, s * d, a, s * d, w, c);
      stroke(s * a, -d, s * a, d, w, c);
    }
  }
  return { anchor, beam, box, cord, post, solid, stroke, arc, rect, yAt, quad };
}
