import * as THREE from 'three';
import { markPistol } from './pistol-focus.js';

// Local view only. Work in millimetres around the palm, -Z towards the muzzle.
// Bake the detail into one draw per moving part, including the sight inserts.
const halfPi = Math.PI / 2;
const black = 0x12161a, recess = 0x080a0c, parkerized = 0x313942, rim = 0x83909c;

function finishSurface(shader) {
  // Keep the brushed grain fixed to the moving steel, including during recoil.
  shader.vertexShader = 'varying vec3 vPart;\n' + shader.vertexShader.replace(
    '#include <begin_vertex>', '#include <begin_vertex>\n vPart = position * 1000.;',
  );
  shader.fragmentShader = 'varying vec3 vPart;\n' + shader.fragmentShader
    .replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      vec3 cell = floor(vPart * vec3(1.7, 5., .48));
      vec3 p = fract(cell * vec3(.1031,.1030,.0973));
      p += dot(p,p.yzx+33.33);
      float grain = (fract((p.x+p.y)*p.z) - .5) * (1.-smoothstep(.6,2.,length(fwidth(vPart))));
      diffuseColor.rgb *= 1. + grain * .23;
      roughnessFactor += grain * .15;
    `)
    .replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      // Only the three light-coloured inlays carry luminous paint.
      totalEmissiveRadiance += diffuseColor.rgb * .09 * smoothstep(.83, .91, vColor.r);
    `);
  markPistol(shader);
}

function part() {
  const position = [], normal = [], color = [];
  function add(shape, tint, x, y, z, rx = 0, ry = 0, rz = 0) {
    const g = shape.index ? shape.toNonIndexed() : shape;
    g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
    const c = new THREE.Color(tint);
    position.push(...g.attributes.position.array);
    normal.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) color.push(c.r, c.g, c.b);
    shape.dispose();
    if (g !== shape) g.dispose();
  }
  return {
    box: (c, w, h, l, ...args) => add(new THREE.BoxGeometry(w, h, l), c, ...args),
    pin: (c, r, l, x, y, z, side = false) =>
      add(new THREE.CylinderGeometry(r, r, l, 24), c, x, y, z, side ? 0 : halfPi, 0, side ? halfPi : 0),
    section(c, points, front, back, bevel, rx = 0) {
      const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
      const g = new THREE.ExtrudeGeometry(shape, {
        depth: back - front, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3,
      });
      add(g, c, 0, 0, front, rx);
    },
    mesh(name, metalness, roughness) {
      const g = new THREE.BufferGeometry();
      for (const [k, data] of Object.entries({ position, normal, color }))
        g.setAttribute(k, new THREE.Float32BufferAttribute(data, 3));
      g.scale(.001, .001, .001);
      const material = new THREE.MeshStandardMaterial({ vertexColors: true, metalness, roughness });
      material.onBeforeCompile = finishSurface;
      const mesh = new THREE.Mesh(g, material);
      mesh.name = name;
      return mesh;
    },
  };
}

function sights(slide, top, front, rear) {
  // A single dovetail with a radiused U cut. The front post fits between
  // the shoulders with daylight on either side at full extension.
  const notch = [
    [-11, 0], [11, 0], [11, 2.2], [9, 6.4], [8, 7], [3.4, 7],
    [3.2, 4], [2.9, 2.9], [2, 2.1], [1, 1.8], [-1, 1.8], [-2, 2.1],
    [-2.9, 2.9], [-3.2, 4], [-3.4, 7], [-8, 7], [-9, 6.4], [-11, 2.2],
  ];
  slide.section(black, notch.map(([x, y]) => [x, top + y]), rear - 12, rear, .36);
  for (const side of [-1, 1]) {
    const x = side * 6.25, y = top + 4.65;
    slide.pin(rim, 1.85, .55, x, y, rear + .4);
    slide.pin(recess, 1.65, .42, x, y, rear + .62);
    slide.pin(0xf4ffda, 1.18, .4, x, y, rear + .79);
  }
  slide.section(black, [[-2.3, top], [2.3, top], [2, top + 7], [-2, top + 7]], front - 8, front, .32);
  slide.pin(0xff7022, 1.92, .6, 0, top + 4.65, front + .42);
  slide.pin(0xffe6a3, .92, .45, 0, top + 4.65, front + .65);
}

function slideDetail(slide, steel, a, axis, nose) {
  const top = axis + 13, rear = 38;
  // Raised crown, two radii along the rails and a rolled edge at the heel.
  const profile = [
    [-a + 1, -13], [a - 1, -13], [a, -12], [a, 5.2], [a - .4, 6.8],
    [a - 2.8, 10.1], [a - 4.2, 11.1], [a - 6, 11.6], [0, 11.8],
    [6 - a, 11.6], [4.2 - a, 11.1], [2.8 - a, 10.1], [.4 - a, 6.8], [-a, 5.2], [-a, -12],
  ];
  slide.section(steel, profile.map(([x, y]) => [x, axis + y]), nose, rear, 1.2);
  for (const side of [-1, 1]) {
    const x = side * (a + 1.14);
    for (let i = 0; i < 13; i++) {
      const z = i < 8 ? 32 - i * 3.8 : nose + 13 + (i - 8) * 3.8;
      slide.box(black, .32, 16, 1.7, x, axis - 3, z, .24);
      slide.box(rim, .42, 16, .32, x, axis - 3, z - .82, .24);
    }
    slide.box(parkerized, .38, 1.35, rear - nose - 9, x, axis - 11.6, (rear + nose) / 2);
  }
  // Recessed back plate, horizontal checkering, extractor plug and striker.
  const plate = [[-7, -13], [7, -13], [7, 3], [6.5, 5], [5, 6.5], [3, 7], [-3, 7], [-5, 6.5], [-6.5, 5], [-7, 3]];
  slide.section(recess, plate.map(([x, y]) => [x, axis + y]), 38, 39.25, .65);
  slide.section(parkerized, plate.map(([x, y]) => [x * .9, axis + y * .92]), 39.4, 40, .52);
  for (let i = 0; i < 6; i++) slide.box(black, 12.5, .47, .32, 0, axis - 4 - i * 1.32, 40.55);
  slide.pin(black, 3.8, .7, 0, axis + .8, 40.5);
  slide.pin(rim, 2.95, .7, 0, axis + .8, 40.9);
  slide.pin(recess, 2.28, .5, 0, axis + .8, 41.15);
  slide.pin(0xa55637, 1.2, .5, 0, axis + .8, 41.42);
  slide.pin(black, 2.15, .55, a - 2.7, axis - 1, 39.23);
  slide.pin(0x596573, 1.58, .48, a - 2.7, axis - 1, 39.51);
  // The barrel hood below the ejection port stays with the frame.
  slide.box(black, 15, 2.6, 35, 3.3, top - .8, -42);
  slide.box(black, 6, 10, 35, a - 1.55, top - 7, -42);
  sights(slide, top, nose + 20, 34);
  return top + 7.4;
}

function lower(frame, mag, tint, a, axis, nose) {
  const rail = axis - 15;
  frame.section(tint, [[-a, rail - 12], [a, rail - 12], [a, rail], [-a, rail]], nose + 6, 37, .82);
  frame.section(black, [[-10, 21], [10, 21], [13, rail - 6], [13, rail - 3], [-13, rail - 3], [-13, rail - 6]], 15, 44, 1.9);
  frame.section(tint, [[-13, -61], [13, -61], [14, 26], [10, 34], [-10, 34], [-14, 26]], -20, 20, 3, -.24);
  // Backstrap and tapered grip panels.
  frame.section(black, [[-10, -59], [10, -59], [9, 22], [-9, 22]], 16, 24, 2, -.24);
  for (let i = 0; i < 16; i++) {
    const y = 16 - 4.6 * i;
    frame.box(parkerized, 17, 1.45, 1.7, 0, y, 26 - (y - 6) * .245, -.24);
  }
  for (const s of [-1, 1]) {
    frame.pin(rim, 2.5, 2.5, s * a, rail - 6, -15, true);
    frame.box(black, 3, 5, 24, s * (a + 1), rail - 5, 6, -.08);
    frame.box(parkerized, 4, 3, 12, s * (a + 1.4), rail - 4, 13, -.08);
  }
  frame.box(tint, 11, 5.5, 43, 0, -3, -43);
  frame.box(tint, 11, 10, 6, 0, 1, -65, -.41);
  frame.box(tint, 11, rail - 16, 5, 0, (rail - 5) / 2, -67, .06);
  frame.box(black, 6, 19, 5, 0, 15, -44, -.31);
  frame.box(black, 6, 9, 5, 0, 5, -44, .42);
  frame.pin(black, 9, -nose + 7, 0, axis, (nose - 7) / 2);
  frame.pin(rim, 8.6, 4, 0, axis, nose - 6);
  frame.pin(recess, 5.4, 1, 0, axis, nose - 8);
  frame.box(rim, 13, 3, 31, 3.2, axis + 12.35, -42);
  mag.box(parkerized, 24, 86, 34, 0, -21, 6, -.24);
  mag.section(black, [[-15, -69], [15, -69], [15, -63], [-15, -63]], -22, 24, 1.6, -.24);
}

// Swap only the surfaces. The first-person rig keeps its cached meshes, including
// their current pose, even if the GLB arrives in the middle of an animation.
function compareP12(parts) {
  const original = parts.map(({ geometry, material }) => ({ geometry, material }));
  let loading, requested;
  const comparison = {
    get enabled() { return parts[0].geometry !== original[0].geometry; },
    async set(enabled) {
      requested = enabled;
      if (enabled && !loading) {
        loading = import('./p12.js').then(({ loadP12 }) => loadP12(parts)).catch(error => {
          loading = null;
          throw error;
        });
      }
      const surfaces = enabled ? await loading : original;
      if (requested === enabled) {
        parts.forEach((mesh, i) => Object.assign(mesh, surfaces[i]));
      }
      return comparison.enabled;
    },
  };
  window.__p12AB = comparison;
  comparison.set(true).catch(error => console.warn('P12 comparison unavailable', error));
}

export function makeViewPistol(gun) {
  const heavy = gun.label === 'Desert Eagle', compact = gun.label === 'Glock 18', slim = gun.label === 'Five-seveN';
  const a = heavy ? 17 : slim ? 12 : 13.5;
  const axis = heavy ? 62 : 56;
  const nose = heavy ? -214 : compact ? -132 : slim ? -160 : -145;
  const steel = heavy ? 0xb9b8ae : compact ? 0x353c44 : slim ? 0x48515a : 0x566373;
  const tint = slim ? 0x917c58 : compact ? 0x3e4342 : 0x292f36;
  const slide = part(), frame = part(), mag = part();
  const sight = slideDetail(slide, steel, a, axis, nose) * .001;
  lower(frame, mag, tint, a, axis, nose);
  const root = new THREE.Group(), tip = new THREE.Object3D();
  const moving = slide.mesh('Slide', .66, .34), magazine = mag.mesh('Magazine', .32, .53);
  root.name = gun.label;
  tip.position.set(0, axis * .001, (nose - 8.5) * .001);
  const body = frame.mesh('Frame', .09, .69);
  root.add(body, moving, magazine, tip);
  if (gun.label === 'P12') {
    const parts = [body, moving, magazine];
    for (const mesh of parts) mesh.userData.viewP12 = mesh.name;
    if (typeof window !== 'undefined' && new URLSearchParams(window.location?.search).get('blenderAB') === '1') {
      compareP12(parts);
    }
  }
  return { root, moving, magazine, tip, sight, long: false };
}
