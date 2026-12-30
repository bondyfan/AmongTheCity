import * as THREE from 'three';
import { lampDirectPatch } from './lampmap.js';

// One cross section in tyre half-widths. A compressed bed, dark shoulders,
// tipped snow at the lips and an irregular feather back onto the ground.
// [lateral offset, ridge height, shading, normal tilt, opacity]
const PROFILE = [
  [-1.85, 0, .74, -.14, 0], [-1.24, 1, 1.12, -.46, .92],
  [-.96, .31, .48, .85, .96], [-.81, 0, .21, .22, .94],
  [-.48, 0, .37, 0, .83], [.48, 0, .37, 0, .83],
  [.81, 0, .21, -.22, .94], [.96, .31, .48, -.85, .96],
  [1.24, 1, 1.12, .46, .92], [1.85, 0, .74, .14, 0],
];
// A narrow knobby tyre pushes a small lip into powder, with an inner
// shadow and a softer floor where individual lugs press into the snow.
const MOTO = [
  [-1.85, 0, .87, -.08, 0], [-1.25, 1, 1.15, -.49, .72],
  [-.96, .29, .72, .68, .69], [-.78, .02, .44, .33, .71],
  [-.46, 0, .63, .04, .74], [.46, 0, .63, -.04, .74],
  [.78, .02, .44, -.33, .71], [.96, .29, .72, -.68, .69],
  [1.25, 1, 1.15, .49, .72], [1.85, 0, .87, .08, 0],
];
const CAP = 2048, N = PROFILE.length, STRIDE = 13, ROW = STRIDE * N;
const FADE = 150;
export const rutFade = `1. - smoothstep(${FADE - 35}., ${FADE}., uRutTime - laid)`;

// V-shaped tread blocks, longitudinal ribs and granular edges. Mipmaps
// average the fine cuts gracefully at chase-camera distances.
function tread() {
  // Two patterns in one draw. Keep the bike's alternating centre knobs
  // and staggered shoulder blocks in the right half of the map.
  const size = 128, data = new Uint8Array(2 * size * size * 4);
  for (let j = 0, i = 0; j < size; j++) for (let k = 0; k < 2 * size; k++) {
    const side = ((k % size + .5) / size - .5) * 3.7, x = Math.abs(side);
    const tooth = (j / size * 6 + 2 - x * 1.14 + (x > .47 ? .21 : 0)) % 1;
    const groove = x < .051 || Math.abs(x - .47) < .053 || tooth < .21;
    const row = j / size * 8;
    const centre = Math.abs(side - (Math.floor(row) % 2 ? -.16 : .16));
    const shoulder = Math.abs(x-.74);
    const lug = Math.min(Math.hypot(centre*2.39, (row % 1-.5+.13*side)*3.94),
      Math.hypot(shoulder*4.25, (row-Math.round(row)-.09*side)*4.3));
    const knob = THREE.MathUtils.smoothstep(lug+.26*Math.random(), .87, 1.21);
    const powder = x > .97;
    const bed = k >= size ? .42+.57*knob : (groove ? .98 : .61);
    const t = (powder ? .8 : bed) + (Math.random() - .5) * (powder ? .36 : .23);
    data[i++] = data[i++] = data[i++] = Math.min(255, t * 255);
    data[i++] = k>=size && x>.79 ? 118+137*Math.random() : 255;
  }
  const map = new THREE.DataTexture(data, 2 * size, size);
  map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export class SnowRuts {
  constructor(scene) {
    const geometry = new THREE.BufferGeometry();
    this.data = new THREE.InterleavedBuffer(new Float32Array(CAP * ROW * 2), STRIDE)
      .setUsage(THREE.DynamicDrawUsage);
    for (const [name, size, offset] of [
      ['position', 3, 0], ['normal', 3, 3], ['uv', 2, 6], ['color', 4, 8], ['laid', 1, 12],
    ]) geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(this.data, size, offset));
    const indices = new Uint16Array(CAP * (N-1) * 6);
    for (let i = 0, k = 0; i < CAP; i++) for (let j = 0; j < N-1; j++) {
      const a = i * 2 * N + j;
      indices[k++] = a; indices[k++] = a+1; indices[k++] = a+N+1;
      indices[k++] = a; indices[k++] = a+N+1; indices[k++] = a+N;
    }
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    const material = new THREE.MeshStandardMaterial({
      map: tread(), vertexColors: true, roughness: .86,
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    this.clock = { value: 0 };
    material.customProgramCacheKey = () => 'snow-ruts-v1';
    material.onBeforeCompile = shader => {
      lampDirectPatch(shader);
      shader.uniforms.uRutTime = this.clock;
      shader.vertexShader = 'attribute float laid; uniform float uRutTime;\n' +
        shader.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
          vColor.a *= ${rutFade};`);
    };
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'snow-ruts';
    this.mesh.userData.rutClock = this.clock;
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 2;
    this.serial = 0;
    this.clear();
    scene.add(this.mesh);
  }

  clear() {
    this.serial += CAP;
    this.count = this.head = this.clock.value = this.last = 0;
    // A renderer may miss a clear followed by another lap of the ring.
    // A fresh object separates that lap from the previous tracks.
    this.mesh.geometry.userData.rutRing = { written: 0 };
    this.mesh.geometry.setDrawRange(0, 0);
    this.mesh.visible = false;
  }

  age(dt) {
    this.clock.value += dt;
    if (this.count && this.clock.value - this.last > FADE) this.clear();
  }

  row(offset, p, px, pz, width, distance, slip, pitch, front) {
    const data = this.data.array;
    const origin = this.mesh.position;
    const depth = Math.sqrt(p.depth);
    const slope = px*p.sx + pz*p.sz;
    // On a narrow tyre a car-sized lip folds over the bed at a shallow
    // viewing angle. Limit its slope while retaining the displaced powder.
    const ridge = depth * (pitch ? width * (.12 + .085 * Math.random() + .061 * slip)
      : .026 + .031 * Math.random() + .022 * slip);
    // Both axles can overlap. Let the narrower, lightly loaded front
    // print show through without turning the combined bed black.
    const pressure = pitch ? (front ? .58 : .91+.09*slip) * (.79+.21*Math.random()) : 1;
    for (const [lateral, rise, tint, tilt, opacity] of pitch ? MOTO : PROFILE) {
      const bank = Math.abs(lateral) > 1;
      const wobble = bank ? 1 + (Math.random() - .5) * (pitch ? .29 : .36) : 1;
      const d = width * lateral * wobble;
      const shade = tint * (bank ? .84 + .23 * depth : .18 + .82 * depth);
      data[offset++] = p.x - origin.x + px*d;
      data[offset++] = p.y + .014 + slope*d + rise * ridge * wobble;
      data[offset++] = p.z - origin.z + pz*d;
      data[offset++] = -p.sx + px*tilt*depth;
      data[offset++] = 1;
      data[offset++] = -p.sz + pz*tilt*depth;
      data[offset++] = (pitch ? .75 : .25) + lateral / 7.4;
      data[offset++] = distance / (pitch || .48);
      data[offset++] = shade * .8;
      data[offset++] = shade * .88;
      data[offset++] = shade * .99;
      data[offset++] = opacity * pressure * Math.min(1, depth * 1.32);
      data[offset++] = this.clock.value;
    }
  }

  // Reuse every vertex of the previous profile, including normal, UV and
  // ragged lip. A new perpendicular at both ends leaves cracks on a bend.
  add(chain, from, to, dx, dz, distance, width, slip, pitch = 0) {
    // At 140 km from the map origin a Float32 step is 15.6 mm. Store
    // the strip in local coordinates so adjacent tread edges stay apart.
    if (!this.count) this.mesh.position.set(Math.round(from.x / 1024) * 1024, 0, Math.round(from.z / 1024) * 1024);
    const px = -dz / distance, pz = dx / distance;
    const offset = this.head * ROW * 2;
    const data = this.data.array;
    if (chain.end != null && this.serial - chain.serial < CAP &&
        this.clock.value - chain.time < FADE - 35 && px*chain.px + pz*chain.pz > .3) {
      data.copyWithin(offset, chain.end, chain.end + ROW);
    } else {
      chain.length = 0;
      this.row(offset, from, px, pz, width, 0, slip, pitch, chain.front);
    }
    // Match the driven wheel's spin. A locked rear lug drags the same
    // imprint lengthwise instead of stamping fresh blocks every 5 cm.
    chain.length += distance * (pitch ? chain.rotation ?? 1 : 1);
    chain.end = offset + ROW; chain.px = px; chain.pz = pz;
    chain.serial = ++this.serial; chain.time = this.clock.value;
    this.row(chain.end, to, px, pz, width, chain.length, slip, pitch, chain.front);

    // One contiguous partial upload, two when the ring wraps. Multiple
    // physics steps can run before a draw (or without a renderer in tests).
    const ranges = this.data.updateRanges, tail = ranges.at(-1);
    if (tail && tail.start + tail.count === offset) tail.count += 2 * ROW;
    else if (ranges.length < 2) this.data.addUpdateRange(offset, 2 * ROW);
    else { this.data.clearUpdateRanges(); this.data.addUpdateRange(0, data.length); }
    this.data.needsUpdate = true;
    this.mesh.geometry.userData.rutRing.written += 2 * N;
    this.head = (this.head + 1) % CAP;
    this.count = Math.min(CAP, this.count + 1);
    this.last = this.clock.value;
    this.mesh.geometry.setDrawRange(0, this.count * (N-1) * 6);
    this.mesh.visible = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.map.dispose();
    this.mesh.material.dispose();
  }
}
