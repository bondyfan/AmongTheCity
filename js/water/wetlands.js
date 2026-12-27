import * as T from 'three';
import { CHUNK } from '../config.js';
import { regionId } from '../regions.js';
import { wetlandSites } from './wetland-sites.js';
import { plantGeometry, plantMaterials } from './wetland-plants.js';
import { duckweedMaterial } from './duckweed.js';
import { WetlandLight } from './wetland-light.js';
import { ShoreProfile, bankMaterial } from './shore-profile.js';
import { ShoreGrass } from './shore-grass.js';
import { shoreDebris } from './shore-debris.js';
import { MappedWetlands } from './mapped-wetlands.js';
import { marshSites, floatingLeaf, padGeometry } from './marsh-plants.js';

const limits={cattail:240,reed:210,sedge:210,herb:48,straw:80,duckweed:260,pad:36};
// Fade smaller silhouettes first. Keep an extra survey step beyond the
// last visible blade so refreshing the ring doesn't move a row of plants.
const fades={cattail:[34,49],reed:[34,49],sedge:[21,33],herb:[15,24],straw:[21,33]};
const matrix=new T.Matrix4(), tint=new T.Color();

// Keep the launch area, the hull and the way onto a moored boat clear.
// Snapshot the axes so a moving boat cannot shear a multi-frame survey.
function berths(boats,x,z) {
  const boxes=[];
  for (const b of boats??[]) {
    if (Math.abs(b.x-x)>70 || Math.abs(b.z-z)>70) continue;
    boxes.push({x:b.x,z:b.z,s:Math.sin(b.heading),c:Math.cos(b.heading),
      side:b.type.beam*.5+.82,end:b.type.len*.5+1.05});
  }
  return boxes;
}

function underHull(boxes,p,pad=0) {
  for (const b of boxes) {
    const dx=p.x-b.x,dz=p.z-b.z;
    if (Math.abs(dx*b.c-dz*b.s)<b.side+pad && Math.abs(dx*b.s+dz*b.c)<b.end+pad) return true;
  }
  return false;
}

// One camera ring shared by the two renderers. Only the plants closest
// to water are expensive, so build templates lazily on the first wet bank.
export class Wetlands {
  constructor(scene,world,region=regionId()) {
    this.scene=scene;
    this.world=world;
    this.region=region;
    this.pools=new Map();
    this.staging=new Map();
    this.eye=new T.Vector3();
    this.check=0;
  }

  update(eye,s,climate,now,boats) {
    const preset=s?.preset==='custom'?s.customBase:s?.preset;
    const high=eye.y-this.world.terrain.heightAt(eye.x,eye.z)>49;
    if (this.region==='cz' && this.world.city.tile && !high) {
      this.marsh??=new MappedWetlands(this.scene,this.world);
      this.marsh.update(eye,preset,!!climate.bare,now,s?.grass!==false);
    }
    if (this.region!=='cz' || high || (preset!=='ultra' && !this.world.mappedWetlands)) {
      if (this.group || this.job || this.anchor || (high && this.marsh)) this.dispose(high);
      return;
    }
    this.eye.copy(eye);
    const season=climate.bare?'winter':climate.spring>.4?'spring':climate.autumn>.4?'autumn':'summer';
    // Let a nearly completed survey finish during a drive. A teleport
    // should cut it short, as the old bank is already out of range.
    const moved=!this.anchor || Math.hypot(eye.x-this.anchor.x,eye.z-this.anchor.z)>(this.job?24:6);
    const changed=this.season!==season || this.preset!==preset || this.grassEnabled!==s?.grass;
    if (changed || moved || (!this.job && now>=this.check)) {
      const x=eye.x,z=eye.z, water=[];
      if (preset==='ultra') for (let i=Math.floor((x-64)/CHUNK);i<=Math.floor((x+64)/CHUNK);i++)
        for (let j=Math.floor((z-64)/CHUNK);j<=Math.floor((z+64)/CHUNK);j++) {
          const key=i+','+j;
          if (!this.world.city.chunkIndex.get(key)?.water?.length) continue;
          const group=this.world.built.get(key);
          if (group) water.push(group);
        }
      const blocks=this.marsh?.nearby(x,z,54)??[];
      water.push(...blocks);
      if (water.length) for (const {deck} of this.world.piers?.live?.values()??[]) {
        const [l,t,r,b]=deck.box;
        if (l<x+65 && r>x-65 && t<z+65 && b>z-65) water.push(deck);
      }
      this.check=now+420;
      const boxes=water.length?berths(boats,x,z):[];
      const activity=boxes.length!==this.boxes?.length || boxes.some((b,i)=>{
        const o=this.boxes[i];
        return Math.abs(b.x-o.x)+Math.abs(b.z-o.z)>.52 || b.s*o.s+b.c*o.c<.98 || b.side!==o.side;
      });
      if (moved || activity || changed || water.length!==this.water.length || water.some((g,i)=>g!==this.water[i])) {
        this.preset=preset;
        this.grassEnabled=s?.grass;
        this.anchor={x,z};
        this.water=water;
        this.boxes=boxes;
        this.season=season;
        if (!water.length || (season==='winter' && this.group?.userData.season!=='winter') ||
            (this.shown && Math.hypot(x-this.shown.x,z-this.shown.z)>18)) {
          this.hide();
        }
        this.job=water.length?this.fill(x,z,season,blocks):null;
      }
    }
    if (this.job) {
      const end=performance.now()+.65;
      do {
        if (this.job.next().done) {this.job=null;break;}
      } while (performance.now()<end);
    }
  }

  hide() {
    if (!this.group) return;
    this.group.visible=false;
    this.shown=null;
    this.world.wetlandBank=this.world.naturalBanks??null;
    const water=this.world.mats.water;
    delete water.userData.wetlandMap;
    water.uniforms.uWetland.value=null;
    water.uniforms.uHasWetland.value=0;
  }

  *fill(x,z,season,blocks=[]) {
    const blocked=(p,pad=0)=>underHull(this.boxes,p,pad) ||
      this.world.piers?.blocked?.(p.x,p.z,.95+pad);
    const bank=new ShoreProfile(season==='winter',blocked,this.world.naturalBanks);
    const sites=this.preset==='ultra'?yield* wetlandSites(this.world,x,z,60,bank):[];
    if (blocks.length) yield* marshSites(sites,this.marsh,blocks,x,z,this.preset,this.grassEnabled!==false,season==='winter');
    const fringe=bank.indices.length || bank.margin.length;
    if (!sites.length && !fringe) {
      this.hide();
      return;
    }
    if (!this.group) {
      this.group=new T.Group();
      this.group.name='wetlands';
      this.light=new WetlandLight();
      this.scene.add(this.group);
    }
    const winter=season==='winter',spring=season==='spring',autumn=season==='autumn';
    const growth=winter ? .74 : spring ? .78 : 1;
    const lists=new Map(),distance=a=>(a.x-x)**2+(a.z-z)**2;
    for (const a of sites) {
      if (blocked(a)) continue;
      if (winter && (floatingLeaf(a.kind)||a.kind==='herb'||a.tone<.42)) continue;
      if (winter && (a.kind==='reed'||a.kind==='sedge') && a.tone<.85) continue;
      if (floatingLeaf(a.kind) && (spring || autumn) && a.tone<.75) continue;
      if (a.kind==='herb' && (spring || autumn)) continue;
      const kind=winter && a.kind!=='cattail'?'straw':a.kind;
      if (!floatingLeaf(kind) && distance(a)>(fades[kind][1]+7)**2) continue;
      if (!lists.has(kind)) lists.set(kind,[]);
      lists.get(kind).push(a);
    }
    for (const kind of lists.keys()) {
      if (this.pools.has(kind)) continue;
      yield;
      const floating=floatingLeaf(kind);
      const water=this.world.mats.water;
      const materials=floating?null:plantMaterials(water,this.eye,fades[kind],this.light.map);
      const material=kind==='pad'?new T.MeshStandardMaterial({vertexColors:true,roughness:.48,side:T.DoubleSide}):
        floating ? yield* duckweedMaterial(water) : materials.mat;
      const g=kind==='pad'?padGeometry():floating?new T.PlaneGeometry(1,.84,5,4).rotateX(-Math.PI/2):plantGeometry(kind,winter);
      const mesh=new T.InstancedMesh(g,material,limits[kind]);
      mesh.name='wetland-'+kind;
      mesh.userData.winter=winter;
      mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(3*limits[kind]),3);
      mesh.count=0;
      mesh.visible=false;
      mesh.castShadow=!floating;
      mesh.receiveShadow=true;
      if (!floating) mesh.customDepthMaterial=materials.depth;
      this.pools.set(kind,mesh);
      this.staging.set(kind,{matrix:new Float32Array(16*limits[kind]),color:new Float32Array(3*limits[kind])});
      this.group.add(mesh);
    }
    // Never edit the visible buffer across multiple frames.
    for (const [kind,list] of lists) {
      const max=kind==='duckweed' && !blocks.length?120:limits[kind];
      const cap=Math.round(max*({low:.18,medium:.42,high:.73}[this.preset]??1));
      if (list.length>cap) {
        list.sort((a,b)=>distance(a)-distance(b));
        list.length=cap;
      }
      const buffer=this.staging.get(kind),floating=floatingLeaf(kind);
      for (let i=0;i<list.length;i++) {
        if (i%24===0) yield;
        const a=list[i],h=floating?a.h:a.h*growth;
        const w=floating?h:.84+.29*a.tone;
        const c=Math.cos(a.yaw)*w,d=Math.sin(a.yaw)*w;
        const b=.75+.38*a.tone;
        if (floating) {
          matrix.set(c,0,d,a.x, c*a.sx-d*a.sz,1,d*a.sx+c*a.sz,a.y+.012, -d,0,c,a.z, 0,0,0,1);
          tint.setRGB(b,autumn ? .72*b : b,b);
        } else {
          const ground=bank.heightAt(a.x,a.z);
          matrix.set(c,0,d,a.x, 0,h,0,Math.max(a.y,ground), -d,0,c,a.z, 0,0,0,1);
          if (winter) tint.setRGB(1.24*b,1.02*b,1.41*b);
          else tint.setRGB(b,.9+.2*a.tone,b);
        }
        matrix.toArray(buffer.matrix,i*16);
        tint.toArray(buffer.color,i*3);
      }
    }
    yield* this.light.survey(lists,growth);
    if (fringe && !this.bank) {
      const mat=yield* bankMaterial();
      this.bank=new T.Mesh(new T.BufferGeometry(),mat);
      this.bank.name='Wetland bank';
      this.bank.receiveShadow=true;
      this.bank.visible=false;
      this.group.add(this.bank);
      this.debris=new T.Mesh(new T.BufferGeometry(),mat);
      this.debris.name='Shore roots and litter';
      this.debris.receiveShadow=true;
      this.debris.visible=false;
      this.group.add(this.debris);
    }
    // Keep a fixed ceiling even in a maze of inlets. Prepare the replacement
    // off screen so foliage, bank contact and debris always switch together.
    let details=null,geometry=null;
    if (fringe) {
      if (!this.grass) {
        yield;
        this.grass=new ShoreGrass(this.group,this.world.mats.water,this.eye,this.light.map);
      }
      yield* this.grass.stage(bank,this.world.terrain,season);
      bank.margin.sort((a,b)=>a.dist-b.dist);
      details=yield* shoreDebris(bank,season);
      yield;
      if (bank.indices.length) geometry=bank.geometry();
    }
    yield;
    if (this.bank) {
      this.bank.visible=!!geometry;
      this.debris.visible=!!details;
      if (details) {
        this.debris.geometry.dispose();
        this.debris.geometry=details;
      }
      if (this.bank.visible) {
        this.bank.geometry.dispose();
        this.bank.geometry=geometry;
      }
      if(fringe) this.grass.commit();
      else this.grass?.hide();
    }
    this.light.commit();
    this.world.wetlandBank=this.world.naturalBanks??(this.bank?.visible?bank:null);
    const water=this.world.mats.water;
    water.userData.wetlandMap=this.light.map;
    water.uniforms.uWetland.value=this.light.map;
    water.uniforms.uHasWetland.value=1;
    this.shown={x,z};
    for (const [kind,m] of this.pools) {
      m.count=lists.get(kind)?.length??0;
      m.visible=!!m.count;
      if (!m.visible) continue;
      if (kind==='cattail' && m.userData.winter!==winter) {
        m.geometry.dispose();
        m.geometry=plantGeometry(kind,winter);
        m.userData.winter=winter;
      }
      const buffer=this.staging.get(kind);
      m.instanceMatrix.array.set(buffer.matrix);
      m.instanceColor.array.set(buffer.color);
      m.instanceMatrix.needsUpdate=m.instanceColor.needsUpdate=true;
      m.computeBoundingSphere();
      m.boundingSphere.radius+=.2;
    }
    this.group.userData.season=season;
    this.group.visible=lists.size>0 || !!fringe;
  }

  dispose(releaseAtlas=true) {
    if (releaseAtlas) {this.marsh?.dispose();this.marsh=null;}
    this.hide();
    this.light?.map.dispose();
    if (this.bank) {
      this.debris.geometry.dispose();
      this.grass?.dispose();
      this.bank.geometry.dispose();
      this.bank.material.map.dispose();
      this.bank.material.dispose();
    }
    this.light=this.bank=this.debris=this.grass=null;
    this.group?.removeFromParent();
    for (const m of this.pools.values()) {
      m.material.map?.dispose();
      m.material.dispose();
      m.customDepthMaterial?.dispose();
      m.geometry.dispose();
      m.dispose();
    }
    this.pools.clear();
    this.staging.clear();
    this.anchor=this.water=this.boxes=this.job=this.group=null;
  }
}
