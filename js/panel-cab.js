import * as THREE from 'three';
import { planToWorld } from './interiors.js';
import { interiorMirror } from './interior-mirror.js';

const steel = 0xc3bfb6, seam = 0x34312b;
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
  for (const [t, c] of [[0,'#746e65'],[0.35,'#c7c1b6'],[0.8,'#aaa59a'],[1,'#7c776e']])
    metal.addColorStop(t, c);
  g.fillStyle = metal;
  g.fillRect(0, 0, 256, 768);
  for (let j = 0; j < 768; j++) {
    g.fillStyle = j % 3 ? '#ffffff10' : '#382c2113';
    g.fillRect((j * 171) % 310 - 120, j, 168, 1);
  }
  for (const x of [10, 246]) for (const y of [10, 758]) {
    g.fillStyle = '#423934';
    g.beginPath();
    g.arc(x, y, 5, 0, 2 * Math.PI);
    g.fill();
    g.fillStyle = '#e2d9c9';
    g.fillRect(x - 3, y - 1, 6, 2);
  }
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
    const cap = g.createLinearGradient(u, v - step * .4, u, v + step * .4);
    cap.addColorStop(0, '#fffbea');
    cap.addColorStop(.58, '#a69d8f');
    cap.addColorStop(1, '#e1d6c6');
    for (const [r, fill] of [[0.45, '#262521'], [0.41, on ? '#ffbb45' : '#d8d1c6'], [0.35, '#524b41'], [0.31, cap]]) {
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
  cab.mirror?.dispose();
  cab.mirror = null;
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
  put(0, -0.035, 0, 1.8, 0.1, 1.86, 0x69625b, 'rubber');
  put(0, top, 0, 1.8, 0.08, 1.84, 0x847f73, 'brushed');
  put(0, top - 0.059, 0, 1.39, 0.044, 0.93, seam);
  put(0, top - 0.074, 0, 1.35, 0.041, 0.89, steel, 'brushed');
  const fixture = { id: 'cab' + cab.id, room: true, cab };
  if (house.read(fixture).hp > 0) {
    const lens = put(0, top - 0.094, 0, 1.31, 0.044, 0.85, 0xfff4dd, 'diffuser');
    put(0, 0.018, 0, 1.52, 0.002, 1.57, 0xffc48a, 'bounce');
    lens.target = { kind: 'light', d: fixture };
    solid.push(lens);
    lights.push(lens);
  }
  solid.push(put(0, top / 2, 0.86, 1.71, top, 0.06, seam));
  for (const side of [-1, 1]) {
    solid.push(put(side * 0.86, top / 2, 0, 0.05, top, 1.8, seam));
    put(side * 0.83, top / 2, 0, 0.03, top - 0.12, 1.18, 0xb67346, 'veneer');
    for (const v of [-0.73, 0.73])
      put(side * 0.83, top / 2, v, 0.034, top - 0.12, 0.257, steel, 'brushed');
    put(side * 0.807, 0.11, 0, 0.03, 0.17, 1.75, steel, 'brushed');
    put(side * 0.737, 0.95, 0, 0.049, 0.049, 1.47, steel, 'spindle');
    put(side * 0.813, 0.898, 0, 0.003, 0.086, 1.49, 0x281b12, 'contact');
    for (const v of [-0.62, 0.62]) {
      put(side * 0.78, 0.95, v, 0.08, 0.036, 0.037, steel, 'bar');
      put(side * 0.807, 0.95, v, 0.019, 0.076, 0.076, steel, 'bar');
    }
    // Cabin shutters travel just inside the landing leaves. Slide into
    // pockets without extending through the shaft into adjacent flats.
    const width = 0.84 * (1 - cab.gate);
    if (width > 0.002) {
      const door = put(side * (0.84 - width / 2), top / 2, -0.877, width, top, 0.055, steel, 'brushed');
      put(side * (0.84 - width + .007), top / 2, -.845, .014, top, .012, seam);
      if (cab.rider) solid.push(door);
    }
  }
  put(-0.2, top / 2, 0.814, 1.19, top - 0.16, 0.04, 0xba7545, 'veneer');
  put(0.61, top / 2, 0.814, 0.4, top - 0.16, 0.04, steel, 'brushed');
  put(-0.2, 1.51, 0.79, 1.18, 1.04, 0.005, 0x321f10, 'contact');
  put(-0.2, 1.54, 0.767, 1.12, 0.93, 0.045, steel, 'brushed');
  put(-0.2, 1.54, 0.743, 1.072, 0.882, 0.01, seam);
  if (typeof document !== 'undefined') {
    const mirror = cab.mirror ??= interiorMirror(house.m.group, p.fr.yaw, 1.06, 0.87);
    const q = planToWorld(p.fr, x - 0.2, z + 0.734, {});
    mirror.position.set(q.x, y + 1.54, q.z);
    mirror.visible = true;
    mirror.invalidate();
  }
  put(-0.2, 0.895, 0.79, 1.18, 0.113, 0.005, 0x23170e, 'contact');
  put(-0.2, 0.95, 0.683, 1.12, 0.05, 0.05, steel, 'bar');
  for (const s of [-1, 1]) {
    put(-0.2 + s * 0.48, 0.95, 0.75, 0.037, 0.037, 0.11, steel, 'spindle');
    put(-0.2 + s * 0.48, 0.95, 0.783, 0.074, 0.074, 0.023, steel, 'spindle');
  }
  put(0, 0.11, 0.773, 1.62, 0.16, 0.037, steel, 'brushed');
  put(0.584, 1.39, 0.761, 0.334, 0.958, 0.064, seam);
  controlPanel(house, cab, x + 0.584, y + 1.39, z + 0.723, Math.max(0, Math.round((y - p.y0) / p.sH)));
}
