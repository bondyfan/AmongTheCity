import * as THREE from 'three';
import { climate } from './climate.js';

// x snow, y water, z autumn, w spring. One uniform, including for materials
// that are created by streaming after the weather changed.
const seasons = new THREE.Vector4();
export const WEATHER = {
  get value() { return seasons.set(climate.snow, climate.wet, climate.autumn, climate.spring); },
};

export const WIND = { get value() { return climate.wind; } };

// Filtered, tileable value noise. 24 metres divides the 4800 m ortho tiles.
// R and G keep the original banks and grit. BA carry the downhill vector
// of the same field, so the mips also filter the relief seen at grazing angles.
let relief;
export function bankTexture() {
  if (!relief) {
    const n = 256, data = new Uint8Array(n * n * 4);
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
      k += 2;
    }
    const height = (x, y) => {
      const i = 4 * (((y + n) % n) * n + (x + n) % n);
      return data[i] + .065 * data[i + 1];
    };
    const encode = d => Math.max(0, Math.min(255, Math.round(128 + 2.4 * d)));
    for (let y = 0, k = 0; y < n; y++) for (let x = 0; x < n; x++, k += 4) {
      data[k + 2] = encode(height(x - 1, y) - height(x + 1, y));
      data[k + 3] = encode(height(x, y - 1) - height(x, y + 1));
    }
    relief = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
    relief.wrapS = relief.wrapT = THREE.RepeatWrapping;
    relief.generateMipmaps = true;
    relief.minFilter = THREE.LinearMipmapLinearFilter;
    relief.magFilter = THREE.LinearFilter;
    relief.needsUpdate = true;
  }
  return relief;
}

export function weatherGround(shader) {
  shader.uniforms.uBanks = { value: bankTexture() };
  shader.uniforms.uWeather = WEATHER;
  shader.fragmentShader = 'uniform sampler2D uBanks;\nuniform vec4 uWeather;\n' + shader.fragmentShader;
}

// The ground shader samples the same texel centres and wraps on both axes.
export function weatherField(x, z, channel = 0) {
  const banks = bankTexture().image;
  const { data, width: n } = banks, stride = data.length / (n*n);
  const u = x * n - .5, v = z * n - .5, i = Math.floor(u), j = Math.floor(v);
  const a = i & (n - 1), b = (i + 1) & (n - 1);
  const c = (j & (n - 1)) * n, d = ((j + 1) & (n - 1)) * n;
  const s = u - i, t = v - j;
  return ((data[(a+c)*stride+channel]*(1-s) + data[(b+c)*stride+channel]*s)*(1-t)
    + (data[(a+d)*stride+channel]*(1-s) + data[(b+d)*stride+channel]*s)*t) / 255;
}
