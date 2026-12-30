import * as THREE from 'three';
import { traceModels } from './interior-ray.js';

// Mass in tonnes, dissipated normal work in kJ. The yaw lever and restitution
// are already in work. Keep even a very heavy vehicle harmless at a crawl.
// A light vehicle needs both motorway-crash speed and enough actual work.
export function facadeImpact(world, {building, solid, x, ground, z, nx, nz, mass, closing, work, slip}) {
  const y = ground + Math.min(.88, .54 + .025 * mass);
  const base = world._base(building);
  if (y < base + (solid?.bot ?? building.y ?? 0) || y > base + (solid?.top ?? building.h ?? 6)) return null;
  if (closing >= 11 && work >= 1200 && (mass >= 6 || closing >= 42)) {
    const r = Math.min(3.2, 1.6 + (work - 1200) / 1100);
    return { x: +x.toFixed(1), y: +y.toFixed(1), z: +z.toFixed(1), r: +r.toFixed(2) };
  }

  const strength = Math.min(1, Math.sqrt(work / 600));
  const scrape = slip / (slip + closing);
  let width = .16 + .87 * strength + .25 * scrape;
  const height = (.07 + .46 * strength) * (1 - .7 * scrape);
  const model = world.interiors?.models?.get(building._id);
  if (!model?.damaged) {
    // At a vertex the probe normal can point diagonally between two faces.
    // Pick the one facing the car and keep the whole mark within its ends.
    const face = wallFace(solid?.ring ?? building.o, solid ? solid.holes : building.i, x, z, nx, nz);
    if (!face) return null;
    nx = face.nx; nz = face.nz;
    width = Math.min(width, face.length);
    const u = Math.max(width / 2, Math.min(face.length - width / 2, face.u));
    x = face.ax + face.tx * u; z = face.az + face.tz * u;
  }
  // Fit to a surviving pier or sill at bumper height before testing glass.
  // Never build rooms or activate a shell for a scuff.
  if (model || solid) {
    const origin = { x: x + nx * .48, y, z: z + nz * .48 };
    const dir = { x: -nx, y: 0, z: -nz };
    if (model) {
      const patch = masonry(model, origin, dir, width, height);
      if (patch) return {...patch, nx, nz, strength};
    }
    const hit = model ? traceModels([model], origin, dir, .96) : world.modelDamage?.trace(origin, dir, .96);
    if (!hit || Math.abs(hit.normal.y) >= .01) return null;
    const glass = hit.box?.kind === 'glass';
    return {x:hit.point.x, y, z:hit.point.z, nx:hit.normal.x, nz:hit.normal.z, width, height, strength, glass};
  }
  return { x, y, z, nx, nz, width, height, strength };
}

// Clamp the patch inside one exterior box. On a slope even a low bumper
// can be level with a recessed window. Prefer a nearby jamb over the pane.
function masonry(model, origin, dir, width, height) {
  let best, score = .58;
  const nx = -dir.x, nz = -dir.z;
  model.tracePieces(origin, dir, .96, p => {
    if (p.dead || p.kind !== 'ext' || p.weak || p.hx < .06 || p.hy < .04) return;
    if (Math.abs(Math.sin(p.yaw)*nx + Math.cos(p.yaw)*nz) < .9999) return;
    const x = origin.x - p.x, z = origin.z - p.z;
    const distance = x*nx + z*nz - p.hz;
    if (distance < .16 || distance > .64) return;
    const w = Math.min(width, 2*p.hx-.02), h = Math.min(height, 2*p.hy-.02);
    const u = THREE.MathUtils.clamp(x*nz-z*nx, -p.hx+w/2, p.hx-w/2);
    const y = THREE.MathUtils.clamp(origin.y, p.bot+h/2, p.top-h/2);
    const cost = Math.hypot(u-(x*nz-z*nx), 2*(y-origin.y)) + .4*(width-w + height-h);
    if (cost >= score) return;
    score = cost;
    best = { x:p.x + nx*p.hz + nz*u, y, z:p.z + nz*p.hz - nx*u, width:w, height:h };
  });
  return best;
}

function wallFace(outer, holes, x, z, nx, nz) {
  let best, score = Infinity;
  for (const ring of [outer, ...(holes ?? [])]) {
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
      const length = Math.hypot(bx - ax, bz - az);
      if (length < .01) continue;
      const tx = (bx - ax) / length, tz = (bz - az) / length;
      const u = Math.max(0, Math.min(length, (x - ax) * tx + (z - az) * tz));
      const d = Math.hypot(x - ax - tx * u, z - az - tz * u);
      const facing = nx * tz - nz * tx;
      const cost = d + .025 * (1 - Math.abs(facing));
      if (d > .08 || cost >= score) continue;
      score = cost;
      const sign = facing < 0 ? -1 : 1;
      best = { ax, az, tx, tz, length, u, nx: tz * sign, nz: -tx * sign };
    }
  }
  return best;
}

// Broken plaster lip, darker exposed substrate and streaks of bumper rubber.
// One shared, opaque, vertex-coloured mesh, in a unit rectangle facing +Z.
function scuffGeometry(glass = false) {
  const positions = [], colors = [], tint = new THREE.Color();
  function triangle(a, b, c, hex, depth = 0) {
    tint.setHex(hex);
    for (const [x, y] of [a, b, c]) {
      positions.push(x, y, depth);
      colors.push(tint.r, tint.g, tint.b);
    }
  }
  // Shallow parallel gouges with crumbling edges. Offset the cuts so the
  // brighter mineral flecks break up the contact line at street level.
  if (!glass) {
    const rows = [[-.44,-.06,.02],[-.38,-.1,.07],[-.34,-.08,.12],[-.29,-.16,.11],
      [-.28,-.23,.09],[-.22,-.15,.22],[-.18,-.21,.17],[-.13,-.17,.23],[-.08,-.32,.19],
      [-.035,-.31,.27],[.02,-.25,.25],[.06,-.18,.21],[.13,-.23,.28],[.15,-.17,.21],
      [.19,-.12,.24],[.24,-.14,.2],[.29,-.04,.16],[.37,-.05,.12],[.4,.01,.05]];
    let last;
    for (const [i,[x,lo,hi]] of rows.entries()) {
      const row = [[x,lo],[x,lo*(.6+i%3*.13)],[x,hi*(.83-i%4*.11)],[x,hi]];
      if (last) for (let j=0; j<3; j++) {
        const c = j===1 ? (i%3 ? 0x91786a : 0x806854) : (i%4 ? 0xdcc9ae : 0xf1e4ce);
        triangle(last[j],row[j],row[j+1],c);
        triangle(last[j],row[j+1],last[j+1],j===1 ? 0x766357 : 0xbba897);
      }
      last = row;
    }
    for (const [x,y,w] of [[-.39,.18,.04],[-.3,-.24,.037],[-.15,.3,.052],[-.07,-.44,.044],
        [.02,-.35,.025],[.09,.39,.042],[.16,-.3,.047],[.27,.26,.025],[.32,-.17,.017]]) {
      triangle([x,y],[x+w,y-.024],[x+w*.74,y+.048],0xdac6a9);
    }
  }
  for (const [l,r,y,h] of [[-.5,.23,.02,.08],[-.32,.47,-.035,.056],[-.38,.14,.12,.028],
      [-.16,.29,-.13,.028],[.14,.5,.085,.033],[-.27,-.11,.16,.022]]) {
    triangle([l,y-h], [r,y+.02], [l+.08,y], glass ? 0xbfcbd0 : 0x302d2b, .002);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export class FacadeScuffs {
  constructor(scene, interiors) {
    this.scene = scene;
    this.interiors = interiors;
    this.slots = [];
  }

  add({ x, y, z, nx, nz, width, height, strength, glass = false }) {
    // The same transient event can arrive from a peer. No remote dimensions,
    // lifetime or particle count may escape the local limits.
    if (![x,y,z,nx,nz,width,height,strength].every(Number.isFinite) ||
        Math.abs(nx*nx + nz*nz - 1) > .01 || strength < 0 || strength > 1 ||
        width <= 0 || width > 1.3 || height <= 0 || height > .54) return;
    const {focus, debris, dust} = this.interiors;
    if (focus && Math.hypot(x-focus.x, z-focus.z) > 180) return;
    const geometry = glass ? (this.glass ??= scuffGeometry(true)) : (this.geometry ??= scuffGeometry());
    // Repeated strikes on one spot share a mark. Never stack coplanar
    // triangles or let a weaker follow-up erase the larger scrape.
    let slot = this.slots.find(({mesh}) => mesh.visible && mesh.geometry === geometry &&
      mesh.position.distanceTo({x,y,z}) < .13 && Math.cos(mesh.rotation.y)*nz + Math.sin(mesh.rotation.y)*nx > .99);
    if (slot && slot.mesh.scale.y >= height) {
      slot.life = 90;
      return;
    }
    slot ??= this.slots.find(s => !s.mesh.visible);
    if (!slot && this.slots.length < 24) {
      this.material ??= new THREE.MeshLambertMaterial({vertexColors:true});
      const mesh = new THREE.Mesh(geometry, this.material);
      mesh.name = 'facade-scuff';
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.slots.push(slot = {mesh});
    }
    slot ??= this.slots.reduce((a,b) => a.life < b.life ? a : b);
    const {mesh} = slot;
    mesh.geometry = geometry;
    mesh.position.set(x + nx * .009, y, z + nz * .009);
    mesh.rotation.y = Math.atan2(nx, nz);
    mesh.scale.set(width, height, 1);
    mesh.visible = true;
    slot.life = 90;

    if (glass) return;
    const chips = Math.round(7 * strength);
    for (let i = 0; i < chips; i++) {
      const side = Math.random() * 2 - 1, out = .35 + Math.random() * strength * 1.6;
      const size = .016 + Math.random() * .047 * strength;
      const u = width * .38 * side;
      debris?.spawn({x:x + nx*.05 + nz*u, y, z:z + nz*.05 - nx*u, yaw:side,
        hx:size, hy:size*.36, hz:size*.66, k:1, col:i%2 ? 0xe6d7bf : 0xa59584},
        nx*out + nz*side, .35 + Math.random()*2.2*strength, nz*out - nx*side, 12);
    }
    if (strength > .16) dust?.puff(x + nx*.08, y, z + nz*.08,
      .1 + .21*strength, .28 + .84*strength, .26 + .52*strength, .12 + .38*strength,
      0xc7b6a1, nx*.54, .25 + .27*strength, nz*.54);
  }

  clearNear({x, y, z, r}) {
    for (const {mesh} of this.slots) {
      if (mesh.visible && mesh.position.distanceTo({x,y,z}) <= r + .7) mesh.visible = false;
    }
  }

  update(dt, focus) {
    for (const slot of this.slots) {
      const m = slot.mesh;
      if (m.visible && ((slot.life -= dt) <= 0 ||
          (m.position.x-focus.x)**2 + (m.position.z-focus.z)**2 > 180**2)) m.visible = false;
    }
  }
}
