import * as THREE from 'three';
import { basketGeometry, trolleyGeometry } from './props.js';
import { fixtureMaterial } from './fixtures.js';
import { FITTINGS } from './fixgeo.js';

// Send only the visible prop and chair pose. The basket contents, payment,
// meal, order number and player stats never leave the owning player.
let tray;
export const seatDrop = .425;
export function trayMesh() {
  tray ??= FITTINGS.tray().build();
  return new THREE.Mesh(tray, fixtureMaterial());
}

export function storePose(stores) {
  const rec=stores.here, shop=rec?.full?.shop;
  if (shop?.seat) return [rec.f._id,shop.tray?'tray':'seat',shop.seat.i,Math.round(100*shop.sitT)];
  if (shop?.tray) return [rec.f._id,'tray'];
  if (stores.carry?.visible) {
    const source=stores.list.find(r=>r.key===stores.cart.store);
    if (source && source.dist<90) return [source.f._id,stores.carry.kind];
  }
}

export function readStorePose(stores,s) {
  const data=s?.shop;
  if (!Array.isArray(data) || s.veh || s.fly?.pose || s.water || s.bike) return;
  const [id,kind,index,phase]=data,rec=stores.recs.get(id);
  if (!rec?.full || !Number.isFinite(s.y) || Math.abs(s.y-rec.base)>4) return;
  const {layout}=rec.full;
  if (kind==='basket' || kind==='trolley') {
    const b=rec.bb;
    if (data.length!==2 || !['market','hyper'].includes(rec.chain.kind) ||
        !(s.x>b.minX-90 && s.x<b.maxX+90 && s.z>b.minZ-90 && s.z<b.maxZ+90)) return;
    return {rec,kind};
  }
  if (layout.kind!=='fast') return;
  if (data.length===2 && kind==='tray') return {rec,kind};
  if (data.length!==4 || !['seat','tray'].includes(kind) || !Number.isInteger(index) ||
      !Number.isInteger(phase) || phase<0 || phase>100) return;
  const seat=layout.seats[index];
  if (!seat || !(Math.hypot(s.x-seat.x,s.z-seat.z)<1.55)) return;
  const k=phase/100;
  return {rec,kind,seat,amount:k*k*(3-2*k)};
}

export function positionCarrier(c, kind, x, y, z, h, parts) {
  const fx=-Math.sin(h),fz=-Math.cos(h);
  if (kind==='trolley') {
    c.position.set(x+fx*.9,y,z+fz*.9);
    c.rotation.y=h;
    if (parts?.armL) {
      parts.armL.rotation.set(.6,0,-.02);
      parts.armR.rotation.set(.6,0,.02);
      parts.elbowL.rotation.x=parts.elbowR.rotation.x=.8;
    }
  } else {
    c.position.set(x-fz*.34+fx*.08,y+.62,z+fx*.34+fz*.08);
    c.rotation.y=h+Math.PI/2;
  }
}

// Geometry and material are shared with the local props. The avatar owns
// just one removable mesh, including on a disconnect or a region change.
export function poseProp(scene,r,pose) {
  const {rec,kind,seat}=pose;
  if (r.prop?.kind!==kind || r.prop?.store!==rec.key) {
    r.prop?.removeFromParent();
    const colour=rec.chain.trolley??rec.chain.sign.bg;
    const mesh=kind==='tray' ? trayMesh() : new THREE.Mesh(
      kind==='trolley'?trolleyGeometry(colour):basketGeometry(colour),fixtureMaterial());
    mesh.kind=kind;
    mesh.store=rec.key;
    scene.add(mesh);
    r.prop=mesh;
  }
  const parts=r.cit.parts;
  if (kind!=='tray') return positionCarrier(r.prop,kind,r.x,r.y,r.z,r.h,parts);
  if (seat) {
    const {ax,az}=rec.full.layout.room;
    r.prop.position.set(seat.x+ax*seat.face*.5,rec.base+rec.site.floor+.79,seat.z+az*seat.face*.5);
    r.prop.rotation.y=Math.atan2(-ax*seat.face,-az*seat.face);
  } else {
    r.prop.position.set(r.x-Math.sin(r.h)*.42,r.y+1.02,r.z-Math.cos(r.h)*.42);
    r.prop.rotation.y=r.h;
    if (parts?.armL) {
      parts.armL.rotation.set(-.28,0,-.1);
      parts.armR.rotation.set(-.28,0,.1);
      parts.elbowL.rotation.x=parts.elbowR.rotation.x=1.25;
    }
  }
}
