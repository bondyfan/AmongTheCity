import * as THREE from 'three';
import { CHUNK } from '../config.js';
import { stream } from './trees-form.js';

// Only surveyed tree pits receive the square contact mask in miru-reflections.
// The little iron bevels must coincide with the bars in the street material
// even when the centre of a tree falls between two of them.
export function pit(world, node, seed, material) {
  const { x, z } = node.position;
  const cell = world.city?.chunkIndex?.get(Math.floor(x / CHUNK) + ',' + Math.floor(z / CHUNK));
  if (!cell?.trees?.some((f) => Math.hypot(f.p[0][0] - x, f.p[0][1] - z) < 0.12)) return null;
  const rand = stream(seed + 284),
    pos = [],
    colors = [],
    c = new THREE.Color();
  const along = (x - 1204) * 0.9259 - (z + 547.45) * 0.3778;
  const grade = world.terrain.heightAt(x, z);
  function point(u, v, h) {
    const dx = 0.9259 * u + 0.3778 * v,
      dz = -0.3778 * u + 0.9259 * v;
    return [dx, world.terrain.heightAt(x + dx, z + dz) - grade + h, dz];
  }
  function triangle(a, b, d, hex, k = 1) {
    pos.push(...a, ...b, ...d);
    c.setHex(hex).multiplyScalar(k);
    for (let i = 0; i < 3; i++) colors.push(c.r, c.g, c.b);
  }
  function strip(u1, v1, u2, v2, height, width) {
    const l = Math.hypot(u2 - u1, v2 - v1);
    const dx = ((v1 - v2) * width) / l,
      dz = ((u2 - u1) * width) / l;
    const a = point(u1, v1, height),
      b = point(u2, v2, height);
    for (const s of [-1, 1]) {
      const d = point(u1 + s * dx, v1 + s * dz, 0.002),
        e = point(u2 + s * dx, v2 + s * dz, 0.002);
      const hex = s < 0 ? 0x756854 : 0x433e38;
      triangle(a, b, d, hex);
      triangle(d, b, e, hex);
    }
  }
  for (let i = Math.floor((along - 0.585) * 14); i < (along + 0.585) * 14; i++) {
    const u = (i + 0.5) / 14 - along;
    if (Math.abs(u) > 0.592) continue;
    const gap = Math.sqrt(Math.max(0, 0.296 ** 2 - u * u));
    for (const sign of [-1, 1]) strip(u, sign * gap, u, sign * 0.564, 0.012, 0.013);
  }
  for (const s of [-1, 1]) {
    strip(0.609 * s, -0.584, 0.609 * s, 0.584, 0.01, 0.018);
    strip(-0.608, 0.58 * s, 0.608, 0.58 * s, 0.01, 0.018);
  }

  // An uneven soil collar and fragments of bark caught in the slots.
  const polar = (a, r, h) => point(Math.cos(a) * r, Math.sin(a) * r, h);
  const center = point(0, 0, 0.053);
  for (let i = 0; i < 48; i++) {
    const a = (i * Math.PI) / 24,
      b = ((i + 1) * Math.PI) / 24;
    triangle(center, polar(a, 0.298, 0.003), polar(b, 0.298, 0.003), 0x36291c, 0.6 + rand() * 0.63);
    strip(Math.cos(a) * 0.299, Math.sin(a) * 0.299, Math.cos(b) * 0.299, Math.sin(b) * 0.299, 0.013, 0.014);
  }
  for (let i = 0; i < 170; i++) {
    const a = rand() * 6.28,
      r = 0.19 + rand() ** 1.8 * 0.3,
      size = 0.006 + 0.024 * rand();
    const h = 0.012 + 0.02 * rand();
    const hex = rand() > 0.54 ? 0x916437 : 0x53432f;
    triangle(
      polar(a, r, h + size * 0.58),
      polar(a + 0.05, r + size, h),
      polar(a - 0.053, r - size, h),
      hex,
      rand() + 0.41,
    );
  }
  const baseCount = pos.length / 3;
  // A folded blade rests on its midrib. Some are snagged next to the root,
  // others have blown against the outside edge of the frame.
  for (let i = 0; i < 64; i++) {
    const a = rand() * 6.28,
      r = 0.25 + rand() ** 2 * 0.59,
      angle = rand() * 6.28;
    const u = Math.cos(a) * r,
      v = Math.sin(a) * r,
      length = 0.038 + rand() * 0.061;
    const dx = Math.cos(angle) * length,
      dz = Math.sin(angle) * length;
    const h = r < 0.3 ? 0.022 : Math.max(Math.abs(u), Math.abs(v)) > 0.65 ? 0.003 : 0.013;
    const p = (s, w, k) => point(u + dx * s - dz * w, v + dz * s + dx * w, h + k * length);
    const hex = [0xbf893d, 0xcfa94c, 0x966134, 0x866130, 0x947d37][Math.floor(rand() * 5)];
    for (const sign of [-1, 1]) {
      const left = p(0.16, 0.27 * sign, 0.14),
        right = p(0.61, 0.32 * sign, 0.1);
      const shade = sign < 0 ? 0.69 : 1.04;
      triangle(p(0, 0, 0), left, p(0.54, 0, 0.047), hex, shade);
      triangle(left, right, p(0.54, 0, 0.047), hex, shade * 0.82);
      triangle(right, p(1, 0, 0.07), p(0.54, 0, 0.047), hex, shade * 1.12);
    }
    triangle(p(0, -0.029, 0.025), p(-0.34, 0, 0.06), p(0.14, 0.02, 0.025), 0xa67532);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'grate';
  mesh.receiveShadow = true;
  node.add(mesh);
  return {
    update(climate) {
      mesh.visible = climate.snow < 0.56;
      geo.setDrawRange(0, baseCount + 21 * (climate.bare ? 0 : 16 + Math.round(48 * climate.autumn)));
    },
    dispose() {
      geo.dispose();
    },
  };
}
