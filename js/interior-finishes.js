import * as THREE from 'three';

// Shared across buildings. Metric patterns use the size of each box, including
// instances, so a long corridor and a narrow strip get the same grain size.
const materials = new Map();
const kinds = ['plaster', 'aggregate', 'veneer', 'brushed', 'enamel', 'diffuser', 'buttonLens'];

function texture(kind) {
  const c = document.createElement('canvas');
  const n = c.width = c.height = 512, g = c.getContext('2d');
  let seed = 193;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const rect = (col, x, y, w, h) => {
    g.fillStyle = col;
    g.fillRect(x, y, w, h);
  };
  const lens = kind === 'diffuser' || kind === 'buttonLens';
  rect('#eeeeee', 0, 0, n, n);
  if (lens) {
    const light = g.createLinearGradient(0, 0, 0, n);
    const stops = kind === 'diffuser'
      ? ['#89847e', '#e4dfd9', '#fffefa', '#dfdbd4', '#ada79f', '#dfdbd4', '#fffefa', '#e4dfd9', '#89847e']
      : ['#b2a57a', '#fff8db', '#fffefa', '#fff8db', '#b2a57a'];
    stops.forEach((v, i) => light.addColorStop(i / (stops.length - 1), v));
    rect(light, 0, 0, n, n);
    const step = kind === 'diffuser' ? 4 : 16;
    for (let j = 0; j < n; j += step) {
      rect('#69523948', j, 0, 1, n);
      rect('#fffdee8a', j + 1, 0, 1, n);
      rect('#6e584332', 0, j, n, 1);
      rect('#fffdee88', 0, j + 1, n, 1);
    }
    const shadow = g.createLinearGradient(0, 0, n, 0);
    for (const [t, a] of [[0, 0.6], [0.06, 0.13], [0.2, 0], [0.8, 0], [0.94, 0.13], [1, 0.6]])
      shadow.addColorStop(t, 'rgba(58,38,19,' + a + ')');
    rect(shadow, 0, 0, n, n);
  } else if (kind === 'veneer') {
    rect('#efddc3', 0, 0, n, n);
    for (let i = 0; i < 1450; i++) {
      const x = rand() * n, a = rand() * 6.28, w = rand() * 2.4;
      g.beginPath();
      for (let y = 0; y <= n; y += 4) {
        const t = y * Math.PI * 2 / n;
        g.lineTo(x + 2.5 * Math.sin(t + x * 0.06) + 1.7 * Math.cos(t * 2 + a) + rand() * 0.55, y);
      }
      g.lineWidth = i % 23 ? w : w * 5;
      g.strokeStyle = i % 3 ? '#51230715' : '#fffcf025';
      g.stroke();
    }
  } else if (kind === 'brushed') {
    for (let j = 0; j < 6200; j++) {
      rect(rand() < 0.5 ? '#68513e20' : '#ffffff66', rand() * 700 - 170, n * rand(), 12 + rand() * 160, 0.76);
    }
  } else if (kind === 'aggregate') {
    for (let i = 0; i < 7900; i++) {
      const x = rand() * n, y = rand() * n, r = 0.45 + rand() ** 3 * 3.9;
      g.fillStyle = ['#19130fa2', '#b2ab9d', '#fffaf6', '#fffdfa', '#685c46b8'][i % 5];
      g.beginPath();
      for (let j = 0; j < 5; j++) {
        const a = i + j * 1.256;
        g.lineTo(x + Math.sin(a) * r, y + Math.cos(a) * r * (0.53 + rand()));
      }
      g.fill();
    }
  } else {
    const data = g.getImageData(0, 0, n, n);
    for (let j = 0; j < data.data.length; j += 4) {
      const k = rand();
      const value = kind === 'plaster' ? 220 + 38 * k - (k < 0.05 ? 30 : 0) : 236 + k * 18;
      data.data[j] = data.data[j + 1] = data.data[j + 2] = value;
    }
    g.putImageData(data, 0, 0);
    for (let i = 0; i < 920; i++) {
      const x = rand() * n, y = rand() * n, w = 1 + rand() * 2;
      rect('#77634638', x, y, w, 1);
      rect('#fffef6be', x, y + 1, w, 1);
    }
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}

const dimensions = /* glsl */ `
  mat3 frame = mat3(modelMatrix);
  #ifdef USE_INSTANCING
    frame *= mat3(instanceMatrix);
  #endif
  vec3 dims = vec3(length(frame[0]), length(frame[1]), length(frame[2]));
  vec3 axis = abs(normal);
  finishSize = vec2(axis.x > .5 ? dims.z : dims.x, axis.y > .5 ? dims.z : dims.y);
  finishUv = uv;
  vMapUv = uv * finishSize * finishScale;
  #ifdef WOOD_GRAIN
    if (finishSize.x > 2. * finishSize.y) vMapUv = uv.yx * finishSize.yx * finishScale;
  #endif
`;

const response = /* glsl */ `
  vec2 margin = min(finishUv, 1. - finishUv) * finishSize;
  vec3 eye = normalize(vViewPosition);
  vec3 R = inverseTransformDirection(reflect(-eye,normal), viewMatrix);
  float rim = pow(1. - clamp(dot(eye,normal),0.,1.), 3.);
  float low = (1. - smoothstep(.0,.54,finishUv.y * finishSize.y)) * step(.8,finishSize.y);
  float occlusion = smoothstep(.0,.065,min(margin.x,margin.y));
  float tube = exp2(-abs(R.y-.46)*19.) + .42*exp2(-abs(R.y+.31)*20.);
  vec3 warm = vec3(1.,.823,.616);
  #ifdef BRUSHED_STEEL
    float streak = .5+.5*sin(15.*R.x+7.*R.z);
    float soft = .18+.22*streak+.26*smoothstep(-.4,.75,R.y);
    outgoingLight = outgoingLight*.44 + diffuseColor.rgb * (warm * (soft+.89*tube) + .25*rim);
    outgoingLight *= .82 + .18*smoothstep(.0,.012,min(margin.x,margin.y));
  #else
    outgoingLight += diffuseColor.rgb * warm * (.095 + .17*low);
    #ifdef WOOD_GRAIN
      outgoingLight *= .74 + .26*occlusion;
      outgoingLight += warm * (.042*tube+.068*rim);
    #endif
    #ifdef WALL_PLASTER
      outgoingLight *= 1. - .32 * low * (1.-smoothstep(.0,.18,margin.y));
      outgoingLight += diffuseColor.rgb * (.04*rim);
    #endif
    #ifdef STONE
      if (min(finishSize.x,finishSize.y) > 1.) {
        vec2 tile = finishUv * floor(finishSize / .43 + .5);
        vec2 grout = abs(fract(tile + .5) - .5);
        float width = max(.001, max(fwidth(tile.x), fwidth(tile.y)));
        float joint = (1.-smoothstep(.0,.003+width,min(grout.x,grout.y))) * min(1.,.009/width);
        outgoingLight *= 1. - .68*joint;
      }
      outgoingLight *= .72 + .28*smoothstep(.0,.048,margin.y);
      outgoingLight += warm * (.034*rim + .019*tube);
    #endif
    #ifdef GLAZE
      outgoingLight += warm * (.066*rim+.032*tube);
    #endif
  #endif
`;

// Shared unit-box materials. Supply colours through instanceColor.
export function interiorFinish(kind) {
  if (!kinds.includes(kind) || typeof document === 'undefined') return;
  if (materials.has(kind)) return materials.get(kind);
  const map = texture(kind);
  const lens = kind === 'diffuser' || kind === 'buttonLens';
  const mat = lens ? new THREE.MeshBasicMaterial({ map }) : new THREE.MeshLambertMaterial({ map });
  if (!lens) {
    const [flag, x, y] = {
      plaster: ['WALL_PLASTER', 0.94, 0.94], aggregate: ['STONE', 0.91, 0.91],
      veneer: ['WOOD_GRAIN', 1.35, 0.52], brushed: ['BRUSHED_STEEL', 1.3, 1.6],
      enamel: ['GLAZE', 1, 1],
    }[kind];
    mat.userData.roomFinish = { code: 2+kinds.indexOf(kind), x, y };
    mat.defines = { [flag]: 1 };
    mat.customProgramCacheKey = () => 'interior-' + kind;
    mat.onBeforeCompile = shader => {
      const vars = 'varying vec2 finishSize, finishUv;\n';
      shader.uniforms.finishScale = { value: new THREE.Vector2(x, y) };
      shader.vertexShader = vars + 'uniform vec2 finishScale;\n' + shader.vertexShader
        .replace('#include <uv_vertex>', '#include <uv_vertex>\n' + dimensions);
      shader.fragmentShader = vars + shader.fragmentShader
        .replace('#include <opaque_fragment>', response + '\n#include <opaque_fragment>');
    };
  }
  materials.set(kind, mat);
  return mat;
}
