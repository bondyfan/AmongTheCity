import * as THREE from 'three';
import { CHUNK } from './config.js';
import { survivingRoof } from './damage-cover.js';

// One local height map for the lamps, reflected skyline and precipitation.
// R and G store roof and underside relative to the same ground reference.
// Leave courtyards open and raised buildings open underneath.
const SIDE = 240, PX = 480;
const area = new THREE.Vector4(0, 0, 0, 0);
// The occupied cabin is a moving enclosure, too small for a texel of roof
// cover. Share its oriented box with the street light composite.
export const COVER = {
  uCover: { value: null }, uCoverArea: { value: area },
  uDrivenBeam: { value: new Float32Array(4) },
  uBeamSource: { value: new THREE.Vector3() },
  uCabinLocal: { value: new THREE.Matrix4() },
  uCabinBounds: { value: new THREE.Vector4(0,0,0,0) },
};
export const COVER_GLSL = /* glsl */`
  uniform sampler2D uCover;
  uniform vec4 uCoverArea;
  vec2 streetCover(vec2 p) {
    vec2 uv = (p - uCoverArea.xy) * uCoverArea.z;
    if (uCoverArea.z == 0. || max(abs(uv.x), abs(uv.y)) >= .5) return vec2(-1e4);
    vec2 h = texture2D(uCover, uv + .5).rg;
    return h.r == 0. ? vec2(-1e4) : h * 255. + uCoverArea.w;
  }
`;

let ctx, refresh = 0, lastDamage;
const seen = new Set(), blocks = [];
function ring(points) {
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.closePath();
}

export function updateCover(world, eye, now) {
  const x = Math.round(eye.x / 16) * 16, z = Math.round(eye.z / 16) * 16;
  const damage = world.interiors?.damageVersion;
  if (area.x === x && area.y === z && now < refresh && damage === lastDamage) return;
  if (!ctx) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = PX;
    ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;
    const texture = COVER.uCover.value = new THREE.CanvasTexture(canvas);
    texture.flipY = texture.generateMipmaps = false;
    texture.magFilter = texture.minFilter = THREE.NearestFilter;
  }
  refresh = now + 2400;
  lastDamage = damage;
  const base = Math.round(world.terrain.heightAt(x, z) ?? eye.y) - 72;
  area.set(x, z, 1 / SIDE, base);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, PX, PX);
  ctx.setTransform(PX / SIDE, 0, 0, PX / SIDE, PX / 2 - x * PX / SIDE, PX / 2 - z * PX / SIDE);
  const x0 = Math.floor((x - SIDE / 2) / CHUNK), z0 = Math.floor((z - SIDE / 2) / CHUNK);
  for (let i = 0; i <= 2; i++) for (let j = 0; j <= 2; j++) {
    const cell = world.city.chunkIndex.get((x0 + i) + ',' + (z0 + j));
    if (!cell) continue;
    for (const b of cell.buildings) {
      if (seen.has(b) || !b.o?.length) continue;
      seen.add(b);
      blocks.push(b);
    }
  }
  blocks.sort((a, b) => a.h - b.h);
  for (const b of blocks) {
    const ground = world._base(b) - base;
    ctx.fillStyle = 'rgb(' + Math.round(ground + b.h) + ',' + Math.round(ground + (b.y || 0)) + ',0)';
    const model = world.interiors?.models?.get(b._id);
    if (model?.damaged) {
      ctx.fill(survivingRoof(model));
      continue;
    }
    ctx.beginPath();
    ring(b.o);
    for (const hole of b.i ?? []) if (hole.length) ring(hole);
    ctx.fill('evenodd');
  }
  blocks.length = 0;
  seen.clear();
  COVER.uCover.value.needsUpdate = true;
}
