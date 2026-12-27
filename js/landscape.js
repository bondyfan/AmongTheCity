import * as THREE from 'three';
import { distant, standMaterial, standMesh } from './woodland.js';
import { understory, leafGeometry, leafMaterial, updateLeaves } from './understory.js';
import { climate } from './climate.js';
import { CHUNK } from './config.js';
import { OrchardLayer } from './orchards/layer.js';

const NEAR=120, FAR=480;
const dist=(x,z,x0,z0,size)=>Math.hypot(Math.max(0,x0-x,x-x0-size),Math.max(0,z0-z,z-z0-size));

// Regenerate only dirty cells. No extra tile requests, cloned world, textures
// or colliders. One small CPU slice between frames, including after a jump.
export class Landscape {
  constructor(scene,world,id) {
    this.world=world;this.island=id==='mahe';
    if(id==='cz')this.orchards=new OrchardLayer(scene,world);
    this.root=new THREE.Group();this.root.name='landscape';scene.add(this.root);
    this.uniforms={uWoodRing:{value:new THREE.Vector4()},uWoodRange:{value:new THREE.Vector4()}};
    this.ridge=standMaterial(this.uniforms,true);
    this.scrub=standMaterial(this.uniforms,false);
    this.blade=leafMaterial(this.uniforms.uWoodRange);
    this.leaf=leafGeometry(this.island);
    this.patches=new Map();this.todo=[];this.job=null;
    this.x=this.z=Infinity;this.age=1;this.lastMs=0;
    world.city?.onTileLoaded?.(({cells,roads})=>{
      if(roads?.length && cells?.size)this.roadsArrived(cells);
    });
  }
  // The horizon has no chunk group to swap. Its canopy raster may arrive
  // before the vectors. Also cancel a generator paused halfway across a patch.
  roadsArrived(cells) {
    const touches=p=>{
      const i=p.x/CHUNK,j=p.z/CHUNK,n=p.size/CHUNK;
      for(let x=i-1;x<=i+n;x++)for(let z=j-1;z<=j+n;z++)
        if(cells.has(x+','+z))return true;
      return false;
    };
    for(const p of this.patches.values())if(touches(p))this.release(p);
    if(this.job && touches(this.job))this.job=this.iter=null;
    this.age=1;
  }
  quality(radius,on) {
    const low=radius<35;
    if(this.low!==low||this.bare!==climate.bare||!on)this.reset();
    this.low=low;this.enabled=on;this.bare=climate.bare;
    this.step=low?20:16;
    this.far=low?2050:2680;this.near=low?125:195;
    this.uniforms.uWoodRange.value.set(this.far,this.near,low?31:50,0);
  }
  release(p) {
    for(const mesh of p.meshes){
      this.root.remove(mesh);
      mesh.geometry.dispose();
    }
    if(!p.far)this.dirty=true;
    this.patches.delete(p.key);
  }
  reset() {
    for(const p of this.patches.values())this.release(p);
    if(this.detail) {
      this.detail.removeFromParent();this.detail.dispose();this.detail=null;
    }
    this.dirty=true;
    this.todo.length=0;this.job=this.iter=null;this.age=1;
  }
  dispose() {
    this.orchards?.dispose();
    this.reset();this.root.removeFromParent();
    for(const res of [this.leaf,this.ridge,this.scrub,this.blade])res.dispose();
  }
  plan(x,z,open) {
    this.age=0;this.x=x;this.z=z;this.open=open;
    const world=this.world,T=world.terrain.tile, list=[];
    for(const p of this.patches.values()){
      if(dist(x,z,p.x,p.z,p.size)>(p.far?this.far+210:this.near+62))this.release(p);
    }
    for(const far of [false,true]) {
      if(far&&!open)continue;
      const size=far?FAR:NEAR, range=far?this.far+84:this.near+38;
      for(let j=Math.floor((z-range)/size);j<=Math.floor((z+range)/size);j++){
        for(let i=Math.floor((x-range)/size);i<=Math.floor((x+range)/size);i++){
          const px=i*size,pz=j*size,d=dist(x,z,px,pz,size);
          if(d>range)continue;
          const tile=Math.floor(px/T)+','+Math.floor(pz/T);
          const canopy=world.canopy.grids.get(tile),terrain=world.terrain.grids.get(tile);
          const cell=i+','+j,key=size+':'+cell,group=far?null:world.built.get(cell);
          const ver=world.terrain._gridVer?.get(tile)??0,old=this.patches.get(key);
          if(!terrain||!canopy||(!far&&(!group||world._detail.get(cell)!=='full'||group.userData.guessedGround))){
            if(old)this.release(old);
            continue;
          }
          if(old&&old.group===group&&old.canopy===canopy&&old.terrain===terrain&&old.ver===ver)continue;
          if(this.job?.key===key) continue;
          list.push({x:px,z:pz,d,size,key,far,group,canopy,terrain,ver,meshes:[]});
        }
      }
    }
    this.todo=list.sort((a,b)=>a.d-b.d||Number(a.far)-Number(b.far));
  }
  generate(p) {
    const args=[this.world,p.x,p.z,p.size,this.island];
    return p.far?distant(...args,this.step):understory(...args,this.low);
  }
  mount(p,items) {
    const old=this.patches.get(p.key);
    if(old)this.release(old);
    const add=mesh=>{if(mesh){p.meshes.push(mesh);this.root.add(mesh)}};
    add(standMesh(p.far?items:items.shrubs,p.far?this.ridge:this.scrub,p.x,p.z,p.size));
    if(!p.far){
      p.sprouts=new Float32Array(items.sprouts);
      this.dirty=true;
    }
    this.patches.set(p.key,p);
  }
  update(camera,dt,active) {
    const t=performance.now(),world=this.world,{x,z}=camera.position;
    this.lastMs=0;
    this.root.visible=active&&this.enabled&&world.mats.trees!==false;
    if(!this.root.visible) {
      if(this.patches.size||this.job)this.reset();
      return;
    }
    // A shell has ground and buildings, but no trees. Start inside the full
    // ring. The outer streaming edge can run hundreds of metres further.
    const edge=world.viewChunks*120;
    const open=(this.root.parent?.fog?.far??0)>edge+100;
    const u=this.uniforms.uWoodRing.value;
    // Match the near world's screen-door pattern. Start no later than its
    // dissolve, with a crown-width margin for trees straddling a boundary.
    const outer=world.edgeR??edge;
    u.set(world.edgeX??x,world.edgeZ??z,Math.min(edge-104,outer-212),Math.min(edge+24,outer-32));
    const moved=Math.hypot(x-this.x,z-this.z);
    this.age+=dt;
    if(moved>300)this.reset();
    if(moved>25||this.age>.52||this.open!==open)this.plan(x,z,open);
    const limit=this.low?.85:1.15;
    while(performance.now()-t<limit) {
      if(!this.job){
        const p=this.todo.shift();
        if(!p)break;
        this.job=p;this.iter=this.generate(p);
      }
      const result=this.iter.next();
      if(result.done){
        this.mount(this.job,result.value);this.job=this.iter=null;
      }
    }
    updateLeaves(this,x,z);
    for(const p of this.patches.values())if(p.far)for(const mesh of p.meshes)mesh.visible=open;
    this.lastMs=performance.now()-t;
  }
  stats() {
    let far=0,shrubs=0,leaves=this.detail?.count??0,bytes=0;
    if(this.detail)bytes+=this.detail.instanceMatrix.count*76;
    for(const p of this.patches.values())bytes+=p.sprouts?.byteLength??0;
    for(const p of this.patches.values())for(const m of p.meshes){
      const count=m.geometry.instanceCount;
      if(p.far)far+=count;else shrubs+=count;
      bytes+=count*40;
    }
    return {far,shrubs,leaves,bytes,queue:this.todo.length,open:this.open};
  }
}
