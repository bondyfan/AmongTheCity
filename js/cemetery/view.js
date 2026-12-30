import { InstancedMesh, MeshStandardMaterial, Matrix4, Color, Sphere } from 'three';
import { CHUNK } from '../config.js';
import { MOBILE } from '../mobile.js';
import { region } from '../regions.js';
import { SIDE, layout, planSquare } from './plan.js';
import { monument } from './models.js';
import { BURIAL } from './light.js';

const matrix=new Matrix4(), colour=new Color();
const material=new MeshStandardMaterial({vertexColors:true,roughness:.83});
material.userData.burial=BURIAL;
const sq=(a,b)=>a*a+b*b;
const range=(eye,x,z)=>sq(eye.x-x-SIDE/2,eye.z-z-SIDE/2);
const keyAt=(x,z)=>Math.floor(x/CHUNK)+','+Math.floor(z/CHUNK);

// A single owner for each 24 m square. Chunks supply both the readiness
// signal and the tree revision. No scans of the national list in play.
export class Cemeteries {
  blocks=new Map();
  batches=new Map();
  meshes=[];
  pending=[];
  chunks=[];

  update(world,eye,settings) {
    if (!region().czech || !world?.built || !world?.city?.chunkIndex || !world.terrain) {
      if(this.world) {
        this.world=null;
        this.blocks.clear();
        this.chunks.length=this.pending.length=this.meshes.length=0;
        for(const b of this.batches.values()) b.list.length=0;
      }
      return;
    }
    if(this.world!==world) {
      this.world=world;
      this.blocks.clear(); this.chunks=[]; this.x=undefined;
      world.cemeteries=this;
    }
    const reach=MOBILE || settings.preset==='low' ? 114 : settings.preset==='ultra' ? 228 : 171;
    const moved=this.x===undefined || sq(eye.x-this.x,eye.z-this.z)>2.8**2 || this.reach!==reach;
    let dirty=moved, changed;
    const terrain=world.terrain;
    for(const [key,group,trees,tile,grid,ver] of this.chunks) {
      if(group!==world.built.get(key) || trees!==world.trunks?.recs?.get(key) ||
        (tile && (grid!==terrain.grids.get(tile) || ver!==terrain._gridVer?.get(tile))))
        (changed ??= new Set()).add(key);
    }
    if(moved || changed) {
      this.x=eye.x; this.z=eye.z; this.reach=reach;
      const before=this.blocks.size;
      this.select(world,eye,reach,changed);
      dirty ||= before!==this.blocks.size;
    }
    const start=performance.now();
    while(this.pending.length) {
      const job=this.pending.pop();
      job.rows=planSquare(world,job.x,job.z,job.plots);
      this.blocks.set(job.key,job);
      dirty=true;
      if(performance.now()-start>1.8) break;
    }
    if(dirty && (this.blocks.size || this.meshes.length)) this.batch(eye,reach);
  }

  select(world,eye,reach,changed) {
    const n=Math.ceil((reach+20)/CHUNK), ix=Math.floor(eye.x/CHUNK),iz=Math.floor(eye.z/CHUNK);
    const terrain=world.terrain;
    this.chunks=[]; this.pending=[];
    const wanted=new Set();
    for(let i=ix-n;i<=ix+n;i++) for(let j=iz-n;j<=iz+n;j++) {
      const k=i+','+j, group=world.built.get(k);
      const ref=[k,group,world.trunks?.recs?.get(k)];
      this.chunks.push(ref);
      if(!group) continue;
      const green=world.city.chunkIndex.get(k)?.green;
      if(!green?.some(f=>f.t==='cemetery')) continue;
      if(terrain.grids && terrain.tile) {
        const tile=Math.floor(i*CHUNK/terrain.tile)+','+Math.floor(j*CHUNK/terrain.tile);
        ref.push(tile,terrain.grids.get(tile),terrain._gridVer?.get(tile));
      }
      const plots=green.filter(f=>f.t==='cemetery' && !f._burialDuplicate && f.o?.length>=3);
      for(let x=i*CHUNK;x<(i+1)*CHUNK;x+=SIDE) for(let z=j*CHUNK;z<(j+1)*CHUNK;z+=SIDE) {
        const d=range(eye,x,z);
        if(d>(reach+20)**2 || !plots.some(f=>{
          const p=layout(f);
          return p.x0<x+SIDE+2 && p.x1>x-2 && p.z0<z+SIDE+2 && p.z1>z-2;
        })) continue;
        const key=x+','+z;
        wanted.add(key);
        if(this.blocks.has(key) && changed) {
          for(const dx of [-5,SIDE+5]) for(const dz of [-5,SIDE+5])
            if(changed.has(keyAt(x+dx,z+dz))) this.blocks.delete(key);
        }
        if(!this.blocks.has(key)) this.pending.push({x,z,key,plots,d});
      }
    }
    for(const key of this.blocks.keys()) if(!wanted.has(key)) this.blocks.delete(key);
    this.pending.sort((a,b)=>b.d-a.d);
  }

  batch(eye,reach) {
    for(const b of this.batches.values()) b.list.length=0;
    for(const block of this.blocks.values()) for(const g of block.rows) {
      const d=sq(eye.x-g.x,eye.z-g.z);
      if(d>reach*reach) continue;
      const lod=d>(MOBILE ? 42 : 66)**2 ? 2 : d>(MOBILE ? 14 : 23)**2 ? 1 : 0;
      const v=lod===2 ? 0 : g.lit ? 2 : lod===1 ? 0 : g.variant;
      const key=lod*100+g.form*3+v;
      let batch=this.batches.get(key);
      if(!batch) {
        batch={geo:monument(g.form,v,lod),list:[],lod};
        this.batches.set(key,batch);
      }
      batch.list.push(g);
    }
    this.meshes.length=0;
    const ox=Math.round(eye.x),oz=Math.round(eye.z);
    for(const b of this.batches.values()) {
      if(!b.list.length) continue;
      if(!b.mesh || b.mesh.instanceMatrix.count<b.list.length) {
        b.mesh?.dispose();
        b.mesh=new InstancedMesh(b.geo,material,2**Math.ceil(Math.log2(Math.max(8,b.list.length))));
        b.mesh.name='Cemetery '+b.lod;
        b.mesh.receiveShadow=true;
        b.mesh.castShadow=b.lod!==2;
      }
      const m=b.mesh;
      m.position.set(ox,0,oz);
      m.updateMatrixWorld(true);
      m.count=b.list.length;
      let x0=Infinity,z0=Infinity,y0=Infinity,x1=-Infinity,z1=-Infinity,y1=-Infinity;
      for(let i=0;i<m.count;i++) {
        const {id,x,z,y,c,s,scale,lit}=b.list[i];
        x0=Math.min(x,x0); x1=Math.max(x,x1);
        z0=Math.min(z,z0); z1=Math.max(z,z1);
        y0=Math.min(y,y0); y1=Math.max(y,y1);
        matrix.set(c,0,-s,x-ox, 0,scale,0,y, s,0,c,z-oz, 0,0,0,1);
        m.setMatrixAt(i,matrix);
        const shade=.68+(id%57)*.01;
        m.setColorAt(i,colour.setRGB(shade*(.91+((id>>>8)%20)*.01),shade,lit && b.lod!==2 ? 1+id%2001*.013 : 0));
      }
      m.instanceMatrix.needsUpdate=true;
      m.instanceColor.needsUpdate=true;
      // Include tall posts and open leaves without a second matrix walk.
      const bounds=m.boundingSphere ??= new Sphere();
      bounds.center.set((x0+x1)/2-ox,(y0+y1)/2,(z0+z1)/2-oz);
      bounds.radius=.5*Math.hypot(x1-x0,y1-y0,z1-z0)+4;
      this.meshes.push(m);
    }
  }

  collide(pos,radius,y) {
    if(!this.blocks.size || !Number.isFinite(y)) return false;
    let hit=false;
    const r=radius+1.4;
    for(let x=Math.floor((pos.x-r)/SIDE)*SIDE;x<=pos.x+r;x+=SIDE)
      for(let z=Math.floor((pos.z-r)/SIDE)*SIDE;z<=pos.z+r;z+=SIDE) {
        const block=this.blocks.get(x+','+z);
        if(!block) continue;
        for(const g of block.rows) {
          const a=pos.x-g.x,b=pos.z-g.z;
          if(g.form===9 || Math.abs(a)>r || Math.abs(b)>r || y<g.y-.65 || y>g.y+2.1) continue;
          const u=a*g.c+b*g.s,v=b*g.c-a*g.s, head=v<.36-g.d;
          if(!head && (y>g.y+.27 || g.form===6)) continue;
          const du=g.w+radius-Math.abs(u),dv=g.d+radius-Math.abs(v);
          if(du<=0 || dv<=0) continue;
          const dx=du<dv ? du*(u<0?-1:1) : 0,dz=du<dv ? 0 : dv*(v<0?-1:1);
          pos.x+=dx*g.c-dz*g.s; pos.z+=dx*g.s+dz*g.c;
          hit=true;
        }
      }
    return hit;
  }
}
