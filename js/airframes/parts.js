// Fixed components share indexed buffers and vertex colours across the fleet.
// Only moving assemblies need a pivot or a draw of their own.
import * as T from 'three';
import { deferSheet } from '../loading/mobile-sheet.js';

export const tau = Math.PI * 2;
export const sides = [-1, 1];
const up = new T.Vector3(0, 1, 0);
const skin = new T.MeshStandardMaterial({
  vertexColors: true,
  side: T.DoubleSide,
  roughness: 0.48,
  metalness: 0.13,
});
const glass = new T.MeshStandardMaterial({
  vertexColors: true,
  side: T.FrontSide,
  roughness: 0.12,
  transparent: true,
  opacity: 0.38,
  depthWrite: false,
  metalness: 0.32,
  envMapIntensity: 1.4,
});
skin.userData.aircraft=glass.userData.aircraft=true;
const glow = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });
const distant = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });

export class Parts {
  pos = [];
  rgb = [];
  idx = [];

  add(c, g) {
    const p = g.attributes.position;
    const i = this.pos.length / 3;
    this.pos.push(...p.array);
    const color = new T.Color(c);
    for (let j = 0; j < p.count; j++) this.rgb.push(color.r, color.g, color.b);
    for (const k of g.index.array) this.idx.push(k + i);
    return this;
  }
  box(c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    return this.add(c, new T.BoxGeometry(w, h, d).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z));
  }
  oval(c, x, y, z, w, h, d, n = 12) {
    return this.add(c, new T.SphereGeometry(1, n, n / 2).scale(w, h, d).translate(x, y, z));
  }
  rod(c, r, a, b, end = r, n = 8, open = false) {
    const mid = new T.Vector3(...a).lerp(new T.Vector3(...b), 0.5);
    const v = new T.Vector3(...b).sub(new T.Vector3(...a));
    const g = new T.CylinderGeometry(end, r, v.length(), n, 1, open);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up, v.normalize()));
    return this.add(c, g.translate(mid.x, mid.y, mid.z));
  }
  line(c, r, p, n = 6) {
    for (let i = 1; i < p.length; i++) this.rod(c, r, p[i - 1], p[i], r, n, true);
    return this;
  }
  // Surface sampled at parameter stations. Shared indices give smooth normals
  // inside a panel and a distinct edge at a chine, lip or hinge.
  patch(c, width, rows, point, flip = false) {
    const base = this.pos.length / 3,
      color = new T.Color(c);
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= width; i++) {
        this.pos.push(...point(i / width, j / rows, i, j));
        this.rgb.push(color.r, color.g, color.b);
        if (i && j) {
          const d = base + j * (width + 1) + i,
            a = d - width - 2,
            b = a + 1,
            e = d - 1;
          if (flip) this.idx.push(a, e, b, b, e, d);
          else this.idx.push(a, b, e, b, d, e);
        }
      }
    return this;
  }
  mesh(name, finish = 'skin') {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.rgb, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    const m = new T.Mesh(g, { skin, glass, glow, distant }[finish]);
    m.name = name;
    m.castShadow = m.receiveShadow = finish === 'skin';
    return m;
  }
}

// A panel has one small shared texture. In headless simulations there is no
// canvas, so the structural model and its anchors can still be tested.
export function decal(w, h, draw, lit = false, width = 768) {
  if (typeof document === 'undefined') return new T.Group();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.round((width * h) / w);
  const c = canvas.getContext('2d');
  if (!c) return new T.Group();
  const map = new T.CanvasTexture(canvas);
  // The live flight display has no static recipe and keeps its canvas.
  if (draw) {
    const paint = ctx => draw(ctx, canvas.width, canvas.height);
    if (!deferSheet(map, paint)) paint(c);
  }
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const Mat = lit ? T.MeshBasicMaterial : T.MeshLambertMaterial;
  return new T.Mesh(new T.PlaneGeometry(w, h), new Mat({ map, alphaTest: 0.42, side: T.DoubleSide }));
}

export function lettering(parent, text, color, w, h, x, y, z, side, tilt = 0) {
  const sign = decal(w, h, (c, W, H) => {
    c.fillStyle = color;
    c.font = 'bold ' + Math.floor(H * 0.95) + 'px Arial';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, W / 2, H * 0.54, W);
  });
  sign.rotation.order = 'YXZ';
  sign.rotation.y = (side * Math.PI) / 2;
  sign.rotation.x = tilt;
  sign.position.set(side * x, y, z);
  parent.add(sign);
}

// Move the cutoffs, never the active pilot or the seat carrier.
export function airframe(name, close, far) {
  const group = new T.Group(),
    body = new T.Group(),
    lod = new T.LOD();
  group.name = name;
  group.add(body);
  body.add(lod);
  lod.addLevel(close, 0).addLevel(far, 65, 0.1);
  const empty = new T.Group();
  lod.addLevel(empty, 1600, 0.05);
  close.visible = true;
  far.visible = empty.visible = false;
  return {
    group,
    body,
    quality(low) {
      lod.levels[1].distance = low ? 28 : 65;
      lod.levels[2].distance = low ? 850 : 1600;
    },
  };
}

// Small ambient shadows keep tyres and skids grounded when the low preset
// turns both shadow maps and screen space occlusion off.
const contactMaterial = new T.MeshBasicMaterial({
  transparent: true,
  depthWrite: false,
  vertexColors: true,
  side: T.DoubleSide,
});
contactMaterial.forceSinglePass = true;
export function contactShadow(footprints) {
  const part = new Parts(),
    rgba = [];
  for (const [x, y, z, w, d] of footprints) {
    part.patch(0, 16, 3, (u, r) => {
      rgba.push(0, 0, 0, 0.56 * (1 - r * r) ** 2);
      return [x + w * Math.sin(tau * u) * r, y + 0.014, z + d * Math.cos(tau * u) * r];
    });
  }
  const mesh = part.mesh('Contact shadow', 'glow');
  mesh.geometry.setAttribute('color', new T.Float32BufferAttribute(rgba, 4));
  mesh.material = contactMaterial;
  return mesh;
}
