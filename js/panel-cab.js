import * as THREE from 'three';
import { planToWorld } from './interiors.js';

const steel = 0xbac0c1, seam = 0x343b3c;
const digits = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111];

// One face for the engraved controls. The mesh follows the car, but only
// the selection, direction or storey changing requires a texture upload.
function controlPanel(house, cab, x, y, z, floor) {
  if (typeof document === 'undefined') return;
  if (!cab.panel) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 768;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.31, 0.93), new THREE.MeshBasicMaterial({ map }));
    face.rotation.y = house.p.fr.yaw;
    house.m.group.add(face);
    cab.panel = face;
  }
  const face = cab.panel, q = planToWorld(house.p.fr, x, z, {});
  face.visible = true;
  face.position.set(q.x, y, q.z);
  const direction = Math.sign((cab.to ?? floor) - floor);
  const key = [floor, cab.selected, direction].join('/');
  if (cab.display === key) return;
  cab.display = key;
  const map = face.material.map, g = map.image.getContext('2d');
  const metal = g.createLinearGradient(0, 0, 256, 64);
  for (const [t, c] of [[0,'#939694'],[0.35,'#d4d7d2'],[0.8,'#acaeac'],[1,'#858988']])
    metal.addColorStop(t, c);
  g.fillStyle = metal;
  g.fillRect(0, 0, 256, 768);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const text = (s, x, y, px, colour = '#232726') => {
    g.font = 'bold ' + px + 'px Arial';
    g.fillStyle = colour;
    g.fillText(s, x, y);
  };
  g.fillStyle = '#101719';
  g.fillRect(17, 18, 222, 130);
  if (direction) text(direction > 0 ? '↑' : '↓', 62, 79, 64, '#ffb358');
  for (const [i, digit] of [...String(floor)].entries()) {
    const u = (floor > 9 ? 98 + 62 * i : 130) + 10 * Math.abs(direction);
    g.fillStyle = '#ffb252';
    for (const [j, [dx, dy]] of [[0,-2],[1,-1],[1,1],[0,2],[-1,1],[-1,-1],[0,0]].entries()) {
      if (!(digits[+digit] & (1 << j))) continue;
      const w = dx ? 8 : 35, h = dx ? 34 : 8;
      g.fillRect(u + dx * 22 - w / 2, 82 + dy * 22 - h / 2, w, h);
    }
  }
  text('OSOBNÍ VÝTAH', 128, 181, 21);
  text('630 kg   /   8 osob', 128, 210, 18);
  text('Při požáru nepoužívat', 128, 243, 15, '#65251d');
  const count = house.p.storeys;
  const cols = Math.max(2, Math.ceil(count / 7)), step = Math.min(60, 211 / cols);
  for (let i = 0; i < count; i++) {
    const u = 128 + (i % cols - (cols - 1) / 2) * (216 / cols);
    const v = 654 - Math.floor(i / cols) * step;
    const on = i === cab.selected;
    for (const [r, fill] of [[0.45, '#262d2c'], [0.41, on ? '#ffae32' : '#656b6a'], [0.34, on ? '#ffe4a1' : '#e0e1da']]) {
      g.beginPath();
      g.arc(u, v, r * step, 0, Math.PI * 2);
      g.fillStyle = fill;
      g.fill();
    }
    text(i || 'P', u, v + 1, step * 0.4);
  }
  for (let j = 0; j < 3; j++) for (let i = 0; i < 13; i++) {
    g.fillStyle = '#363b39';
    g.fillRect(65 + i * 10, 714 + j * 8, 5, 3);
  }
  map.needsUpdate = true;
}

export function disposePanel(cab) {
  const panel = cab.panel;
  if (!panel) return;
  panel.removeFromParent();
  panel.material.map.dispose();
  panel.material.dispose();
  panel.geometry.dispose();
  cab.panel = null;
  cab.display = null;
}

export function cabin(house, core, cab, make, solid, lights) {
  const { p } = house, x = core.liftU, z = core.lift.shaft.v0 + 1.02;
  const top = Math.min(2.28, p.sH - 0.3), y = cab.y;
  const put = (u, t, v, w, h, d, colour, style) => make(x + u, y + t, z + v, w, h, d, colour, 0, style);
  // Raised wearing surface, clear of the foundation and inside the 2.06 m shaft.
  put(0, -0.035, 0, 1.8, 0.1, 1.86, 0x555756, 'rubber');
  put(0, top, 0, 1.8, 0.08, 1.84, 0xbfc6bf, 'steel');
  const fixture = { id: 'cab' + cab.id, room: true, cab };
  if (house.read(fixture).hp > 0) {
    const lens = put(0, top - 0.077, 0, 1.24, 0.058, 0.62, 0xfff4dd, 'white');
    lens.target = { kind: 'light', d: fixture };
    solid.push(lens);
    lights.push(lens);
  }
  solid.push(put(0, top / 2, 0.86, 1.71, top, 0.06, seam));
  for (const side of [-1, 1]) {
    solid.push(put(side * 0.86, top / 2, 0, 0.05, top, 1.8, seam));
    for (let i = -1; i <= 1; i++) {
      put(side * 0.83, top / 2, i * 0.575, 0.03, top - 0.12, 0.564, i ? steel : 0x986548, i ? 'steel' : 'oak');
    }
    put(side * 0.807, 0.11, 0, 0.03, 0.17, 1.75, steel, 'steel');
    put(side * 0.737, 0.95, 0, 0.049, 0.049, 1.47, steel, 'steel');
    for (const v of [-0.62, 0.62]) put(side * 0.78, 0.95, v, 0.08, 0.036, 0.037, seam);
    put(side * 0.802, top / 2, 0.78, 0.034, top - 0.26, 0.04, 0xffedd5, 'white');
    // Cabin shutters travel just inside the landing leaves. Slide into
    // pockets without extending through the shaft into adjacent flats.
    const width = 0.84 * (1 - cab.gate);
    if (width > 0.002) {
      const door = put(side * (0.84 - width / 2), top / 2, -0.877, width, top, 0.055, steel, 'steel');
      if (cab.rider) solid.push(door);
    }
  }
  put(-0.2, top / 2, 0.814, 1.19, top - 0.16, 0.04, 0x996543, 'oak');
  put(0.61, top / 2, 0.814, 0.4, top - 0.16, 0.04, steel, 'steel');
  put(-0.2, 1.54, 0.78, 1.1, 0.91, 0.045, 0x42494c);
  put(-0.2, 1.54, 0.749, 1.06, 0.87, 0.032, 0x98acb0, 'satin');
  put(-0.2, 0.95, 0.683, 1.12, 0.05, 0.053, steel, 'steel');
  for (const s of [-1, 1]) put(-0.2 + s * 0.48, 0.95, 0.75, 0.037, 0.035, 0.11, seam);
  put(0, 0.11, 0.773, 1.62, 0.16, 0.037, steel, 'steel');
  put(0.584, 1.39, 0.761, 0.334, 0.958, 0.064, seam);
  controlPanel(house, cab, x + 0.584, y + 1.39, z + 0.723, Math.max(0, Math.round((y - p.y0) / p.sH)));
}
