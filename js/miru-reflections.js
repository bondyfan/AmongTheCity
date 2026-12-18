import * as THREE from 'three';
import { CHUNK } from './config.js';
import { onMiru, MIRU_COORDS } from './miru.js';
import { miruLight, scans, renderDetail } from './miru-material.js';

// Two parallel elevation strips. Orthographic proxies of the loaded
// frontages keep the parallax of a planar reflection without another pass.
// Each pixel is 12.5 cm on the wall. The two sides share one sampler.
export const reflectionU = {
  uFrontage: { value: null },
  uFrontageMix: {
    get value() {
      return reflectionU.uFrontage.value ? miruLight.value : 0;
    },
  },
};
export const plasterU = {
  uPlaster: scans.render,
  uPlasterK: renderDetail,
};
const along = ([x, z]) => (x - 1204) * 0.9259 - (z + 547.45) * 0.3778;
let signature = '',
  lastCheck = -Infinity,
  ctx;
export function updateFrontages(world, now) {
  if (!miruLight.value || !world?.city?.chunkIndex || now - lastCheck < 1800) return;
  lastCheck = now;
  const seen = new Set(),
    facades = [],
    props = new Set();
  for (let i = Math.floor(1190 / CHUNK); i <= Math.floor(1470 / CHUNK); i++)
    for (let j = Math.floor(-680 / CHUNK); j <= Math.floor(-520 / CHUNK); j++) {
      const cell = world.city.chunkIndex.get(i + ',' + j);
      if (!cell) continue;
      for (const list of [cell.furniture, cell.trees]) {
        for (const f of list || []) if (onMiru(f.p[0][0], f.p[0][1])) props.add(f);
      }
      for (const b of cell.buildings) {
        if (seen.has(b) || !b.o?.length || world.interiors?.models?.get(b._id)?.damaged) continue;
        seen.add(b);
        for (let k = 0; k < b.o.length; k++) {
          const a = b.o[k],
            end = b.o[(k + 1) % b.o.length];
          if (
            !onMiru(a[0], a[1], 16) ||
            Math.abs(end[0] - a[0]) < 3 ||
            Math.abs(end[1] - a[1] + 0.408 * (end[0] - a[0])) > 3.5
          )
            continue;
          const s = along(a),
            t = along(end);
          facades.push({
            b,
            x: Math.min(s, t),
            w: Math.abs(t - s),
            side: a[1] + 547.45 + 0.408 * (a[0] - 1204) > 0,
          });
        }
      }
    }
  const id = props.size + '|' + facades.map((f) => f.x + '/' + f.w).join(',');
  if (signature === id) return;
  signature = id;
  contactShadows(props);
  if (!ctx) {
    const canvas = document.createElement('canvas');
    canvas.width = 2048;
    canvas.height = 512;
    ctx = canvas.getContext('2d');
    if (!ctx) {
      signature = '';
      return;
    }
    const tex = (reflectionU.uFrontage.value = new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
  }
  ctx.setTransform(8, 0, 0, -8, 0, 512);
  ctx.clearRect(0, 0, 256, 64);
  for (const { b, x, w, side } of facades) {
    const h = Math.min(30, b.h || 10),
      y = side ? 32 : 0;
    ctx.fillStyle = typeof b.c === 'string' ? b.c : '#bdafa0';
    ctx.fillRect(x, y, w, h);
    const floors = Math.max(1, b.lv || Math.round(h / 3)),
      bays = Math.max(1, Math.round(w / 2.7));
    const pitch = w / bays,
      dy = h / floors;
    for (let j = 0; j < floors; j++) {
      ctx.fillStyle = 'rgba(43,38,34,.5)';
      ctx.fillRect(x, y + (j + 1) * dy - 0.2, w, 0.17);
      for (let i = 0; i < bays; i++) {
        const u = x + i * pitch;
        ctx.fillStyle = (i + 3 * j) % 7 ? '#333b43' : '#858484';
        ctx.fillRect(
          u + (j ? 0.23 : 0.045) * pitch,
          y + j * dy + (j ? 0.25 : 0.05) * dy,
          pitch * (j ? 0.54 : 0.91),
          dy * (j ? 0.52 : 0.7),
        );
        ctx.fillStyle = '#867f77';
        ctx.fillRect(u + pitch * 0.5, y + j * dy + 0.22 * dy, 0.09, 0.55 * dy);
      }
    }
    ctx.fillStyle = '#49433e';
    ctx.fillRect(x, y + dy * 0.77, w, 0.44);
  }
  reflectionU.uFrontage.value.needsUpdate = true;
}

// A baked soft contact shadow under racks, benches and tree pits. The map
// covers the whole avenue and is regenerated only when its objects change.
function contactShadows(props) {
  let tex = scans.occlusion.value;
  if (!tex) {
    const canvas = document.createElement('canvas');
    canvas.width = 2048;
    canvas.height = 256;
    tex = scans.occlusion.value = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 4;
  }
  const g = tex.image.getContext('2d');
  if (!g) return;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = 'black';
  g.fillRect(0, 0, 2048, 256);
  for (const f of props) {
    const [x, z] = f.p[0];
    const y = (x - 1204) * 0.3778 + (z + 547.45) * 0.9259;
    const rx = f.k === 'bench' ? 1.67 : f.k === 'bikerack' ? 1.82 : f.k === 'recycling' ? 1.27 : 0.88;
    g.setTransform(rx * 8, 0, 0, -6, along(f.p[0]) * 8, 128 - y * 8);
    const gradient = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, '#fff');
    gradient.addColorStop(0.43, '#999');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gradient;
    g.fillRect(-1, -1, 2, 2);
    if (!f.k) {
      // Square cast iron grate on the surveyed tree pits.
      g.fillStyle = '#ff1d25';
      g.fillRect(-0.72, -0.8, 1.44, 1.6);
    }
  }
  tex.needsUpdate = true;
}

export const FRONTAGE = /* glsl */ `
  ${MIRU_COORDS}
  uniform sampler2D uFrontage;
  uniform float uFrontageMix;
  vec3 frontage(vec3 p, vec3 ray, vec3 sky, vec3 fallback) {
    vec2 st = miruST(p.xz);
    vec2 d = vec2(dot(ray.xz,vec2(.9259,-.3778)),dot(ray.xz,vec2(.3778,.9259)));
    float dist = (9.6-sign(d.y)*st.y)/max(.055,abs(d.y));
    float s = st.x + dist*d.x, h = p.y-219.96+ray.y*dist;
    float k = uFrontageMix * smoothstep(.06,.3,abs(d.y)) * (1.-smoothstep(54.,88.,dist));
    if (s < 1. || s>255. || dist < 0. || h>31.) return fallback;
    vec4 wall = texture2D(uFrontage,vec2(s/256.,(clamp(h,.01,31.) + step(0.,d.y)*32.)/64.));
    vec3 reflected = mix(sky, (wall.rgb*1.35+.018)*sky, wall.a);
    return mix(fallback,mix(.32*sky,reflected,smoothstep(-.25,.04,h)),k);
  }
`;
