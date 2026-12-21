import * as THREE from 'three';

// Detached masonry keeps its own slot from the moment the wall opens until
// the repair. Only the moving subset needs positions or work each frame.
const CAPACITY = 1440, PER_WAVE = 640, CELL = 1.55;
const matrix = new THREE.Matrix4(), angles = new THREE.Euler();
const size = new THREE.Vector3(), tint = new THREE.Color();
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
let plate;

// A fractured plate with an irregular perimeter, lighter plaster on the
// broad faces and a chipped, darker aggregate layer on the exposed edges.
function plateGeometry() {
  if (plate) return plate;
  const rim = [[-.5,-.32],[-.37,-.5],[.12,-.47],[.41,-.5],[.49,-.21],
    [.45,.17],[.5,.38],[.21,.49],[-.26,.46],[-.48,.33]];
  const top = rim.map(([x,z],i) => [x,.5-.08*(i%3),z]);
  const base = rim.map(([x,z],i) => [x*(i%2?.91:1),-.5,z*(i%3?1:.82)]);
  const pos = [], colors = [];
  function face(a,b,c,k,edge=false) {
    pos.push(...a,...b,...c);
    for (let j=0;j<3;j++) colors.push(k,edge?k*.79:k,edge?k*.65:k);
  }
  for (let i=0;i<rim.length;i++) {
    const j = (i+1)%rim.length;
    face([0,.52,0],top[j],top[i],.93-.04*(i%3));
    face([0,-.5,0],base[i],base[j],.78);
    face(top[i],top[j],base[i],.56+(i%3)*.14,true);
    face(base[i],top[j],base[j],.38+(i%4)*.1,true);
  }
  plate = new THREE.BufferGeometry();
  plate.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  plate.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  plate.computeVertexNormals();
  return plate;
}

function createWreck(m) {
  const mesh = m._rubble = new THREE.InstancedMesh(plateGeometry(),m.fx.debris.mesh.material,CAPACITY);
  mesh.count = 0;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.boundingSphere = m._sphere;
  m.group.add(mesh);
  return { mesh, moving:[], slots:[], resting:new Set(), piles:new Map(), cursor:0, dustTime:0, smokeTime:0 };
}

function place(mesh, d, x,y,z, pitch,yaw,roll) {
  matrix.makeRotationFromEuler(angles.set(pitch,yaw,roll,'YXZ'));
  matrix.scale(size.set(d.w,d.h,d.l));
  matrix.setPosition(x,y,z);
  mesh.setMatrixAt(d.slot,matrix);
}

function structural(p) {
  if (p.weak || p.hx*p.hy*p.hz < .004) return false;
  return p.kind === 'ext' || p.kind === 'wall' || p.kind === 'floor' ||
    p.kind === 'ceil' || p.kind === 'roof' || p.kind === 'stair';
}

// The support solver owns the opening and all live colliders. Hand off
// detached panels in their original world poses, including secondary waves.
export function releasePanels(m, ids, count, hit) {
  if (!m.fx.debris?.mesh || !count) return;
  const ground = m.plan.y0, storey = m.plan.sH;
  const cx = (m.bb.minX+m.bb.maxX)*.5, cz = (m.bb.minZ+m.bb.maxZ)*.5;
  let seed = (m.f._id ^ Math.imul(m.hits,3779) ^ ids[0]) | 0;
  const rand = () => ((seed = Math.imul(seed,1664525)+1013904223 | 0) >>> 0) / 4294967296;
  let eligible = 0;
  for (let i=0;i<count;i++) if (structural(m.pieces[ids[i]])) eligible++;
  if (!eligible) return;
  const w = m._wreck ??= createWreck(m);
  m._fall = w;
  w.recheck = true;
  if (hit && eligible >= 12) {
    w.vent = hit;
    w.smokeTime = 0;
    w.smokeLeft = 3.6;
  }
  const stride = Math.max(1,eligible/PER_WAVE);
  let next = 0, index = 0;
  for (let i=0;i<count;i++) {
    const p = m.pieces[ids[i]];
    if (!structural(p) || index++ < next) continue;
    next += stride;
    const slot = w.cursor++ % CAPACITY;
    const old = w.slots[slot];
    if (old?.active) removeMoving(w, old);
    if (old?.surface) w.resting.delete(old);
    const wall = p.kind === 'ext' || p.kind === 'wall';
    const outer = p.kind === 'ext';
    const deck = p.kind === 'roof' || p.kind === 'ceil';
    const level = Math.max(0, Math.round((p.y-ground)/storey));
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
    const side = Math.sign(s*(p.x-cx)+c*(p.z-cz)) || 1;
    const dist = hit ? Math.hypot(p.x-hit.x,p.y-hit.y,p.z-hit.z) : Infinity;
    const kick = hit ? Math.max(0,1-dist/hit.r) : 0;
    // The facade peels outward. Slabs briefly tip as a unit, then break
    // away in courses as their supports give way from the bottom up.
    const delay = !hit ? rand()*.12 : outer ? .03+(1-kick)*(.08+rand()*.19)
      : .11 + .195*level + (wall ? -.08 : 0) + rand()*.13 - kick*.24;
    const outward = outer ? side*(.8+rand()*2.2+kick*4.2) : 0;
    const scatter = 1.1 + kick*2.7;
    const d = {
      slot, active:true, i:w.moving.length, age:-Math.max(0,delay),
      x:p.x, y:p.y, z:p.z, yaw:p.yaw, level,
      w:Math.min(3.9,p.hx*2), h:Math.min(1.05,(wall?p.hz:p.hy)*2),
      l:Math.min(3.6,(wall?p.hy:p.hz)*2), pitch:wall?side*Math.PI*.5:0,
      vx:s*outward+(rand()-.5)*scatter, vz:c*outward+(rand()-.5)*scatter,
      vy:outer ? kick*2.6 : -.35,
      spin:(rand()-.5)*(wall?1.6:1.04), twist:(rand()-.5)*1.5,
      lean:(rand()-.5)*.8, rest:(rand()-.5)*.68,
      surface:null, landed:false, check:p.bot-.08,
    };
    w.slots[slot] = d;
    w.moving.push(d);
    const col = deck ? (rand()<.48?0x655141:0x85756b) : outer && rand()<.36 ? 0x9e5940 : p.col;
    tint.setHex(col).multiplyScalar((.54+rand()*.38)*p.k);
    w.mesh.setColorAt(slot,tint);
    place(w.mesh,d,d.x,d.y,d.z,d.pitch,d.yaw,0);
    w.mesh.count = Math.min(CAPACITY,w.mesh.count+1);
  }
  w.mesh.instanceColor.needsUpdate = w.mesh.instanceMatrix.needsUpdate = true;
}

function removeMoving(w,d) {
  const last = w.moving.pop();
  if (last !== d) { w.moving[d.i] = last; last.i = d.i; }
  d.active = false;
}

// Only inspect the grid as a falling panel crosses another storey. A deck
// under the breach can catch pieces, then drop them again on the next hit.
function deckBelow(m,d,x,z,y) {
  if (y > d.check || d.check <= m.plan.y0+.5) return;
  const limit = d.check;
  d.check -= m.plan.sH;
  m._cellsAround(x,z,0, ids => {
    for (const id of ids) {
      const p = m.pieces[id];
      if (p.dead || p.kind !== 'floor' || p.top>limit || p.top<=d.check) continue;
      if (m.constructor._over(p,x,z)) d.surface = p;
    }
  });
}

function contact(m,w,d,x,y,z,t) {
  const cell = Math.floor(x/CELL)*65536+Math.floor(z/CELL);
  const pile = d.surface ? 0 : (w.piles.get(cell) || 0);
  const thickness = d.h + .46*Math.abs(d.rest)*d.l;
  const bottom = y-pile-thickness*.46;
  if (bottom > (d.surface?.top ?? m.plan.y0)) return;
  const base = d.surface?.top ?? m.fx.debris.groundY(x,z);
  if (bottom > base) return;
  d.bed = base + pile + thickness*.46;
  if (!d.surface && w.piles.size < CAPACITY) {
    const gain = Math.min(thickness,1.3*d.w*d.l*d.h/(CELL*CELL));
    w.piles.set(cell,Math.min(3.3,pile+gain));
  }
  d.landed = true;
  d.contact = t;
  d.endX = x;
  d.endZ = z;
  if (w.dustTime <= 0 && t>.22 && m.fx.dust) {
    const dust = m.fx.dust;
    const a = d.yaw + d.spin*4;
    dust.puff(x,d.bed+.22,z,1.1,7.4,3.8,.87,0xb5a497,4*Math.cos(a),.24,4*Math.sin(a));
    dust.puff(x,d.bed+.5,z,1.4,5.6,2.9,.8,0x89796a,-d.vx,.94,-d.vz);
    w.dustTime = .066;
  }
}

export function stepCollapse(m,dt) {
  const w = m._fall;
  if (w.recheck) {
    for (const d of w.resting) {
      if (!d.surface.dead) continue;
      w.resting.delete(d);
      d.x = d.endX; d.z = d.endZ; d.y = d.bed;
      d.check = d.surface.bot;
      d.yaw += d.twist*d.contact;
      d.pitch = d.rest;
      d.age = d.vy = 0;
      d.vx *= .2; d.vz *= .2;
      d.surface = null;
      d.active = true; d.landed = false;
      d.i = w.moving.push(d)-1;
    }
    w.recheck = false;
  }
  w.dustTime -= dt;
  if (w.smokeLeft>0 && m.fx.dust) {
    w.smokeLeft -= dt;
    if ((w.smokeTime -= dt)<=0) {
      const {x,y,z} = w.vent, t = w.smokeLeft;
      m.fx.dust.puff(x+Math.sin(t*7),y-.7,z+Math.cos(t*5)*1.45,
        2.4,9,6,.45+t*.13,t>2?0x302a27:0x49403b,.75,1.95,.28);
      w.smokeTime = .15;
    }
  }
  const moving = w.moving;
  if (moving.length) w.mesh.instanceMatrix.needsUpdate = true;
  for (let i=moving.length-1;i>=0;i--) {
    const d = moving[i], t = d.age += dt;
    if (t<=0) continue;
    const x = d.x+d.vx*t, z = d.z+d.vz*t;
    const y = d.y+d.vy*t-4.905*t*t;
    if (!d.landed) {
      if (d.surface && (d.surface.dead || !m.constructor._over(d.surface,x,z))) d.surface = null;
      if (!d.surface) deckBelow(m,d,x,z,y);
      if (d.surface || y < m.plan.y0+5) contact(m,w,d,x,y,z,t);
    }
    const u = d.landed ? clamp((t-d.contact)/.26,0,1) : 0;
    const ease = u*(2-u);
    const flight = d.landed ? d.contact : t;
    const pitch = d.pitch*Math.max(0,1-flight*.78)+d.spin*flight;
    const roll = d.lean*Math.min(1,flight);
    place(w.mesh,d,d.landed?d.endX:x,d.landed ? d.bed+.13*Math.sin(u*Math.PI) : y,
      d.landed?d.endZ:z, pitch+(d.rest-pitch)*ease, d.yaw+d.twist*flight, roll*(1-.83*ease));
    if (u===1) {
      if (d.surface) w.resting.add(d);
      else w.slots[d.slot] = null;
      removeMoving(w,d);
    }
  }
  if (!moving.length && !(w.smokeLeft>0 && m.fx.dust)) m._fall = null;
}
