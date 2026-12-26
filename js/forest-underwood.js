import * as T from 'three';
import { CHUNK } from './config.js';
import { bedRanges, bedTypes } from './forest-detail.js';
import { batch, instance, upload } from './forest-batches.js';
import { PATCH, forestPatch, BedSurvey } from './forest-habitat.js';
import { plantModels } from './forest-plants.js';
import { debrisModels } from './forest-debris.js';
import { bedMaterial } from './forest-materials.js';

const models={...plantModels,...debrisModels};
const matrix=new T.Matrix4(), tint=new T.Color();
const STEP=3, BUFFER=STEP+5;

// Keep only the nearest patches. A stream edit invalidates the changed
// cell and the strip along its edges, including shoots rooted across it.
function neighbours(cells,i,j) {
  const owners=[];
  for(let x=Math.floor((i*PATCH-3)/CHUNK);x<=Math.floor(((i+1)*PATCH+3)/CHUNK);x++)
    for(let z=Math.floor((j*PATCH-3)/CHUNK);z<=Math.floor(((j+1)*PATCH+3)/CHUNK);z++)
      owners.push(cells.get(x+','+z));
  return owners;
}

export class ForestUnderwood {
  patches=new Map();
  meshes=new Map();
  queue=[];
  constructor(scene,world) {
    this.scene=scene;
    this.survey=new BedSurvey(world);
  }

  select(cells,x,z,range) {
    const next=new Map(), queue=[];
    const reach=range+BUFFER+PATCH*.71+2;
    for(let i=Math.floor((x-reach)/PATCH);i<=Math.floor((x+reach)/PATCH);i++)
      for(let j=Math.floor((z-reach)/PATCH);j<=Math.floor((z+reach)/PATCH);j++) {
        const X=(i+.5)*PATCH,Z=(j+.5)*PATCH,d=(x-X)**2+(z-Z)**2;
        if(d>reach**2 || !cells.get(Math.floor(X/CHUNK)+','+Math.floor(Z/CHUNK))?.wood)continue;
        const key=i+','+j,old=this.patches.get(key),owners=neighbours(cells,i,j);
        const patch=old && owners.every((o,k)=>old.owners[k]===o) ? old : {i,j,owners};
        patch.d=d;
        if(!patch.sites)queue.push(patch);
        next.set(key,patch);
      }
    this.patches=next;
    this.queue=queue.sort((a,b)=>b.d-a.d);
  }

  update(cells,x,z,range,bare,version) {
    const moved=this.version!==version || range!==this.range || (this.x-x)**2+(this.z-z)**2>STEP**2;
    const reset=moved || bare!==this.bare;
    if(moved) {
      if(this.version!==version)this.survey.plans=new WeakMap();
      this.select(cells,x,z,range);
      Object.assign(this,{x,z,range,version});
    }
    this.bare=bare;
    if(!reset && !this.queue.length)return;
    const until=performance.now()+1.25;
    // Keep moving the near edge even on a slow frame. When driving the
    // ring usually needs only a handful of patches at its leading edge.
    for(let n=0;n<6 && this.queue.length;n++) {
      const p=this.queue.pop();
      p.sites=forestPatch(this.survey,cells,p.i,p.j);
      if(performance.now()>=until)break;
    }
    // Coalesce distant warm-up work. Positions are stable between uploads.
    if(!reset && this.queue.length && ++this.pending<4)return;
    this.pending=0;
    for(const mesh of this.meshes.values())mesh.count=0;
    for(const patch of this.patches.values()) {
      if(!patch.sites)continue;
      for(const o of patch.sites) {
        const type=bedTypes[o.kind];
        if(bare && type!==32 && type!==33)continue;
        const reach=Math.min(range,bedRanges[type])+BUFFER;
        if((this.x-o.x)**2+(this.z-o.z)**2>reach*reach)continue;
        let mesh=this.meshes.get(o.kind);
        if(!mesh) {
          mesh=batch(this.scene,models[o.kind](),bedMaterial(type,Math.min(range,bedRanges[type])),o.kind,
            type===31 || type===32);
          this.meshes.set(o.kind,mesh);
        }
        const {c,s}=o;
        matrix.set(c*o.r,0,s*o.depth,o.x, o.rise,o.h,o.cross,o.y, -s*o.r,0,c*o.depth,o.z, 0,0,0,1);
        tint.setRGB(o.red,o.light,o.blue);
        instance(mesh,matrix,tint);
      }
    }
    for(const mesh of this.meshes.values()) {
      const {woodland,reach}=mesh.material.userData;
      reach.value=Math.min(range,bedRanges[woodland]);
      upload(mesh);
    }
  }

  dispose() {
    this.queue.length=0;
    this.patches.clear();
    for(const mesh of this.meshes.values()) {
      mesh.removeFromParent();
      mesh.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.meshes.clear();
  }
}
