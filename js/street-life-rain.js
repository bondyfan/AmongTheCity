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
function awning() {
  const pos = [],
    shade = [],
    idx = [];
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j <= 4; j++) {
      const t = j / 4,
        a = ((i + t) * Math.PI) / 4,
        wave = Math.sin(t * Math.PI);
      let row = 0;
      for (const [radius, height] of [
        [0, 1],
        [0.22, 0.976],
        [0.4, 0.903],
        [0.525, 0.798],
        [0.564, 0.723],
        [0.572, 0.704],
      ]) {
        const r = radius * (1 - 0.056 * wave * radius);
        pos.push(r * Math.cos(a), height + 0.083 * wave * r * r, r * Math.sin(a));
        const c = row === 5 ? 0.32 : i % 2 ? 0.82 : 1;
        shade.push(c, c, c);
        const k = pos.length / 3 - 1;
        if (row && j) idx.push(k - 7, k - 1, k, k - 7, k, k - 6);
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
    const { previous, current } = this;
    let n = 0;
    if (this.wet)
      for (const list of [walkers, routes])
        for (const p of list) {
          if (
            n >= cap ||
            p.bike ||
            p.state !== 'walk' ||
            p.pose === 2 ||
            p.prop !== PROP.NONE ||
            p.arch === 'm90' ||
            p.umbrella === false ||
            !p.mesh?.visible ||
            !p.cit?.parts ||
            p.cit.state?.actOn ||
            (p.x - focus.x) ** 2 + (p.z - focus.z) ** 2 > 92 * 92
          )
            continue;
          const seed = p.pid >>> 0;
          if (p.umbrella !== true && (seed % 11 === 0 || rain < 0.055 + (0.19 * ((seed >> 3) & 15)) / 15))
            continue;
          const c = p.cit,
            { armR, elbowR, handR } = c.parts;
          const k = p.mesh.scale.x,
            H = c.headTop || 1.76;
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
          // The resolver keeps the recorded leg motion, the driver owns this arm.
          armR.rotation.set(0.52, 0, 0.045);
          elbowR.rotation.set(1.75, 0, 0);
          const e = handR.matrix.elements;
          const ready = c.human && !c.state.far && e[13] > H * 0.58 && e[14] < -0.12 && e[12] > 0.02;
          const x = ready ? e[12] : 0.225,
            y = ready ? e[13] : H * 0.73,
            z = ready ? e[14] - 0.046 : -0.365;
          anchor.set(p.x + k * (cs * x + sn * z), p.mesh.position.y + k * y, p.z + k * (-sn * x + cs * z));
          shaft.set(cx, top, cz).sub(anchor);
          scale.set(k, shaft.length(), k);
          rot.setFromUnitVectors(up, shaft.normalize());
          mat.compose(anchor, rot, scale);
          this.frame.setMatrixAt(n, mat);
          this.cloth.setMatrixAt(n, mat);
          this.cloth.setColorAt(n, colour.setHex(colours[seed % colours.length]));
          n++;
        }
    // A stationary pedestrian does not get a fresh gait pose every frame.
    for (const p of previous)
      if (!current.has(p) && p.mesh.parent && p.state === 'walk' && p.pose === 1) p.cit.standPose();
    previous.clear();
    this.previous = current;
    this.current = previous;
    for (const m of [this.frame, this.cloth]) {
      m.visible = n > 0;
      m.count = n;
      if (n) m.instanceMatrix.needsUpdate = true;
    }
    if (n) this.cloth.instanceColor.needsUpdate = true;
  }

  dispose() {
    this.previous.clear();
    for (const m of [this.frame, this.cloth])
      if (m) {
        m.removeFromParent();
        m.dispose();
        m.geometry.dispose();
        m.material.dispose();
      }
  }
}
