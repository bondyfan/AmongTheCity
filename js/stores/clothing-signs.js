import * as T from 'three';
import { clothingPlaces, doorAt } from './clothing.js';
import { storeColors, lettering, paint } from './boutique-sign.js';
import { atlasMark } from '../wordmarkatlas.js';
import { shopIdentity, shopMark } from './shop-sign.js';
import { region } from '../regions.js';

// The shopping centre already has glazed shop fronts. For street branches
// hang the entrance on the nearest exterior wall facing the surveyed point.
const models = new Map(),
  doors = new Map();
const panels = new Map();
function boutiquePanel(name) {
  if (!panels.has(name)) {
    const { ink, paper } = storeColors(name);
    const mark = region().czech && shopMark(shopIdentity({n:name,u:'clothes'},'shop'));
    const mat = mark && atlasMark(mark,mark.label);
    panels.set(name,mat || new T.MeshBasicMaterial({map:lettering(name,ink,paper,114),toneMapped:false}));
  }
  return panels.get(name);
}
let glass, frame, unit, rect;
function displayWindow() {
  return paint(768, 512, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#534033');
    bg.addColorStop(0.3, '#e4c49b');
    bg.addColorStop(0.7, '#ad8869');
    bg.addColorStop(1, '#51473e');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#6b4c39';
    g.lineWidth = 4;
    for (let i = 0; i < 28; i++) {
      const x = i * 28;
      g.beginPath();
      g.moveTo(x, 512);
      g.lineTo(384 + (x - 384) * 0.5, 340);
      g.stroke();
    }
    for (let i = 0; i < 5; i++) {
      g.fillStyle = '#fffbde';
      g.fillRect(75 + 148 * i, 27, 73, 4);
      g.fillStyle = '#98826a';
      g.fillRect(65 + 147 * i, 56, 95, 2);
    }
    g.fillStyle = '#322922';
    g.fillRect(0, 182, w, 6);
    for (let i = 0; i < 36; i++) {
      if (i > 11 && i < 24) continue;
      const x = i * 22 - 5;
      g.strokeStyle = '#423831';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(x, 182);
      g.lineTo(x, 215);
      g.stroke();
      g.fillStyle = ['#354257', '#b05432', '#dfb67c', '#f0e2d2', '#47352e', '#7c343c'][Math.floor(i / 4) % 6];
      g.beginPath();
      g.moveTo(x - 3, 196);
      g.lineTo(x + 40, 218);
      g.lineTo(x + 53, 263);
      g.lineTo(x + 23, 269);
      g.lineTo(x + 16, 350);
      g.lineTo(x - 19, 350);
      g.closePath();
      g.fill();
      g.strokeStyle = '#0002';
      g.stroke();
    }
    for (const x of [0, 568]) {
      g.fillStyle = '#624b39';
      g.fillRect(x, 383, 200, 75);
      for (let j = 0; j < 4; j++)
        for (let k = 0; k < 4; k++) {
          g.fillStyle = ['#424350', '#af7562', '#393334', '#fbe3c2'][j];
          g.fillRect(x + 48 * j, 373 - k * 12, 43, 10);
        }
    }
    g.fillStyle = '#28394877';
    g.fillRect(0, 0, w, h);
    for (const x of [-80, 300, 570]) {
      g.fillStyle = '#c2d6e72e';
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + 154, 0);
      g.lineTo(x - 35, h);
      g.lineTo(x - 189, h);
      g.fill();
    }
    if (!region().czech) {
      g.fillStyle = '#efebe3';
      g.fillRect(456, 190, 84, 86);
      g.fillStyle = '#2d302f';
      g.font = 'bold 14px Arial';
      g.fillText('OTEVŘENO', 458, 219);
      g.font = '16px Arial';
      g.fillText('VSTUP', 470, 250);
      return;
    }
    // Sandblasted safety markings on the sliding panes. No invented hours.
    g.fillStyle = '#f9fbefe3';
    for (const x of [198,390]) {
      g.fillRect(x,249,180,4);
      for (let i=0;i<12;i++) g.fillRect(x+15*i,259,10,5);
    }
    g.strokeStyle = '#fffdf8';
    g.lineWidth = 3;
    for (const s of [-1,1]) {
      const x=384+s*82;
      g.beginPath();
      g.moveTo(x,209); g.lineTo(x+s*24,209);
      g.moveTo(x+s*15,201); g.lineTo(x+s*24,209); g.lineTo(x+s*15,217);
      g.stroke();
    }
    g.font = 'bold 15px Arial';
    g.fillText('VSTUP', 449, 239);
  });
}

function entrance(name, arch) {
  const key = name + (arch ? ' arch' : '');
  if (models.has(key)) return models.get(key);
  const model = new T.Group();
  model.name = 'Vstup · ' + name;
  unit ??= new T.BoxGeometry();
  rect ??= new T.PlaneGeometry();
  frame ??= new T.MeshStandardMaterial({ color: 0x353639 });
  glass ??= region().czech ? new T.MeshLambertMaterial({ map: displayWindow() })
    : new T.MeshBasicMaterial({ map: displayWindow(), toneMapped: false });
  const bars = [];
  function bar(x, y, z, w, h, d) {
    const m = new T.Matrix4().makeScale(w, h, d);
    m.setPosition(x, y, z);
    bars.push(m);
  }
  for (const x of arch ? [-2, 2] : [-2, -1, 1, 2])
    bar(x, 1.26, 0.035, arch ? 0.18 : 0.064, 2.77, arch ? 0.4 : 0.108);
  const sliding = [];
  for (const x of arch ? [] : [-0.135, 0.135]) {
    const first = bars.length;
    bar(Math.sign(x) * .017, 1.26, .054, .034, 2.5, .108);
    bar(x, 1.14, 0.186, 0.041, 0.56, 0.05);
    for (const y of [0.89, 1.39]) bar(x, y, 0.108, 0.043, 0.039, 0.159);
    for (let i = first; i < bars.length; i++) sliding.push([i, bars[i].elements[12]]);
  }
  model.userData.sliding = sliding;
  for (const y of arch ? [2.53] : [0.06, 2.53]) bar(0, y, 0.034, 4.03, 0.095, 0.15);
  bar(0, 2.91, 0, 4.14, 0.853, 0.205);
  bar(0, 3.376, 0.304, 4.31, 0.119, 1.04);
  const metal = new T.InstancedMesh(unit, frame, bars.length);
  bars.forEach((m, i) => metal.setMatrixAt(i, m));
  model.add(metal);
  const window = new T.Mesh(rect, glass);
  window.receiveShadow = true;
  window.position.set(0, 1.226, 0.016);
  window.scale.set(4, 2.68, 1);
  const logo = new T.Mesh(rect,boutiquePanel(name));
  logo.receiveShadow = true;
  logo.position.set(0, 2.939, 0.13);
  logo.scale.set(4, 0.754, 1);
  model.add(logo);
  if (!arch) model.add(window);
  else {
    const reverse = logo.clone();
    reverse.position.z = -0.13;
    reverse.rotation.y = Math.PI;
    model.add(reverse);
  }
  models.set(key, model);
  return model;
}

export function slideFront(shop, open) {
  const group = doors.get(shop);
  if (!group || group.userData.arch || group.userData.open === open) return;
  group.userData.open = open;
  const metal = group.children[0];
  for (const [i, x] of group.userData.sliding)
    metal.instanceMatrix.array[i * 16 + 12] = x + Math.sign(x) * open;
  metal.instanceMatrix.needsUpdate = true;
}

// A thin shop window can sit between the player and a camera whose end
// point is in clear air. Keep the orbit on the pavement side of the glass.
export function clipShopWindow(tx, ty, tz, eye, fronts = doors.values()) {
  let hide = false;
  for (const front of fronts) {
    const {position, rotation, scale, userData} = front;
    const x = tx - position.x, z = tz - position.z;
    if (userData.arch || Math.abs(x) > 9 || Math.abs(z) > 9 ||
        ty < position.y || ty > position.y + 3.45) continue;
    const sin = Math.sin(rotation.y), cos = Math.cos(rotation.y);
    const depth = x * sin + z * cos;
    const dx = eye.x - tx, dz = eye.z - tz, dy = eye.y - ty;
    const toward = -(dx * sin + dz * cos);
    if (depth <= 0 || toward <= 0 || depth - toward >= .36) continue;
    const t = Math.max(.06, (depth - .36) / toward);
    if (Math.abs((x + t * dx) * cos - (z + t * dz) * sin) > scale.x * 2.16 + .6) continue;
    eye.set(tx + dx * t, ty + dy * t, tz + dz * t);
    if (Math.hypot(dx, dy, dz) * t < 1.15) hide = true;
  }
  return hide;
}

export function scanClothingSigns({ scene, world }, x, z) {
  if (!scene) return;
  for (const p of clothingPlaces()) {
    if (p.floor != null) continue;
    let group = doors.get(p);
    if (Math.abs(p.x - x) > 80 || Math.abs(p.z - z) > 80) {
      if (group) {
        group.removeFromParent();
        group.children[0].dispose();
        doors.delete(p);
      }
      continue;
    }
    if (!world.terrain.ready(p.x, p.z)) continue;
    if (!group || group.userData.arch) {
      const door = doorAt(world.city, p);
      if (group && door.arch) continue;
      if (group) {
        group.removeFromParent();
        group.children[0].dispose();
      }
      group = entrance(p.name, door.arch).clone();
      group.userData.arch = door.arch;
      group.rotation.y = door.yaw;
      group.position.set(door.x, 0, door.z);
      group.scale.x = door.scale;
      scene.add(group);
      doors.set(p, group);
    }
    group.position.y = world.walkY(p.x, p.z);
  }
}
