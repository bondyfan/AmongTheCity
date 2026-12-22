// Retain the game's grip, pose and knock-down rules. A second instance batch
// rolls all wheels, including the smaller steering pair, by ground distance.
import * as T from 'three';
import { mergeGeometries } from '../libs/BufferGeometryUtils.js';
import { Prams } from './pedpropdraw.js';
import { PROP } from './pedprops.js';
import { PLAYER_SCALE as K } from './config.js';
import { Sink, C } from './bikeparts.js';
import { bikeMaterial } from './bikemodel.js';

const front = -0.32,
  rear = 0.275;
const local = new T.Matrix4(),
  base = new T.Matrix4(),
  wheel = new T.Matrix4();
const tint = new T.Color();

function frame() {
  const s = new Sink();
  // Crossed aluminium chassis, basket, leather push bar.
  s.box(0, 0.27, -0.015, 0.35, 0.095, 0.36, C.dark);
  s.box(0, 0.316, -0.015, 0.37, 0.017, 0.39, C.steel);
  for (const x of [-0.208, 0.208]) {
    s.path(
      [
        [x, 0.14, rear],
        [x, 0.49, -0.18],
        [x, 0.59, -0.185],
      ],
      0.018,
      C.steel,
    );
    s.path(
      [
        [x, 0.105, front],
        [x, 0.46, 0.115],
        [x, 0.55, 0.215],
        [x, 1.065, 0.615],
      ],
      0.018,
      C.chrome,
    );
    s.tube([x - 0.02, 0.35, -0.02], [x + 0.02, 0.35, -0.02], 0.042, C.dark, 0, 12);
    s.tube([x, 0.92, 0.5], [x, 1.065, 0.615], 0.021, C.saddle);
  }
  s.tube([-0.24, 1.065, 0.615], [0.24, 1.065, 0.615], 0.024, C.saddle, 0, 10);
  s.tube([-0.245, 0.14, rear], [0.245, 0.14, rear], 0.014, C.dark);
  s.tube([-0.245, 0.105, front], [0.245, 0.105, front], 0.014, C.dark);
  return s.build();
}

// Rounded waterproof carrycot, a light piping strip and an arched hood.
function cot() {
  const pieces = [frame()];
  const add = (g, hex, paint = 0) => {
    const part = g.index ? g.toNonIndexed() : g;
    part.deleteAttribute('uv');
    const n = part.attributes.position.count;
    const c = new T.BufferAttribute(new Float32Array(3 * n), 3);
    tint.setHex(hex);
    for (let i = 0; i < n; i++) c.setXYZ(i, tint.r, tint.g, tint.b);
    part.setAttribute('color', c);
    part.setAttribute('paint', new T.BufferAttribute(new Float32Array(n).fill(paint), 1));
    pieces.push(part);
  };
  const path = new T.Shape();
  path.moveTo(-0.2, -0.295);
  path.quadraticCurveTo(-0.2, -0.382, -0.113, -0.382);
  path.lineTo(0.113, -0.382);
  path.quadraticCurveTo(0.2, -0.382, 0.2, -0.295);
  path.lineTo(0.2, 0.295);
  path.quadraticCurveTo(0.2, 0.382, 0.113, 0.382);
  path.lineTo(-0.113, 0.382);
  path.quadraticCurveTo(-0.2, 0.382, -0.2, 0.295);
  path.closePath();
  const shell = (y, depth, r) =>
    new T.ExtrudeGeometry(path, { depth, bevelSize: r, bevelThickness: r, bevelSegments: 3, curveSegments: 5 })
      .rotateX(-Math.PI / 2)
      .translate(0, y, -0.04);
  add(shell(0.555, 0.19, 0.024), 0xfafafa, 1);
  add(shell(0.731, 0.009, 0.027), 0xe8dfce);
  add(shell(0.553, 0.016, 0.018), C.dark);
  add(shell(0.771, 0.008, 0.006), 0xe8dfce);
  const canopy = new T.CylinderGeometry(0.272, 0.272, 0.445, 18, 1, false, -0.54, 2.13)
    .rotateZ(Math.PI / 2)
    .rotateX(-Math.PI / 2)
    .translate(0, 0.765, -0.18);
  add(canopy, 0xffffff, 1);
  for (const a of [-1.4, -0.78, -0.18, 0.505]) {
    const trim = new T.CylinderGeometry(0.005, 0.005, 0.451, 6).rotateZ(Math.PI / 2);
    trim.translate(0, 0.765 + 0.271 * Math.cos(a), -0.18 + 0.271 * Math.sin(a));
    add(trim, a > 0.4 ? 0xdbcab0 : 0x473b3a);
  }
  return mergeGeometries(pieces);
}

function rim() {
  const s = new Sink();
  const pts = Array.from({ length: 25 }, (_, i) => [
    0,
    0.853 * Math.cos((i * Math.PI) / 12),
    0.853 * Math.sin((i * Math.PI) / 12),
  ]);
  s.path(pts, 0.147, C.tyre, 0, 8);
  s.path(
    pts.map(([x, y, z]) => [x, y * 0.826, z * 0.826]),
    0.045,
    C.chrome,
  );
  for (let i = 0; i < 24; i += 4) s.tube([0, 0, 0], pts[i], 0.073, C.dark);
  s.tube([-0.18, 0, 0], [0.18, 0, 0], 0.22, C.chrome, 0, 12);
  return s.build();
}

export class StreetPrams extends Prams {
  constructor(scene, world) {
    super(scene);
    this.world = world;
    this.travel = new WeakMap();
    this.mesh.geometry.dispose();
    this.mesh.geometry = cot();
    this.mesh.material.dispose();
    const material = bikeMaterial().clone();
    material.metalness = 0.08;
    material.roughness = 0.71;
    material.onBeforeCompile = bikeMaterial().onBeforeCompile;
    material.customProgramCacheKey = bikeMaterial().customProgramCacheKey;
    this.mesh.material = material;
    const m = (this.wheels = new T.InstancedMesh(rim(), material, this.mesh.instanceMatrix.count * 4));
    m.count = 0;
    m.frustumCulled = false;
    m.castShadow = true;
    m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(m);
  }

  update(peds) {
    super.update(peds);
    const wheels = this.wheels;
    wheels.visible = this.enabled && this.mesh.count > 0;
    if (!wheels.visible) return;
    let n = 0;
    for (const p of peds) {
      if (p.prop !== PROP.PRAM || n >= this.mesh.count) continue;
      const { pramX: x, pramZ: z, pramY: y, pramH: h } = p;
      let s = this.travel.get(p);
      if (!s) this.travel.set(p, (s = { x, z, d: 0 }));
      const dist = Math.hypot(s.x - x, s.z - z);
      if (dist < 1) s.d += dist;
      s.x = x;
      s.z = z;
      const dx = Math.sin(h) * K,
        dz = Math.cos(h) * K;
      const yf = this.world.supportY(x + front * dx, z + front * dz, y + 0.29);
      const yr = this.world.supportY(x + rear * dx, z + rear * dz, y + 0.29);
      this.mesh.getMatrixAt(n, base);
      if (Math.abs(yf - y) < 0.28 && Math.abs(yr - y) < 0.28) {
        base.setPosition(x, (rear * yf - front * yr) / (rear - front), z);
        base.multiply(local.makeRotationX(Math.atan2(yf - yr, (rear - front) * K)));
        this.mesh.setMatrixAt(n, base);
      }
      for (let j = 0; j < 4; j++) {
        const r = j < 2 ? 0.14 : 0.105;
        local.makeRotationX(-s.d / (r * K)).scale(scale.setScalar(r));
        local.setPosition(j % 2 ? 0.24 : -0.24, r, j < 2 ? rear : front);
        wheels.setMatrixAt(n * 4 + j, wheel.multiplyMatrices(base, local));
      }
      n++;
    }
    wheels.count = n * 4;
    wheels.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.wheels.removeFromParent();
    this.wheels.geometry.dispose();
    this.wheels.dispose();
    this.mesh.dispose();
    super.dispose();
  }
}
const scale = new T.Vector3();
