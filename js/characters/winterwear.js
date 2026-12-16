import * as THREE from 'three';
import { patchPeopleMaterial } from '../peoplemat.js';

// A rolled cuff, a knitted crown and a folded neck warmer, in head space.
// Shared geometry and materials, one draw for a close pedestrian.
const palette = [0x873930, 0x394765, 0x455042, 0xbb843e, 0x626568, 0x563647];
const wool = [];
let knit;
function knitGeometry() {
  const pos = [], color = [], idx = [], sides = 32;
  function rings(profile, depth, offset) {
    let last = -1;
    for (const [radius, y, shade] of profile) {
      const row = pos.length / 3;
      for (let i = 0; i < sides; i++) {
        const a = i * 2 * Math.PI / sides;
        const r = radius * (i % 2 ? .99 : 1);
        pos.push(r * Math.cos(a), y, r * depth * Math.sin(a) + offset);
        const c = shade * (i % 2 ? .83 : 1);
        color.push(c, c, c);
        if (last >= 0) {
          const j = (i + 1) % sides;
          idx.push(last + i, row + i, row + j, last + i, row + j, last + j);
        }
      }
      last = row;
    }
  }
  rings([[.082,.125,.36], [.112,.126,.65], [.115,.131,1], [.114,.168,1.18],
    [.105,.172,.75], [.106,.182,1], [.092,.216,1], [.061,.242,1], [.032,.251,.95], [0,.254,.87]], 1.18, -.003);
  rings([[.09,-.105,.45], [.156,-.087,.78], [.168,-.064,1.1], [.143,-.052,.74],
    [.155,-.039,.98], [.146,-.015,1.15], [.088,-.005,.53]], .92, .018);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function winterWear(height, seed) {
  const n = Math.abs(Math.floor(seed * 1777)) % palette.length;
  const material = wool[n] ??= patchPeopleMaterial(new THREE.MeshLambertMaterial({
    color: palette[n], vertexColors: true,
  }));
  const mesh = new THREE.Mesh(knit ??= knitGeometry(), material);
  mesh.name = 'Čepice a nákrčník';
  mesh.scale.setScalar(height / 1.78);
  mesh.visible = false;
  return mesh;
}
