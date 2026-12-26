import * as T from 'three';
import { mergeGeometries } from '../libs/BufferGeometryUtils.js';
import { PROP } from './pedprops.js';

const colours = [0x9b2643, 0x184977, 0x195d59, 0xe9a323, 0x253040, 0x823c61, 0x447daf, 0xc54325];
const cap = 96;
const up = new T.Vector3(0, 1, 0);
const anchor = new T.Vector3(),
  shaft = new T.Vector3(),
  rot = new T.Quaternion();
const mat = new T.Matrix4(),
  scale = new T.Vector3(),
  colour = new T.Color();

// Eight sewn gores. The material rises a little between rib ends and the
// contrasting binding follows the scalloped outline. Shaft origin is the grip.
function awning(distant = false) {
  const pos = [],
    shade = [],
    idx = [];
  const steps = distant ? 2 : 4;
  const rows = [[0, 1], [0.22, 0.976], [0.4, 0.903], [0.525, 0.798], [0.564, 0.723], [0.572, 0.704]];
  const profile = distant ? [rows[0], rows[2], rows[5]] : rows;
  const stride = profile.length;
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j <= steps; j++) {
      const t = j / steps,
        a = ((i + t) * Math.PI) / 4,
        wave = Math.sin(t * Math.PI);
      let row = 0;
      for (const [radius, height] of profile) {
        const r = radius * (1 - 0.056 * wave * radius);
        pos.push(r * Math.cos(a), height + 0.083 * wave * r * r, r * Math.sin(a));
        const c = row === 5 ? 0.32 : i % 2 ? 0.82 : 1;
        shade.push(c, c, c);
        const k = pos.length / 3 - 1;
        if (row && j) idx.push(k - stride - 1, k - 1, k, k - stride - 1, k, k - stride);
        row++;
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(shade, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function hardware() {
  const hook = new T.TorusGeometry(0.045, 0.013, 6, 12, Math.PI).rotateZ(Math.PI).translate(-0.045, -0.09, 0);
  const parts = [
    hook,
    new T.CylinderGeometry(0.008, 0.009, 1.05, 8).translate(0, 0.52, 0),
    new T.CylinderGeometry(0.017, 0.017, 0.19, 8).translate(0, 0, 0),
  ];
  for (let i = 0; i < 8; i++) {
    const rib = new T.CylinderGeometry(0.004, 0.006, 0.42, 4).rotateZ(-1.28).translate(0.2, 0.807, 0);
    parts.push(rib.rotateY((i * Math.PI) / 4));
  }
  return mergeGeometries(parts);
}

function instance(scene, name, geometry, material) {
  const m = new T.InstancedMesh(geometry, material, cap);
  m.count = 0;
  m.name = name;
  m.instanceMatrix.setUsage(T.DynamicDrawUsage);
  m.frustumCulled = false;
  m.castShadow = true;
  scene.add(m);
  return m;
}

export class RainGear {
  constructor(scene) {
    this.scene = scene;
    this.previous = new Set();
    this.current = new Set();
    this.centres = [];
    this.candidates = [];
    this.wet = false;
  }

  update(dt, rain, walkers, routes, focus) {
    this.wet = rain > (this.wet ? 0.055 : 0.1);
    if (!this.wet && !this.previous.size) return;
    if (!this.cloth) {
      this.cloth = instance(
        this.scene,
        'deštníky',
        awning(),
        new T.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.58,
          side: T.DoubleSide,
        }),
      );
      this.cloth.setColorAt(0, colour);
      this.distant = instance(this.scene, 'vzdálené deštníky', awning(true), this.cloth.material);
      this.distant.castShadow = false;
      this.distant.setColorAt(0, colour);
      this.frame = instance(
        this.scene,
        'rukojeti',
        hardware(),
        new T.MeshStandardMaterial({
          color: 0x363439,
          metalness: 0.45,
          roughness: 0.43,
        }),
      );
    }
    const { previous, current, candidates } = this;
    let n = 0, near = 0, far = 0;
    candidates.length = 0;
    if (this.wet)
      for (const list of [walkers, routes])
        for (const p of list) {
          if (
            p.bike ||
            p.state !== 'walk' ||
            p.pose === 2 ||
            p.prop !== PROP.NONE ||
            p.arch === 'm90' ||
            p.umbrella === false ||
            !p.mesh?.visible ||
            !(p.cit?.parts || p.cit?.compact) ||
            p.cit.state?.actOn
          )
            continue;
          const seed = p.pid >>> 0;
          if (p.umbrella !== true && (seed % 11 === 0 || rain < 0.055 + (0.19 * ((seed >> 3) & 15)) / 15))
            continue;
          candidates.push(p);
        }
    // Keep an existing canopy in close encounters. If the street is
    // crowded, spend the fixed budget on walkers close to the player.
    const range = p => (p.x - focus.x) ** 2 + (p.z - focus.z) ** 2;
    const priority = p => Math.floor(range(p) / 400) - Number(previous.has(p));
    candidates.sort((a, b) => priority(a) - priority(b) || (a.pid >>> 0) - (b.pid >>> 0));
    for (const p of candidates) {
      if (n >= cap) break;
      const c = p.cit, seed = p.pid >>> 0, d2 = range(p);
      const k = p.mesh.scale.x,
        H = p.headTop || c.headTop || 1.76;
      const h = p.heading,
        sn = Math.sin(h),
        cs = Math.cos(h);
      const cx = p.x + k * (0.135 * cs - 0.14 * sn),
        cz = p.z + k * (-0.135 * sn - 0.14 * cs);
      const top = p.mesh.position.y + (H + 0.37) * k;
      let clear = true;
      for (let i = 0; i < n; i++) {
        const o = this.centres[i];
        if (
          Math.abs(o.y - top) < 0.6 &&
          (cx - o.x) ** 2 + (cz - o.z) ** 2 < (previous.has(p) ? 1.07 : 1.24) ** 2
        ) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;
      (this.centres[n] ??= new T.Vector3()).set(cx, top, cz);
      current.add(p);
      // Compact walkers keep the same identity and transform but
      // have no hand socket. Ease into the resolved grip inside 18 m.
      let x = 0.225, y = H * 0.73, z = -0.365;
      if (c.parts && d2 < 48 ** 2) {
        const { armR, elbowR, handR } = c.parts;
        armR.rotation.set(0.52, 0, 0.045);
        elbowR.rotation.set(1.75, 0, 0);
        const e = handR.matrix.elements;
        if (c.human && !c.state.far && e[13] > H * 0.58 && e[14] < -0.12 && e[12] > 0.02) {
          const grip = 1 - T.MathUtils.smoothstep(d2, 9 ** 2, 18 ** 2);
          x += grip * (e[12] - x);
          y += grip * (e[13] - y);
          z += grip * (e[14] - 0.046 - z);
        }
      }
      anchor.set(p.x + k * (cs * x + sn * z), p.mesh.position.y + k * y, p.z + k * (-sn * x + cs * z));
      shaft.set(cx, top, cz).sub(anchor);
      scale.set(k, shaft.length(), k);
      rot.setFromUnitVectors(up, shaft.normalize());
      mat.compose(anchor, rot, scale);
      const close = d2 < 48 ** 2;
      const cloth = close ? this.cloth : this.distant;
      const slot = close ? near++ : far++;
      if (close) this.frame.setMatrixAt(slot, mat);
      cloth.setMatrixAt(slot, mat);
      cloth.setColorAt(slot, colour.setHex(colours[seed % colours.length]));
      n++;
    }
    // A stationary pedestrian does not get a fresh gait pose every frame.
    for (const p of previous)
      if (!current.has(p) && p.mesh.parent && p.state === 'walk' && p.pose === 1) p.cit.standPose();
    previous.clear();
    this.previous = current;
    this.current = previous;
    for (const m of [this.frame, this.cloth, this.distant]) {
      m.count = m === this.distant ? far : near;
      m.visible = m.count > 0;
      if (m.count) {
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }
    }
  }

  dispose() {
    this.previous.clear();
    this.candidates.length = 0;
    for (const m of [this.frame, this.cloth, this.distant])
      if (m) {
        m.removeFromParent();
        m.dispose();
        m.geometry.dispose();
        if (m !== this.distant) m.material.dispose();
      }
  }
}
