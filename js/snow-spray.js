import * as THREE from 'three';
import { lampDirectPatch } from './lampmap.js';

const LIMIT = 384;

// Soft, broken-edged powder. Bigger puffs disperse in the wake, denser
// small pieces keep their momentum and fall back onto the contact plane.
function powder() {
  const size = 48, data = new Uint8Array(size * size * 4);
  for (let j = 0, i = 0; j < size; j++) for (let k = 0; k < size; k++) {
    const x = 2 * (k + .5) / size - 1, y = 2 * (j + .5) / size - 1;
    const clumps = Math.sin(9*x+2*y) * Math.sin(11*y-4*x);
    const r = x*x + y*y;
    const grains = Math.sin(22*x-7*y)*Math.sin(17*y+8*x);
    const edge = 1 - THREE.MathUtils.smoothstep(r, .44, .95);
    const f = edge * Math.max(0, 1 - r * (1.4 + .67 * clumps + .51 * grains));
    const shade = Math.min(255, 195 + 102*y + 36*clumps + 34*Math.random());
    data[i++] = shade; data[i++] = shade; data[i++] = shade;
    data[i++] = f * (138 + Math.random() * 117);
  }
  const map = new THREE.DataTexture(data, size, size);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export class SnowSpray {
  constructor(scene) {
    this.particles = Array.from({ length: LIMIT }, () => ({}));
    const geometry = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry();
    geometry.setIndex(quad.index);
    for (const [k,v] of Object.entries(quad.attributes)) geometry.setAttribute(k, v);
    for (const [name,n] of [['centre',3], ['spread',2], ['ground',3], ['color',4]]) {
      geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(LIMIT*n), n)
        .setUsage(THREE.DynamicDrawUsage));
    }

    // Camera-facing, with the upper hemisphere lighting the scattering snow.
    // Shares the scene's exposure, headlamps and fog, including in the mirrors.
    const material = new THREE.MeshLambertMaterial({
      map: powder(), vertexColors: true, transparent: true, depthWrite: false,
    });
    this.pose = new THREE.Vector4();
    this.halfSize = new THREE.Vector2();
    material.customProgramCacheKey = () => 'snow-spray-v2';
    material.onBeforeCompile = shader => {
      lampDirectPatch(shader);
      shader.uniforms.uSprayPose = { value: this.pose };
      shader.uniforms.uSprayHalfSize = { value: this.halfSize };
      // Fade the intersecting part of each puff where the depth test would
      // slice a straight line through it along a door or the ground.
      shader.vertexShader = `
        attribute vec3 centre, ground;
        attribute vec2 spread;
        uniform vec4 uSprayPose;
        varying vec3 vContact;
      ` + shader.vertexShader
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.,1.,0.);')
        .replace('#include <begin_vertex>', 'vec3 transformed = centre;')
        .replace('#include <project_vertex>', `
          vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.);
          vec2 offset = position.xy * spread;
          mvPosition.xy += offset;
          vec3 delta = vec3(offset, 0.) * mat3(viewMatrix);
          vec2 rel = (centre.xz - uSprayPose.xy) + delta.xz;
          vec2 right = uSprayPose.zw;
          vContact.xy = vec2(dot(rel, right), dot(rel, vec2(-right.y, right.x)));
          vContact.z = ground.x + delta.y - dot(ground.yz, delta.xz);
          gl_Position = projectionMatrix * mvPosition;`);
      shader.fragmentShader = 'uniform vec2 uSprayHalfSize; varying vec3 vContact;\n' +
        shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
          vec2 gap = abs(vContact.xy) - uSprayHalfSize;
          diffuseColor.a *= smoothstep(0., .16, max(gap.x, gap.y)) * smoothstep(0., .085, vContact.z);`);
    };
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'snow-spray';
    this.mesh.userData.wheelSpray = {pose:this.pose, halfSize:this.halfSize};
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.clear();
    scene.add(this.mesh);
  }

  clear() {
    this.n = this.mesh.geometry.instanceCount = 0;
    this.mesh.visible = false;
  }

  scatter(wheel, p, dx, dz, distance, rightX, rightZ, speed, slip, halfWidth=.115) {
    const energy = Math.min(1, Math.sqrt(speed / 24) + slip * .33);
    const amount = Math.sqrt(p.depth);
    // At the same speed a narrow rear tyre displaces less snow per metre.
    // Scale projected area with width, preserving the individual grains.
    const size = Math.min(1, Math.sqrt(halfWidth/.115)*(1+.25*slip));
    wheel.dust += Math.min(8, distance * (7.5 + slip * 5) * amount * Math.min(1, speed / 2));
    while (wheel.dust >= 1) {
      wheel.dust--;
      if (this.n === LIMIT) continue;
      const a = this.particles[this.n++];
      const back = (1 + Math.random() * 5) * energy;
      const side = (1.25 + Math.random() * 4.8) * energy * (.55 + .45 * amount);
      a.vx = rightX * side - dx / distance * back;
      a.vz = rightZ * side - dz / distance * back;
      a.vy = (1.15 + Math.random() * 3.3) * energy * (.61 + .39 * amount);
      const f = Math.random();
      a.x = p.x + rightX * .09 - dx * f;
      a.z = p.z + rightZ * .09 - dz * f;
      a.floor = p.y + p.sx * (a.x-p.x) + p.sz * (a.z-p.z);
      a.sx = p.sx; a.sz = p.sz;
      a.y = a.floor + .064;
      a.slope = a.vx * p.sx + a.vz * p.sz;
      a.mist = this.mistOnly || Math.random() < .5;
      a.size = size * (a.mist ? .29 + Math.random() * .37 : .032 + Math.random() * .11);
      a.opacity = amount * (a.mist ? .6 * size : 1);
      a.age = 0;
      a.life = .24 + energy * (.2 + .38 * Math.random());
    }
  }

  step(dt, car) {
    const { geometry } = this.mesh;
    const { centre, spread, ground, color } = geometry.attributes;
    if (car) {
      this.pose.set(car.x, car.z, Math.cos(car.heading), -Math.sin(car.heading));
      this.halfSize.set(car.wid * .5, car.len * .5);
    } else this.halfSize.set(-1, -1);
    for (let i = 0; i < this.n;) {
      const p = this.particles[i];
      p.age += dt;
      const t = p.age / p.life;
      if (t >= 1 || p.y < p.floor) {
        this.particles[i] = this.particles[--this.n];
        this.particles[this.n] = p;
        continue;
      }
      const size = p.size * (p.mist ? 1 + 2.4*t : 1);
      const alpha = p.opacity * (1-t) * (p.mist ? 1-t : 1);
      centre.setXYZ(i, p.x, p.y, p.z);
      ground.setXYZ(i, p.y - p.floor, p.sx, p.sz);
      spread.setXY(i, size, size * (p.mist ? .78 : 1.14));
      const light = p.mist ? 1.68 : 2.4;
      color.setXYZW(i, light * .84, light * .91, light, alpha);
      const drag = Math.exp(-(p.mist ? 3.2 : .8) * dt);
      p.vx *= drag; p.vz *= drag; p.slope *= drag;
      p.x += p.vx * dt; p.z += p.vz * dt;
      p.floor += p.slope * dt;
      p.y += (p.vy + p.slope) * dt;
      p.vy -= dt * (p.mist ? 5 : 9.81);
      i++;
    }
    geometry.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    if (this.n) centre.needsUpdate = spread.needsUpdate = ground.needsUpdate = color.needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.map.dispose();
    this.mesh.material.dispose();
  }
}
