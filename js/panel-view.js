import { entryMaterials } from './panel-entry-materials.js';
import { localLight } from './roomlight.js';
import { shapes, surface } from './panel-surfaces.js';
// Fixed draw-call cost for the floor being visited. Labels are packed onto
// one canvas so a long corridor does not need a material per nameplate.
import * as THREE from 'three';
import { planToWorld } from './interiors.js';

const cube = new THREE.BoxGeometry(1, 1, 1);
const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
const paint = new THREE.MeshLambertMaterial({ emissive: 0x151515 });
const glass = new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.22, depthWrite: false });
const m = new THREE.Matrix4(),
  tilt = new THREE.Matrix4(),
  c = new THREE.Color();
const mat = { ...entryMaterials, paint, white, glass, round: paint, leaf: paint };
let surfaces;
function finishes() {
  if (surfaces || typeof document === 'undefined') return surfaces ?? {};
  surfaces = {};
  let seed = 43;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (const name of ['oak', 'terrazzo', 'parquet']) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const g = canvas.getContext('2d');
    g.fillStyle = '#eee';
    g.fillRect(0, 0, 256, 256);
    if (name === 'terrazzo') {
      for (let i = 0; i < 8700; i++) {
        g.fillStyle = random() > 0.36 ? '#40281a2b' : '#ffffffae';
        g.fillRect(random() * 256, random() * 256, 1 + random() * 2, 1 + random() * 2);
      }
      g.strokeStyle = '#777';
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) g.strokeRect(i * 64, j * 64, 64, 64);
    } else {
      const n = name === 'oak' ? 4 : 12;
      for (let i = 0; i < n; i++) {
        const w = 256 / n,
          edge = i * w;
        g.fillStyle = 'rgba(40,20,10,' + random() * 0.19 + ')';
        g.fillRect(edge, 0, w, 256);
        for (let j = 0; j < 55; j++) {
          g.strokeStyle = 'rgba(40,15,0,' + random() * 0.12 + ')';
          g.beginPath();
          const x = edge + random() * w;
          for (let y = 0; y <= 256; y += 4) g.lineTo(x + Math.sin(y * 0.04 + i) * 1.5, y);
          g.stroke();
        }
        g.fillStyle = '#381a0055';
        g.fillRect(edge, 0, 1, 256);
        if (n === 12) g.fillRect(edge, random() * 256, w, 1);
      }
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    surfaces[name] = new THREE.MeshLambertMaterial({ map, emissive: 0x111111 });
  }
  return surfaces;
}

export function box(p, u, y, v, w, h, d, col, angle = 0, style = 'paint') {
  const q = planToWorld(p.fr, u, v, {});
  return {
    ...q,
    y,
    hx: w / 2,
    hy: h / 2,
    hz: d / 2,
    yaw: p.fr.yaw + angle,
    col,
    k: 1,
    top: y + h / 2,
    bot: y - h / 2,
    style,
  };
}

export class Batch {
  constructor(parent) {
    this.parent = parent;
    this.meshes = {};
  }
  draw(items) {
    const groups = {};
    for (const a of items) (groups[a.style] ??= []).push(a);
    for (const mesh of Object.values(this.meshes)) mesh.visible = false;
    for (const key in groups) {
      const arr = groups[key];
      let mesh = this.meshes[key];
      if (!mesh || arr.length > mesh.instanceMatrix.count) {
        if (mesh) {
          mesh.removeFromParent();
          mesh.dispose();
        }
        mesh = this.meshes[key] = new THREE.InstancedMesh(key === 'entryPull' ? shapes.round : shapes[key] ?? cube, mat[key] ?? finishes()[key] ?? surface(key) ?? paint, arr.length + 8);
        localLight(mesh.material);
        this.parent.add(mesh);
      }
      mesh.visible = true;
      mesh.count = arr.length;
      for (let i = 0; i < arr.length; i++) {
        const a = arr[i];
        m.makeRotationY(a.yaw);
        if (a.pitch) m.multiply(tilt.makeRotationX(a.pitch));
        if (a.roll) m.multiply(tilt.makeRotationZ(a.roll));
        m.scale({ x: a.hx * 2, y: a.hy * 2, z: a.hz * 2 });
        m.setPosition(a.x, a.y, a.z);
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, c.setHex(a.col));
      }
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }
  clear() {
    for (const mesh of Object.values(this.meshes)) {
      mesh.removeFromParent();
      mesh.dispose();
    }
    this.meshes = {};
  }
}

// Plane normal along -v for angle zero. Labels use the same local axes as
// the door frame, independently of street orientation and ring winding.
export function signage(parent, p, list) {
  if (typeof document === 'undefined' || !list.length) return;
  const canvas = document.createElement('canvas'),
    cols = 4;
  const rows = Math.ceil(list.length / cols);
  canvas.width = cols * 256;
  canvas.height = rows * 112;
  const g = canvas.getContext('2d'),
    pos = [],
    uv = [],
    idx = [];
  list.forEach(({ text, sub, u, v, y, w, h, angle = 0, bg = '#203c3b', fg = '#fff8e4' }, i) => {
    const x = (i % cols) * 256,
      z = Math.floor(i / cols) * 112;
    g.fillStyle = bg;
    g.fillRect(x, z, 256, 112);
    g.strokeStyle = fg;
    g.lineWidth = 2;
    g.strokeRect(x + 6, z + 6, 244, 100);
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'bold ' + (sub ? 48 : 68) + 'px Arial';
    g.fillText(text, x + 128, z + (sub ? 38 : 59), 228);
    if (sub) {
      g.font = 'bold 30px Arial';
      g.fillText(sub, x + 128, z + 83, 224);
    }
    for (const [a, b] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      const d = (a - 0.5) * w;
      const q = planToWorld(p.fr, u + d * Math.cos(angle), v + d * Math.sin(angle), {});
      pos.push(q.x, y + (b - 0.5) * h, q.z);
      uv.push((x + 2 + 252 * a) / canvas.width, 1 - (z + 2 + 108 * (1 - b)) / canvas.height);
    }
    const j = i * 4;
    idx.push(j, j + 1, j + 2, j, j + 2, j + 3);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const sign = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map }));
  parent.add(sign);
  return () => {
    sign.removeFromParent();
    geo.dispose();
    map.dispose();
    sign.material.dispose();
  };
}
