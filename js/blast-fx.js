import * as THREE from 'three';

// A shared, soft-edged density field. Different scales and rotations of this
// texture break up the outlines without a new shader or a network request.
let plume;
export function plumeTexture() {
  if (plume) return plume;
  const size = 96, data = new Uint8Array(size * size * 4);
  const noise = new Float32Array(size * size);
  let seed = 8917;
  for (let i = 0; i < noise.length; i++) {
    seed = Math.imul(1664525, seed) + 1013904223 | 0;
    noise[i] = seed / 4294967296;
  }
  function sample(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y), k = ix + iy * size;
    const a = x - ix, b = y - iy;
    return (1-b) * ((1-a)*noise[k] + a*noise[k+1])
      + b * ((1-a)*noise[k+size] + a*noise[k+size+1]);
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const r = Math.hypot(x - 47.5, y - 47.5) / 48;
    const n = sample(x/15,y/15) + .55*sample(x/7,y/7) + .32*sample(x/3,y/3) + .16*noise[x+y*size];
    const a = Math.min(1, Math.max(0, (1-r) * (1.45 + n) - .16 + .34*n));
    const i = 4 * (y*size+x);
    data[i] = data[i+1] = data[i+2] = 255;
    data[i+3] = 255 * a * Math.min(1, (1-r)*6);
  }
  plume = new THREE.DataTexture(data, size, size);
  plume.magFilter = plume.minFilter = THREE.LinearFilter;
  plume.needsUpdate = true;
  return plume;
}

// Sample by metres, including the last fraction of a step at the hit. Leave
// room in the shared pool for the impact even during continuous fire.
export function exhaust(dust, m, x, y, z) {
  if (!dust) return;
  const dx = x-m.x, dy = y-m.y, dz = z-m.z, len = Math.hypot(dx,dy,dz);
  if (!len) return;
  const gap = .72;
  let d = gap - m.trail;
  for (; d <= len; d += gap) {
    const u = d/len;
    dust.puff(m.x+dx*u, m.y+dy*u, m.z+dz*u, .89, 2.35, .63, .36, 0xede9df,
      Math.random()-.5, .45, Math.random()-.5, true);
  }
  m.trail = len + gap - d;
}

export function plumeBurst(dust, x, y, z, r, ground, vehicle=false) {
  if (!dust) return;
  // There is no masonry to pulverise in an airframe. The moving engine
  // fire supplies its own soot after the initial flash.
  if (vehicle) {
    for (let i=0;i<9;i++) {
      const a=i*2.4;
      dust.puff(x,y+.22*i,z,.8,4.6,1.3+Math.random(),.63,0x423e38,
        Math.sin(a)*3,1+Math.random()*2,Math.cos(a)*3);
    }
    return;
  }
  // Fast cool dust in front of the flash, then the darker buoyant core.
  for (let i = 0; i < 17; i++) {
    const a = i * 2.4, dx = Math.cos(a), dz = Math.sin(a);
    const s = 1 + Math.random()*2, speed = 4 + Math.random()*7;
    dust.puff(x+dx*s, y+Math.random()*4-2, z+dz*s, 1.15, r*1.6, 3.2+Math.random(),
      .88, i%3 ? 0xaf9985 : 0x62544b, dx*speed, Math.random()*4-1, dz*speed);
  }
  for (let i = 0; i < 10; i++) {
    dust.puff(x+Math.random()*3-1.5, y+i*.27, z+Math.random()*3-1.5,
      .95, 8+i*.65, 6+i*.21, .98, i%2 ? 0x241e1b : 0x484039,
      Math.random()*3-.95, .75+i*.24, Math.random()*2.2-1.1);
  }
  if (y-ground < r*1.5) for (let i = 0; i < 9; i++) {
    const a = i*2.4, dx = Math.cos(a), dz = Math.sin(a);
    dust.puff(x+dx*2, ground+.4, z+dz*2, 1, 10, 4.1, .77, 0xb8a693, dx*7, -.1, dz*7);
  }
}
