import * as THREE from 'three';
import { climate } from './climate.js';

// x snow, y water, z autumn, w spring. One uniform, including for materials
// that are created by streaming after the weather changed.
const seasons = new THREE.Vector4();
export const WEATHER = {
  get value() { return seasons.set(climate.snow, climate.wet, climate.autumn, climate.spring); },
};

// Filtered, tileable value noise. 24 metres divides the 4800 m ortho tiles.
// Red holds banks and puddles, green is the smaller grains of snow.
let relief;
export function weatherGround(shader) {
  if (!relief) {
    const n = 256, data = new Uint8Array(n * n * 2);
    let seed = 41;
    const random = () => ((seed = Math.imul(1664525, seed) + 1013904223 | 0) >>> 0) / 4294967296;
    const noise = Float32Array.from({ length: n * n }, random);
    function tap(x, y, d) {
      const i = x / d | 0, j = y / d | 0;
      const dx = x / d - i, dy = y / d - j;
      const a = i * d, b = (a + d) % n, c = j * d * n, e = (c + d * n) % noise.length;
      const u = dx * dx * (3 - 2 * dx), v = dy * dy * (3 - 2 * dy);
      return (noise[c + a] * (1 - u) + noise[c + b] * u) * (1 - v)
        + (noise[e + a] * (1 - u) + noise[e + b] * u) * v;
    }
    for (let y = 0, k = 0; y < n; y++) for (let x = 0; x < n; x++) {
      data[k++] = 255 * (.55 * tap(x, y, 32) + .29 * tap(x, y, 8) + .16 * tap(x, y, 2));
      data[k++] = 255 * random();
    }
    relief = new THREE.DataTexture(data, n, n, THREE.RGFormat);
    relief.wrapS = relief.wrapT = THREE.RepeatWrapping;
    relief.generateMipmaps = true;
    relief.minFilter = THREE.LinearMipmapLinearFilter;
    relief.magFilter = THREE.LinearFilter;
    relief.needsUpdate = true;
  }
  shader.uniforms.uBanks = { value: relief };
  shader.uniforms.uWeather = WEATHER;
  shader.fragmentShader = 'uniform sampler2D uBanks;\nuniform vec4 uWeather;\n' + shader.fragmentShader;
}
