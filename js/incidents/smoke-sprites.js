import * as T from 'three';
import { plumeTexture } from '../blast-fx.js';

// A hot sliver with a soft halo. The long axis follows the ember's velocity.
function emberMap() {
  const size = 48, data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = (i + .5) / size - .5, y = (j + .5) / size - .5;
    const core = Math.exp(-245 * x*x - 26 * (y-.09)**2);
    const halo = Math.exp(-35 * x*x - 17 * y*y);
    const at = (j * size + i) * 4;
    data[at] = 255;
    data[at+1] = 90 + 165 * core;
    data[at+2] = 255 * core;
    data[at+3] = 255 * Math.min(1, core + .22 * halo);
  }
  const map = new T.DataTexture(data, size, size);
  map.magFilter = map.minFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}

// SceneDraws.clouds reads these three attributes directly, culls each puff
// and faces the quad to the current camera. Only the unit quad is static.
export function smokeBatch(limit, sparks = false) {
  const map = sparks ? emberMap() : plumeTexture();
  const material = new T.ShaderMaterial({
    uniforms: { map: { value: map } }, transparent: true, depthWrite: false,
    blending: sparks ? T.AdditiveBlending : T.NormalBlending,
  });
  const geometry = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1, 1));
  for (const [name, size] of [['iPos',4], ['iCol',4], ['iRot',2]]) {
    geometry.setAttribute(name, new T.InstancedBufferAttribute(new Float32Array(limit*size), size));
  }
  const mesh = new T.Mesh(geometry, material);
  mesh.name = sparks ? 'Fire embers' : 'Fire smoke and steam';
  mesh.renderOrder = sparks ? 1 : 0;
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  mesh.visible = false;
  geometry.instanceCount = 0;
  const { iPos, iCol, iRot } = geometry.attributes;
  const live = [], free = [];

  function take() {
    if (live.length >= limit) return null;
    const p = free.pop() ?? {};
    live.push(p);
    return p;
  }

  function expire(i) {
    free.push(live[i]);
    live[i] = live[live.length-1];
    live.pop();
  }

  function flush() {
    if (!sparks) live.sort(farFirst);
    for (let i = 0; i < live.length; i++) {
      const p = live[i];
      iPos.setXYZW(i, p.x, p.y, p.z, p.size);
      iCol.setXYZW(i, p.r, p.g, p.b, p.alpha);
      iRot.setXY(i, Math.cos(p.angle), Math.sin(p.angle));
    }
    geometry.instanceCount = live.length;
    mesh.visible = live.length > 0;
  }

  function reset() {
    while (live.length) expire(live.length-1);
    flush();
    mesh.removeFromParent();
  }

  function dispose() {
    reset();
    geometry.dispose();
    material.dispose();
    if (sparks) map.dispose(); // plumeTexture also belongs to Dust and Weapons.
  }
  return { mesh, live, take, expire, flush, reset, dispose };
}

const farFirst = (a, b) => b.depth - a.depth;
