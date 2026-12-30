import { LandmarkSurface } from './landmark.js';
import { breach, insideCut } from './cuts.js';

// Shots use one repair row per pane. Explosions use only the city's existing
// hit log and clock. Neither a streamed model nor a remote hit sends events.
export class ModelDamage {
  blasts=new Map();
  shots=new Map();
  surfaces=new Set();
  buildings=new Map();
  constructor(repairs) {
    this.repairs=repairs;
    repairs.watch('model-glass',(id,data,pos)=>{
      if(data!==null && (data?.broken!==true || Object.keys(data).length!==1))return;
      if(data)this.shots.set(id,pos);
      else this.shots.delete(id);
      for(const s of this.surfaces)s.shot?.(id,pos,!!data);
    });
  }
  broken(id,box) {
    const p=this.shots.get(id);
    return p && Math.hypot(p.x-box.x,p.z-box.z)<.5;
  }
  open(id,x,y,z,radius=0,top=y) {
    return this.buildings.get(id)?.holes.some(h=>insideCut(h.planes,{x,y,z},radius) &&
      insideCut(h.planes,{x,y:top,z},radius));
  }
  hit(hit) {
    const b=hit.box;
    if(!b.paneId || b.dead || !this.surfaces.has(hit.owner) || this.broken(b.paneId,b))
      return {handled:true,destroyed:false};
    if(!this.repairs.set('model-glass',b.paneId,b,{broken:true}))return {handled:false,destroyed:false};
    b.dead=true;
    return {handled:true,destroyed:true,pane:true,glass:b,stage:3};
  }
  add(surface) {
    this.surfaces.add(surface);
    surface.restore?.();
    return ()=>this.surfaces.delete(surface);
  }
  bind(group) {
    const root=group?.getObjectByName('buildings');
    for(const mesh of root?.children??[]) {
      const ranges=mesh.userData.modelRanges;
      if(!ranges)continue;
      const surface=new LandmarkSurface(this,mesh,ranges);
      const off=this.add(surface);
      for(const model of surface.models)this.buildings.set(model.id,model);
      const dispose=()=>{
        mesh.geometry.removeEventListener('dispose',dispose);
        off();
        for(const m of surface.models)if(this.buildings.get(m.id)===m)this.buildings.delete(m.id);
      };
      mesh.geometry.addEventListener('dispose',dispose);
    }
  }
  blast(record,remove=false) {
    // Match the resolution of the live boom packet, also on the firing
    // machine and when the snapshot has the original unrounded coordinates.
    const {id}=record;
    let hit=this.blasts.get(id);
    if(remove) {
      if(!hit)return;
      this.blasts.delete(id);
    } else {
      if(hit)return;
      const round=n=>+n.toFixed(1);
      hit={x:round(record.x),y:round(record.y),z:round(record.z),r:round(record.r),id};
      hit.planes=breach(hit);
      this.blasts.set(id,hit);
    }
    let damaged=false;
    for(const s of this.surfaces)if(s.blast(hit,remove))damaged=true;
    return damaged;
  }
  trace(o,d,max) {
    if(!(max>0))return;
    let best;
    for(const s of this.surfaces){
      const h=s.trace?.(o,d,max);
      if(h && (!best || h.distance<max)){
        best=h;max=h.distance;
      }
    }
    if(best)best.model=this;
    return best;
  }
}

export function boxDistance(b,p) {
  const dx=p.x-b.x,dz=p.z-b.z,c=Math.cos(b.yaw),s=Math.sin(b.yaw);
  return Math.hypot(Math.max(0,Math.abs(c*dx-s*dz)-b.hx),
    Math.max(0,Math.abs(p.y-b.y)-b.hy),Math.max(0,Math.abs(s*dx+c*dz)-b.hz));
}
