import * as THREE from 'three';
import { interiorFinish } from './interior-finishes.js';
import { officeSurface } from './room-detail/office/surfaces.js';

// Shared unit meshes. Round only soft edges and keep their original bounds.
function cushion() {
  const shape = new THREE.BoxGeometry(1, 1, 1, 3, 3, 3);
  const { position, normal } = shape.attributes;
  const delta = new THREE.Vector3(), core = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    delta.fromBufferAttribute(position, i);
    core.copy(delta).set(Math.sign(delta.x) * 0.39, Math.sign(delta.y) * 0.39, Math.sign(delta.z) * 0.39);
    delta.set(Math.abs(delta.x) > 0.4 ? delta.x : 0, Math.abs(delta.y) > 0.4 ? delta.y : 0,
      Math.abs(delta.z) > 0.4 ? delta.z : 0).normalize();
    normal.setXYZ(i, delta.x, delta.y, delta.z);
    core.addScaledVector(delta, 0.11);
    position.setXYZ(i, core.x, core.y, core.z);
  }
  return shape;
}

export const shapes = {
  fabric: cushion(),
  round: new THREE.CylinderGeometry(0.5, 0.5, 1, 16),
  leaf: new THREE.SphereGeometry(0.5, 9, 6),
  bar: new THREE.CylinderGeometry(0.5, 0.5, 1, 16).rotateZ(Math.PI / 2),
  spindle: new THREE.CylinderGeometry(0.5, 0.5, 1, 16).rotateX(Math.PI / 2),
  plastic: cushion(),
};

const surfaces = {};
export function surface(key) {
  if (surfaces[key]) return surfaces[key];
  if (typeof document === 'undefined') return;
  const finish = interiorFinish(key) ?? officeSurface(key);
  if (finish) return surfaces[key]=finish;
  if (key === 'bar' || key === 'spindle' || key === 'plastic') {
    const soft = key === 'plastic';
    return surfaces[key] = new THREE.MeshPhongMaterial({
      specular: soft ? 0x484338 : 0xd4c9ad, shininess: soft ? 31 : 58,
      emissive: soft ? 0x0c0a08 : 0x241e18,
    });
  }
  let seed = 43;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const g = canvas.getContext('2d');
  const fill = (colour, x = 0, y = 0, w = 256, h = 256) => {
    g.fillStyle = colour;
    g.fillRect(x, y, w, h);
  };
  if (key === 'roller') {
    const grad=g.createLinearGradient(0,0,0,256);
    for (const [t,col] of [[0,'#aba8a1'],[.11,'#e5e3de'],[.5,'#fffcf6'],[.95,'#f5f4ed'],[1,'#c6c3b9']])
      grad.addColorStop(t,col);
    fill(grad);
    for (let i=0;i<256;i+=3) {
      fill('#6d675418',0,i,256,1);
      fill('#fffdf232',i,0,1,256);
    }
    for (const x of [3,252]) fill('#72685857',x,0,1,256);
    fill('#6e64474a',0,247,256,1);
  } else if (key === 'bounce') {
    const glow = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    glow.addColorStop(0, '#ffffff28');
    glow.addColorStop(.52, '#ffffff12');
    glow.addColorStop(1, '#ffffff00');
    fill(glow);
    return surfaces[key] = new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, opacity: .43,
    });
  } else if (key === 'contact') {
    for (let i = 0; i < 22; i++) fill('#ffffff09', i, i, 256 - 2 * i, 256 - 2 * i);
  } else if (key === 'steel' || key === 'satin') {
    const grad = g.createLinearGradient(0, 0, 253, key === 'steel' ? 45 : 147);
    const stops = key === 'steel'
      ? ['#898989', '#eeeeee', '#b1b1b1', '#999999', '#cccccc', '#fafafa', '#959595']
      : ['#95989a', '#ccd5d7', '#e5e9e9', '#afb8b9', '#878e94', '#d2dadb', '#a8afb1'];
    stops.forEach((v, i) => grad.addColorStop(i / (stops.length - 1), v));
    fill(grad);
    if (key === 'steel') for (let i = 0; i < 980; i++)
      fill(random() < 0.5 ? '#ffffff12' : '#2d262611', random() * 320 - 64, random() * 256, 68, 0.85);
  } else if (key === 'rubber') {
    fill('#b4b4b4');
    for (let x = 8; x < 256; x += 16) for (let y = 8; y < 256; y += 16) {
      for (const [dy, col] of [[1, '#636363'], [-1, '#dedede'], [0, '#bdbdbd']]) {
        g.beginPath();
        g.arc(x, y + dy, 5.2, 0, Math.PI * 2);
        g.fillStyle = col;
        g.fill();
      }
    }
  } else if (key === 'fabric' || key === 'rug') {
    fill('#f1ece5');
    if (key === 'rug') {
      for (const k of [3, 6, 16, 20]) {
        g.strokeStyle = '#6f5849';
        g.lineWidth = k === 6 ? 3 : 1;
        g.strokeRect(k, k, 256 - k * 2, 256 - k * 2);
      }
      g.translate(128, 128);
      g.rotate(Math.PI / 4);
      for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) {
        if (Math.abs(i) + Math.abs(j) > 4) continue;
        const x = i * 32, y = j * 32;
        fill((i + j) % 2 ? '#a28878' : '#6a5646', x - 9, y - 9, 18, 18);
        fill('#ede8d3', x - 6, y - 6, 12, 12);
        fill('#96705f', x - 3, y - 3, 6, 6);
      }
      g.resetTransform();
    }
    for (let i = 0; i < 256; i += 2) {
      fill('#6d4d2922', 0, i, 256, 1);
      fill('#6d4d291a', i, 0, 1, 256);
    }
    for (let i = 0; i < 6000; i++) fill('#302c2119', random() * 256, random() * 256, 2.5, 1);
  } else if (key === 'print' || key === 'lake') {
    const lake = key === 'lake';
    fill(lake ? '#afcfd6' : '#edd6a6');
    g.beginPath();
    g.ellipse(lake ? 88 : 161, 71, 19, 33, 0, 0, 2 * Math.PI);
    g.fillStyle = lake ? '#fff1cf' : '#d7794c';
    g.fill();
    const hills = lake ? ['#849dac','#68879a','#526d77','#354e57'] : ['#cb9c74','#aa7259','#678585','#3c5a62','#263f43'];
    for (const [i, colour] of hills.entries()) {
      for (let x = 0; x < 256; x++) {
        const y = 111 + i * 29 + Math.sin(x / 47 + i * 1.6) * 22 + Math.sin(x / 14) * 4;
        fill(colour, x, y + random() * 2, 1, 200);
        if (i < 3 || random() > 0.16) continue;
        const h = random() * 40 + 9;
        for (let j = 0; j < h; j++) fill(colour, x - j * 0.16, y + j - h + 4, j * 0.32 + random(), 1.1);
      }
    }
    if (lake) {
      fill('#6d99ac', 0, 214, 256, 42);
      for (let i = 0; i < 124; i++) fill('#ffecc779', random() * 256, 215 + random() * 41, 5 + random() * 17, 1);
    }
  } else return;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  surfaces[key] = key === 'contact'
    ? new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
    : new THREE.MeshLambertMaterial({ map, emissive: 0x141414 });
  return surfaces[key];
}
