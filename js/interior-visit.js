import { PanelVisit } from './panel-visit.js';
import { Batch } from './panel-view.js';
import { finishRooms, roomStyle } from './residential-detail.js';
import { Casements } from './room-detail/casements.js';

// Prefer fixtures visible from the current room. Jambs stop a ray across
// a partition, while the actual openings still let the next pool of light in.
function partitionBetween(walls, eye, lamp) {
  for (const w of walls) {
    const c=Math.cos(w.yaw), s=Math.sin(w.yaw);
    const x=eye.x-w.x, z=eye.z-w.z;
    const a=s*x+c*z, b=s*(lamp.x-w.x)+c*(lamp.z-w.z);
    if (a*b>=0) continue;
    const t=a/(a-b);
    if (Math.abs(c*(x+t*(lamp.x-eye.x))-s*(z+t*(lamp.z-eye.z)))<w.hx) return true;
  }
  return false;
}

// One set of surface finishes for the floor being visited. Both kinds of
// visit share the two existing scene lights, never the lift/door ledger.
export class InteriorVisit extends PanelVisit {
  casements=new Casements();

  leave() {
    if (this.house && this.casements.model===this.house.m) this.casements.clear();
    super.leave();
  }

  step(dt, player, sim, yaw, webgpu=false) {
    super.step(dt, player, sim, yaw);
    const panel=this.inside && !this.house?.ride && this.house?.detail && this.house;
    if (!webgpu || !player || this.house && !panel) this.casements.clear();
    else if (panel) this.casements.step(dt,panel.m,panel.fi,player);
    if (!player || this.house || typeof document === 'undefined') {
      this.releaseRooms();
      return;
    }
    const {pos, y} = player;
    const m = sim.modelAt(pos.x,pos.z) ?? sim.nearestEntrance(pos.x,pos.z,6);
    if (m?.f && m.plan && !m.interiorBuilt && m !== sim.palac) sim._wantFull(m.f,true);
    if (m !== this.rooms?.model) this.releaseRooms();
    if (!m?.interiorBuilt || m.damaged || m.roomsHidden || !m.plan ||
        y < m.plan.y0-1.6 || y >= m.plan.top-.25) {
      this.releaseRooms();
      return;
    }
    this.visitRooms(m,pos,y);
    if (webgpu && this.rooms) this.casements.step(dt,m,this.rooms.fi,player);
  }

  visitRooms(model,pos,y) {
    const p=model.plan;
    const fi=Math.max(0,Math.min(p.storeys-1,Math.round((y-p.y0)/p.sH)));
    let r=this.rooms;
    if (!r || r.fi!==fi || Math.hypot(pos.x-r.x,pos.z-r.z)>7) {
      if (!roomStyle(p,model.f,fi)) { this.releaseRooms(); return; }
      const {items,lights,leaves,walls,style,ground}=finishRooms(model,fi,pos);
      const batch=r?.batch ?? new Batch(model.group);
      batch.draw(items);
      for (const [key,mesh] of Object.entries(batch.meshes)) {
        mesh.name='rooms:'+key;
        mesh.receiveShadow=true;
      }
      model.entryLeaves=leaves;
      this.rooms=r={model,batch,lights,walls,style,ground,fi,x:pos.x,z:pos.z};
    }

    let a,b,da=36,db=36;
    for (const l of r.lights) {
      let d=(pos.x-l.x)**2+(pos.z-l.z)**2;
      if (d>=db) continue;
      if (partitionBetween(r.walls,pos,l)) d+=28;
      if (d<da) { b=a; db=da; a=l; da=d; }
      else if (d<db) { b=l; db=d; }
    }
    for (let i=0;i<2;i++) {
      const light=this.lights[i], lamp=i?b:a;
      light.userData.room=lamp?.room;
      if (!lamp) { light.intensity=0; continue; }
      light.position.set(lamp.x,lamp.y-.135,lamp.z);
      light.color.setHex(r.style.office?0xf9fcff:r.style.historic?0xffdbac:0xffe6c6);
      light.intensity=(1-(i?db:da)/36)*(r.style.house?6.3:7.2);
    }
  }

  releaseRooms() {
    const r=this.rooms;
    if (!r) return;
    if (r.model===this.casements.model) this.casements.clear();
    r.batch.clear();
    r.model.entryLeaves=null;
    this.rooms=null;
    if (!this.house) for (const light of this.lights) light.intensity=0;
  }

  dispose() {
    this.casements.clear();
    this.releaseRooms();
    super.dispose();
  }
}
