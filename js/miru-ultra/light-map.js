import * as THREE from 'three';
import { townUniforms, wallPalettes } from '../street-light.js';

// Align wall colour, terrain and building heights with the town field.
// Updating this patch is tied to streaming / damage, never the frame rate.
export function makePalette(world) {
  const size = 48;
  const heights = new Uint8Array(size * size);
  const relief = new THREE.DataTexture(heights, size, size, THREE.RedFormat);
  relief.magFilter = relief.minFilter = THREE.LinearFilter;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 384;
  const brush = canvas.getContext('2d', { alpha: false });
  const walls = new THREE.CanvasTexture(canvas);
  walls.colorSpace = THREE.SRGBColorSpace;
  walls.flipY = walls.generateMipmaps = false;
  walls.minFilter = THREE.LinearFilter;
  const palette = {
    dirty: true,
    uniforms: {
      uPlaster: { value: walls }, uReliefMap: { value: relief },
      uTownOrigin: townUniforms.uTownOrigin, uTownField: townUniforms.uTownField,
    },
    paint(footprints, center, span) {
      const k = canvas.width / span;
      brush.setTransform(k, 0, 0, k, canvas.width / 2 - center.x * k, canvas.height / 2 - center.z * k);
      brush.fillStyle = '#bdb8ae';
      brush.fillRect(center.x - span / 2, center.z - span / 2, span, span);
      for (const [shape, , , b] of footprints) {
        const color = b._wallHex;
        brush.fillStyle = Number.isFinite(color) ? '#' + color.toString(16).padStart(6, '0') : b.c || '#bdb8ae';
        brush.fill(shape, 'evenodd');
      }
      for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
        const x = center.x + ((i + .5) / size - .5) * span;
        const z = center.z + ((j + .5) / size - .5) * span;
        const y = world.terrain.heightAt(x, z);
        heights[j * size + i] = THREE.MathUtils.clamp(Math.round(128 + (y - center.y) * 8), 0, 255);
      }
      walls.needsUpdate = relief.needsUpdate = true;
      this.dirty = false;
    },
    dispose() {
      if (wallPalettes.get(world) === this) wallPalettes.delete(world);
      walls.dispose();
      relief.dispose();
    },
  };
  if (brush) wallPalettes.set(world, palette);
  return palette;
}

export const fieldGLSL = /* glsl */`
  uniform vec4 uTownOrigin;
  uniform sampler2D uReliefMap;
  uniform vec3 uPatch;
  vec2 townUV(vec2 p) { return .5 + (p - uTownOrigin.xz) * uTownOrigin.w; }
  float groundLevel(vec2 uv) {
    return uTownOrigin.y + (texture2D(uReliefMap, uv).r * 255. - 128.) * .125;
  }
`;

// One probe per square metre. RGB accumulates the first visible wall along
// each azimuth, weighted by apparent height and incidence. Alpha measures
// the sunlight actually reaching the street, including moving occluders.
export const probeFragment = /* glsl */`
  varying vec2 vUv;
  uniform sampler2D uPlaster;
  uniform sampler2D uTownField;
  uniform sampler2D tSunShadow;
  uniform mat4 uSunShadowMat;
  uniform vec3 uSunDir;
  ${fieldGLSL}
  vec2 wall(vec2 p) { return texture2D(uTownField, townUV(p)).gb * 127.5 - 32.; }
  float sunlight(vec3 p) {
    vec3 sc = (uSunShadowMat * vec4(p, 1.)).xyz;
    float depth = dot(texture2D(tSunShadow, sc.xy),
      vec4(255. / 256.) / vec4(16777216., 65536., 256., 1.));
    return step(sc.z, depth);
  }
  float horizon(vec2 p, float ground) {
    float vis = 1.;
    for (int i = 1; i <= 8; ++i) {
      float d = float(i) * (1. + .45 * float(i));
      vec2 h = wall(p + uSunDir.xz * d);
      if (h.x > h.y + 1.) vis = min(vis, smoothstep(-1., 1., ground + uSunDir.y * d - h.x));
    }
    return vis;
  }
  void main() {
    vec2 p = (vUv - .5) / uPatch.z + uPatch.xy;
    float y = groundLevel(townUV(p));
    float ground = y - uTownOrigin.y;
    vec2 roof = wall(p);
    if (roof.x > roof.y + 1. && roof.y < ground + 1.) {
      gl_FragColor = vec4(0.);
      return;
    }
    vec3 sum = vec3(0.);
    vec2 dir = vec2(.980785, .19509);
    for (int i = 0; i < 12; ++i) {
      dir = mat2(.8660254, .5, -.5, .8660254) * dir;
      for (int j = 1; j <= 7; ++j) {
        float d = float(j) * (.85 + .34 * float(j));
        vec2 q = p + dir * d;
        vec2 h = wall(q);
        if (h.x <= h.y + 1. || h.x < ground + 1.) continue;
        float height = h.x - max(ground, h.y);
        float extent = height / sqrt(height * height + d * d);
        float key = max(0., dot(-dir, uSunDir.xz));
        vec3 pigment = texture2D(uPlaster, townUV(q)).rgb;
        sum += pigment * extent * (.33 + key * 1.7) / 12.;
        break;
      }
    }
    vec3 pt = vec3(p.x, y + .42, p.y);
    vec3 sc = (uSunShadowMat * vec4(pt, 1.)).xyz;
    float fade = smoothstep(.40, .49, length(sc.xy - .5));
    vec3 a = vec3(.34, 0., .31), b = vec3(-.31, 0., .34);
    float lit = .25 * (sunlight(pt+a) + sunlight(pt-a) + sunlight(pt+b) + sunlight(pt-b));
    if (fade > 0.) lit = mix(lit, horizon(p, ground), fade);
    gl_FragColor = vec4(sum, lit);
  }
`;
