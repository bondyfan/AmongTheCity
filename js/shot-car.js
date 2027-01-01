import { carPane, displayPane, clearVehicleCracks } from './vehicle-panes.js';
import * as THREE from 'three';
import { soloPart } from './carinstances.js';
import { flatBody, puncture } from './flat-tyres.js';
import { traceDriver } from './shot-driver.js';

const ray = new THREE.Raycaster(), hits = [], local = new THREE.Vector3();
const ranges = m => m.geometry.userData.shotParts ?? [];
const lamp = type => type === 'head' || type === 'tail' || type === 'brake';

// Same cut as doorIn() in carglass.js. The moving door reuses the whole
// body geometry, with all but this region discarded by the shader.
function inDoor({A,B,C}, p) {
  return p.x*C[0] >= C[1] && p.z >= A[0] && p.z <= A[1] && p.y >= A[2] && p.y <= A[3]
    && (p.y <= B[0] || p.z >= B[1]+(p.y-B[2])*B[3]);
}

function partOf(m, index, wheel) {
  if (wheel >= 0) return [index < m.geometry.userData.tyreEnd ? 'tyre' : 'rim', wheel];
  for (const [a,b,type,i] of ranges(m)) if (index >= a && index < b) return [type,i];
  return [m.userData.shotPart];
}

function corner(type, x, kind) {
  // The high central stop lamp has its own circuit. Roadster's rear strip
  // instead runs continuously across the tailgate.
  if (type === 'brake' && kind !== 'roadster' && Math.abs(x) < .24) return 4;
  return (type === 'head' ? 0 : 2) + Number(x >= 0);
}

export function traceCar(car, o, d, limit, eye, inside = false) {
  const root = car.mesh, {lod,carState} = root.userData;
  const dx = root.position.x-o.x, dz = root.position.z-o.z;
  const r = car._tr ? 18 : (car.len ?? 5)*.55+1.6;
  if (Math.abs(dx) > r+limit || Math.abs(dz) > r+limit || Math.abs(dx*d.z-dz*d.x) > r) return;
  const along = dx*d.x+dz*d.z+(root.position.y-o.y)*d.y;
  if (along < -r || along > limit+r) return;
  root.updateWorldMatrix(true,true);
  ray.ray.origin.copy(o);
  ray.ray.direction.copy(d);
  ray.far = limit;
  const check=car.ai?.roadside;
  const lowered=check?.open>0;
  let best, entry = Infinity;
  function test(m, wheel = -1) {
    if (!m.visible || !m.isMesh) return;
    hits.length = 0;
    // Direct raycast also sees the source meshes on the instancing layer.
    const side=m.material.side;
    if ((inside || car.panes || lowered) && wheel<0) m.material.side=THREE.DoubleSide;
    try { m.raycast(ray,hits); } finally { m.material.side=side; }
    hits.sort((a,b)=>a.distance-b.distance);
    // The paint shell and the black surround immediately under a window
    // are not armour. Ignore only their coincident intersections, on entry
    // or exit, and only if this ray actually crossed an open pane.
    const cpbr=m.geometry.attributes.cpbr;
    const openings=(car.panes || lowered) && (m===carState?.body || m===carState?.far)
      ? hits.filter(h=>{
        if (cpbr.getZ(h.face.a)===0) return true;
        if (!lowered || partOf(m,h.face.a,wheel)[0]!=='glass') return false;
        m.worldToLocal(local.copy(h.point));
        return local.x*check.side>0 && local.y>check.glassTop &&
          carPane(car,local,m,h.face.a)?.i===check.pane;
      }) : null;
    for (const h of hits) {
      if (h.distance>limit || (best && h.distance>best.distance+.042)) continue;
      const [type,i] = partOf(m,h.face.a,wheel);
      m.worldToLocal(local.copy(h.point));
      if (carState?.door) {
        const leaf = m === carState.leaf;
        if (leaf && (!inDoor(carState.door,local) || type === 'glass')) continue;
        if (m === carState.body && inDoor(carState.door,local)) continue;
      }
      if (openings?.length) {
        if (openings.includes(h)) {
          entry = Math.min(entry,h.distance);
          continue;
        }
        // A coarse far hull can lie over 12 cm behind its raked screen
        // along the ray. Only ignore faces following that same surface.
        if (!type && openings.some(p=>Math.abs(p.distance-h.distance) < (lod.far_ ? .18 : .042)
          && p.face.normal.dot(h.face.normal) > .75)) continue;
      }
      // From inside an opening the backing can come just before the pane.
      if(best && h.distance>best.distance && (type!=='glass'||best.part!=='body')) continue;
      const light = lamp(type);
      const part = light ? 'lamp' : type ?? 'body';
      const index = light ? corner(type,local.x,car.kind) : i;
      const broken = light && !!(car.brokenLamps & (1 << index));
      const material = type === 'tyre' ? 'rubber' : type === 'glass' || (light && !broken) ? 'glass' : 'metal';
      ray.far = Math.min(limit,h.distance+.042);
      best = {distance:h.distance,part,index,material,anchor:m,
        pane:type==='glass' ? carPane(car,local,m,h.face.a) : null,
        localHit:type==='glass' ? {p:local.toArray(),n:h.face.normal.toArray()} : null,
        normal:h.face.normal.clone().transformDirection(m.matrixWorld), apply:damageCar};
    }
    hits.length = 0;
  }
  // The replacement hull, its moving barrel and tracks are all opaque.
  // Never trace a hidden patrol window or the driver of the donor model.
  if (car.armourModel) {
    car.armourModel.traverseVisible(m => test(m));
    return best;
  }
  const dress = lod.far_ ? lod.far : lod.near;
  for (const m of dress.children) test(m);
  if (!lod.far_) {
    for (let i=0;i<4;i++) test(lod.wheels[i],i);
    if (carState?.leaf) test(carState.leaf);
  }
  if (car._tr) for (const m of car._tr.grp.children) test(m);
  if (!inside && entry < (best?.distance ?? limit)) {
    const driver = traceDriver(car,o,d,entry,best?.distance ?? limit,eye);
    if (driver) return driver;
  }
  return best;
}

// Copy on first damage. dentCar uses the same ownership flag. A damaged
// wheel or distant shell leaves its shared pool, never its healthy peers.
export function own(car,m) {
  if (!m.userData.owned) {
    soloPart(car.mesh,m,true);
    const original = m.geometry;
    m.geometry = m.geometry.clone();
    m.userData.owned = true;
    m.userData.undamaged = original;
    const u = car.mesh.userData;
    if (!u.hulls.includes(m)) {
      (u.shotMeshes ??= []).push(m);
    }
    if (u.carState?.body === m && u.carState.leaf) u.carState.leaf.geometry = m.geometry;
  }
  return m.geometry;
}

function extinguish(car,m,index) {
  if (!m.isMesh) return;
  const fixed = m.userData.shotPart;
  const parts = fixed ? [[0,m.geometry.attributes.position.count,fixed]] : ranges(m);
  const relevant = parts.filter(([,,type]) => lamp(type) && (index < 2) === (type === 'head'));
  if (!relevant.length) return;
  const g = own(car,m), {position,color,cfx,cpbr,pbr} = g.attributes;
  if (fixed) {
    // Separate lamp meshes in the legacy renderer.
    const keep = [];
    for (let j=0;j<g.index.count;j+=3) {
      const t = [g.index.getX(j),g.index.getX(j+1),g.index.getX(j+2)];
      const x = t.reduce((s,v)=>s+position.getX(v),0)/3;
      if (corner(fixed,x,car.kind) !== index) keep.push(...t);
    }
    g.setIndex(keep);
    return;
  }
  for (const [a,b,type] of relevant) for (let i=a; i<b; i++) {
    if (corner(type,position.getX(i),car.kind) !== index) continue;
    // Zero the actual emissive AND brake channels. A dark, rough, chipped
    // reflector replaces the coloured lens and the chrome backing.
    cfx?.setXYZW(i,0,0,0,0);
    cpbr?.setXYZ(i,.94,0,.03);
    pbr?.setXY(i,.94,0);
    const v = i%7 === 0 ? .065 : .009;
    color.setXYZ(i,v,v*1.1,v*1.15);
  }
  for (const attr of [color,cfx,cpbr,pbr]) if (attr) attr.needsUpdate = true;
}

function collapseWheel(car,index) {
  const {lod,wheelR} = car.mesh.userData;
  if (index < 4) {
    const w = lod.wheels[index];
    w.userData.rubber = w.geometry.attributes.position;
    own(car,w);
    w.position.y = wheelR*.81;
    flatten(w);
  }
  // Baked wheels at distance and on articulated trailers.
  const dress = index < 4 ? lod.far : car._tr.grp;
  for (const m of dress.children) {
    if (!m.isMesh) continue;
    for (const [a,b,type,i] of ranges(m)) {
      if (index !== i) continue;
      const p = own(car,m).attributes.position;
      for (let j=a;j<b;j++) p.setY(j,Math.max(.006,p.getY(j)-wheelR*.19));
      p.needsUpdate = true;
    }
  }
}

function flatten(w) {
  if (w.userData.lastSpin === w.rotation.x) return;
  w.userData.lastSpin = w.rotation.x;
  const c = Math.cos(w.rotation.x), s = Math.sin(w.rotation.x);
  const pos = w.geometry.attributes.position, rest = w.userData.rubber;
  // Flatten against the road in the steered (but unspun) frame, then
  // transform back. The rim stays circular as the sidewall folds out.
  for (let i=0;i<w.geometry.userData.tyreEnd;i++) {
    const x = rest.getX(i), y = rest.getY(i), z = rest.getZ(i);
    const dy = Math.max(0, -w.position.y+.003 - (y*c-z*s));
    pos.setXYZ(i,x+Math.sign(x)*dy*.63,y+c*dy,z-s*dy);
  }
  pos.needsUpdate = true;
}

export function updateFlats(car, body) {
  flatBody(car,body);
  for (const w of car.wheels) if (w.visible && w.userData.rubber) flatten(w);
}

export function damageCar(hit) {
  return breakCarPart(hit,true);
}

// Shots pay per part. A crash already paid for the whole impact, including
// any glass, tyres or lights that happened to be inside the dent.
export function breakCarPart(hit,charge=false) {
  const {object:car,part,index} = hit;
  if (hit.pane) {
    const panes=car.panes??={};
    const pane=panes[hit.pane.key]??={...hit.pane,hits:[]};
    if(pane.hits.length>=3) return {destroyed:false};
    pane.hits.push(hit.localHit);
    if (charge) car.damage=Math.min(1.2,(car.damage??0)+.016);
    displayPane(car,pane,own);
    return {pane:true,stage:pane.hits.length,destroyed:pane.hits.length===3};
  }
  if (part === 'lamp') {
    const bit = 1 << index;
    if (car.brokenLamps & bit) return {destroyed:false};
    car.brokenLamps = car.brokenLamps | bit;
    if (charge) car.damage = Math.min(1.2,(car.damage ?? 0)+.035);
    const {near,far} = car.mesh.userData.lod;
    for (const group of [near, far, car._tr?.grp]) {
      if (group) for (const m of group.children) extinguish(car,m,index);
    }
    return {destroyed:true};
  }
  if (part === 'tyre') {
    hit.puncture = puncture(car,index);
    if (hit.puncture) {
      if (charge) car.damage = Math.min(1.2,(car.damage ?? 0)+.04);
      collapseWheel(car,index);
    }
    return {destroyed:hit.puncture};
  }
  if (charge) car.damage = Math.min(1.2,(car.damage ?? 0)+.016);
  return {destroyed:false};
}

// A streamed slot may lose its mesh but the same vehicle can return. Keep
// the damage and health values, never a mesh or a driver reference.
const history = new WeakMap();
export const driverLost = (owner,id) => history.get(owner)?.get(id)?.driverHp === 0;
export function forgetParts(owner) { history.delete(owner); }

export function rememberParts(owner,id,car) {
  if (!car.damage && !car.flatTyres && !car.brokenLamps && !car.panes && !car.driver) return;
  let map = history.get(owner);
  if (!map) history.set(owner,map=new Map());
  if (car.driver?.dead) {
    map.set(id,{driverHp:0});
    return;
  }
  map.set(id,{kind:car.kind,repairRecord:car.repairRecord,panes:car.panes,flatTyres:car.flatTyres,brokenLamps:car.brokenLamps,damage:car.damage,
    driverHp:car.driver?.hp});
}

export function recallParts(owner,id,car) {
  const map = history.get(owner), record = map?.get(id);
  if (!record) return;
  map.delete(id);
  if (record.kind === car.kind) {
    if (record.repairRecord?.fixed) return record.driverHp;
    if (record.repairRecord) car.repairRecord=record.repairRecord;
    restoreParts(car, record);
    return record.driverHp;
  }
}

export function restoreParts(car,record) {
  if (!car.mesh?.userData?.lod) return;
  for (let i=0;i<5;i++) if (record.brokenLamps & (1<<i))
    breakCarPart({object:car,part:'lamp',index:i});
  for (let i=0;i<(car._tr ? 10 : 4);i++) if (record.flatTyres & (1<<i))
    breakCarPart({object:car,part:'tyre',index:i});
  if(record.panes) {
    car.panes={...car.panes,...record.panes};
    for(const pane of Object.values(record.panes)) displayPane(car,pane,own);
  }
  car.damage = record.damage;
}

export function repairParts(car) {
  if (!car.flatTyres && !car.brokenLamps && !car.panes && !car.mesh?.userData?.shotMeshes?.length) return;
  clearVehicleCracks(car);
  car.panes=null;
  const u = car.mesh.userData;
  for (const m of u.shotMeshes ?? []) {
    m.geometry.dispose();
    m.geometry = m.userData.undamaged;
    m.userData.owned = false;
    delete m.userData.undamaged;
    if (m.userData.rubber) {
      m.position.y = u.wheelR;
      delete m.userData.rubber;
      delete m.userData.lastSpin;
    }
    soloPart(car.mesh,m,false);
  }
  u.shotMeshes = [];
  car.flatTyres = car.brokenLamps = 0;
  car.flats = null;
}
