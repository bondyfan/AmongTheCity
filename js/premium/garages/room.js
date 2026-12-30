import * as T from 'three';
import { shopBatch } from '../../stores/alza/batch.js';
import { dimmer, indoorNight } from '../../indoor-light/core.js';
import { edge, depth, height, bays, bench } from './layout.js';

const ice = 0xe7f7ff, graphite = 0x27323b, rail = 0x596573, stripe = 0xfda94d;
const width = edge * 2;

function signage() {
  const canvas = document.createElement('canvas'), tiles = {};
  canvas.width = canvas.height = 512;
  const g = canvas.getContext('2d');
  function label(key, x, y, w, h, bg, foreground, size) {
    g.fillStyle = bg;
    g.fillRect(x, y, w, h);
    g.font = '900 ' + size + 'px Arial';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = foreground;
    g.fillText(key, x + w / 2, y + h * .53, w - 12);
    tiles[key] = [(x+2)/512, 1-(y+h-2)/512, (x+w-2)/512, 1-(y+2)/512];
  }
  for (const { number, index } of bays)
    label(number, index % 5 * 102, Math.floor(index / 5) * 112, 102, 112, '#16242e', '#ffbc68', 67);
  label('VÝCHOD', 0, 224, 512, 128, '#08765c', 'white', 88);
  label('DÍLNA', 0, 352, 512, 160, '#16242e', '#ffbc68', 105);
  return { canvas, tiles };
}

function slab(group, boxes) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const c = canvas.getContext('2d');
  c.scale(1024 / width, 1024 / depth);
  c.translate(edge, depth);
  c.fillStyle = '#363f4b';
  c.fillRect(-edge, -depth, width, depth);
  for (let i = 0; i < 10; i++) for (let j = 0; j < 12; j++) {
    c.fillStyle = (i + j) % 3 ? '#626973' : '#646b74';
    c.fillRect(-edge + i * width / 10, -2 - 2 * j, width / 10 - .016, 1.98);
  }
  for (const { x, z, side, number } of bays) {
    const light = c.createRadialGradient(x, z, .6, x, z, 3.8);
    light.addColorStop(0, 'rgba(230,246,255,.25)');
    light.addColorStop(1, 'rgba(230,246,255,0)');
    c.fillStyle = light;
    c.fillRect(x - 3.8, z - 3.8, 7.6, 7.6);
    c.strokeStyle = '#c9d2d7';
    c.lineWidth = .065;
    c.strokeRect(x - 3, z - 1.66, 6, 3.32);
    c.fillStyle = '#ffb058';
    c.fillRect(x - side * 3, z - 1.67, side * .56, .13);
    c.fillRect(x - side * 3, z + 1.54, side * .56, .13);
    c.save();
    c.translate(side * 2.08, z);
    c.rotate(side * Math.PI / 2);
    c.textAlign = 'center';
    c.font = 'bold .56px Arial';
    c.fillText(number, 0, .18);
    c.restore();
  }
  // Diffuse tyre and underbody contact stays fixed throughout the visit.
  for (const { x, z, w, d } of [...boxes, bench]) {
    for (let i = 12; i >= 0; i--) {
      const t = i * .04 - .25;
      c.fillStyle = 'rgba(8,12,17,' + (.145 - .011 * i) + ')';
      c.beginPath();
      c.roundRect(x - w/2 - t, z - d/2 - t, w + 2*t, d + 2*t, .34);
      c.fill();
    }
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const floor = new T.Mesh(new T.PlaneGeometry(width, depth), new T.MeshBasicMaterial({ map }));
  floor.onBeforeRender = () => floor.material.color.setScalar(dimmer(indoorNight.value));
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = -depth / 2;
  group.add(floor);
}

function fittings({ box, print, rod }) {
  // Ribbed shutter and an illuminated pedestrian exit.
  box(0, 1.62, -.061, 4.35, 3.24, .12, rail);
  for (let i = 0; i < 16; i++) box(0, .1 + i * .2, -.13, 4.24, .022, .026, graphite);
  for (const side of [-1, 1]) {
    box(side * 2.22, 1.7, -.16, .14, 3.4, .14, graphite);
    box(side * 2.22, .62, -.24, .09, 1.2, .015, stripe);
  }
  print('VÝCHOD', 0, 2.76, -.18, 1.65, .41, Math.PI);
  box(0, 3.15, -.17, 1.8, .045, .15, ice, 0, 4);
  const z = bench.z;
  box(0, .46, z, bench.w, .92, .8, graphite);
  box(0, .96, z, bench.w, .085, .94, 0xa9774a);
  box(0, 1.64, z - .36, 3.36, 1.28, .09, rail);
  for (const side of [-1, 1]) for (let j = 0; j < 4; j++) {
    box(side * 1.07, .19 + .2*j, z + .413, 1.07, .176, .038, 0xa33b2a);
    box(side * 1.07, .22 + .2*j, z + .448, .66, .032, .046, 0xb6b8bf);
  }
  for (let j = 0; j < 9; j++) {
    const x = .19 * j - 1.2;
    rod([x, 1.45, z-.27], [x, 1.96 - .04*j, z-.27], .032, ice);
    box(x, 1.4, z-.27, .066, .18, .066, j % 3 ? stripe : graphite);
  }
  box(.93, 1.14, z, .72, .27, .42, 0xaf3528);
  box(.93, 1.29, z, .75, .052, .46, graphite);
  box(0, 2.29, z-.07, 3.43, .082, .74, graphite);
  box(0, 2.235, z+.2, 3.08, .04, .06, ice, 0, 4);
  print('DÍLNA', 0, 2.91, z-.39, 2.15, .67);
}

export function buildRoom(scene, boxes) {
  const group = new T.Group();
  scene.add(group);
  const layout = { edge, height, split: -depth, clerkX: 0, deskZ: -depth / 2 };
  scene.userData.interiorVisit = { pickup: { group, layout } };
  const batch = shopBatch(group, signage(), 'Garáž');
  const { box, rod, print } = batch;
  box(0, height+.05, -depth/2, width, .1, depth, graphite);
  for (const side of [-1, 1]) {
    const x = side * edge, z = (side - 1) * depth / 2;
    box(x + side*.05, height/2, -depth/2, .1, height, depth, 0xadb5bd);
    box(0, height/2, z+side*.05, width, height, .1, 0x9ca7b0);
    box(x - side*.02, .54, -depth/2, .04, 1.08, depth, graphite);
    box(0, .54, z-side*.02, width, 1.08, .04, graphite);
    box(x - side*.04, 1.18, -depth/2, .025, .16, depth, stripe);
    box(0, 1.18, z-side*.04, width, .16, .025, stripe);
    rod([side*1.72, 3.38, 0], [side*1.72, 3.38, -depth], .09, 0xb84030);
    box(side*1.1, 3.44, -depth/2, .14, .09, depth, rail);
    box(side*1.1, 3.38, -depth/2, .085, .036, depth, ice, 0, 3);
  }
  for (const { x, z, side, number } of bays) {
    print(number, side * (edge-.04), 2.17, z, 1.12, 1.22, -side*Math.PI/2);
    box(side*(edge-.1), height/2, z+2, .2, height, .28, rail);
    box(side*(edge-.17), .56, z+2, .16, 1.12, .29, stripe);
    box(x, 3.7, z+2, width/2, .37, .22, rail);
    for (const a of [-1, 1]) {
      box(x, 3.47, z + a*1.27, 4.9, .09, .2, rail);
      box(x, 3.415, z + a*1.27, 4.78, .032, .132, ice, 0, 4);
    }
  }
  fittings(batch);
  batch.finish();
  slab(group, boxes);
  return () => {
    group.removeFromParent();
    for (const mesh of group.children) {
      mesh.geometry.dispose();
      mesh.material.map?.dispose();
      mesh.material.dispose();
    }
    group.clear();
    delete scene.userData.interiorVisit;
  };
}
