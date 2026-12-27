import * as T from 'three';
import { chunkKey } from '../../geo.js';
import { ease, jitter } from '../brook.js';

// Ranges in metres. Reserve an entire swimming circuit, including the
// longest tail and the shift of the image through the water surface.
export const habitats={
  fish:     {pitch:1.85,reach:12,radius:.78,depth:.091,max:3,count:4},
  tadpole:  {pitch:1.21,reach:5.8,radius:.39,depth:.038,max:2,count:6},
  mosquito: {pitch:1.35,reach:4.8,radius:.49,depth:.024,max:2,count:7},
};

export function activity(c,night) {
  const dusk=4*night*(1-night);
  const warm=1-ease((c.autumn-.08)/.6);
  const calm=1-ease((c.wind-.42)/.92);
  return {
    fish:(1-.68*night)*(1-.55*c.rain),
    tadpole:warm*(1-.89*night)*(1-ease((c.rain-.23)/.67)),
    mosquito:warm*calm*(1-ease(c.rain/.34))*(.41+.5*dusk+.17*night),
  };
}

// The soil mesh includes short rushes after its height lattice. Cache
// their roots with the block so a worker replacement invalidates both.
const stems=new WeakMap();
function roots(block) {
  if (stems.has(block)) return stems.get(block);
  const {position,uv}=block.group.children[0].geometry.attributes,list=[];
  for (let k=block.height.length;k<position.count;k++) {
    if (uv.getY(k)!==0) continue;
    list.push({x:block.x+position.getX(k),z:block.z+position.getZ(k),r:.073});
    k++;
  }
  stems.set(block,list);
  return list;
}

function nearbyPlants(world,layer,eye,mats) {
  const plants=[];
  const close=(x,z)=>Math.abs(x-eye.x)<14 && Math.abs(z-eye.z)<14;
  for (const b of world.mappedWetlands?.nearby?.(eye.x,eye.z,14)??[])
    for (const p of roots(b)) if (close(p.x,p.z)) plants.push(p);
  const trunks=[];
  const n=world.trunksNear?.(eye.x,eye.z,15,world.terrain.heightAt(eye.x,eye.z)+.2,trunks)??0;
  for (let k=0;k<3*n;k+=3) plants.push({x:trunks[k],z:trunks[k+1],r:trunks[k+2]});
  if (!layer?.group?.visible) return plants;
  for (const [kind,m] of layer.pools) {
    if (!m.visible) continue;
    const a=m.instanceMatrix.array;
    for (let i=0;i<m.count;i++) {
      const x=a[16*i+12],z=a[16*i+14];
      if (!close(x,z)) continue;
      if (kind==='duckweed' || kind==='pad') {
        const size=Math.hypot(a[16*i],a[16*i+2]);
        mats.push({x,z,r:size*(kind==='pad'?.31:.49)});
      } else plants.push({x,z,r:.24});
    }
  }
  return plants;
}

// Read the rendered pond plane once per accepted site. The DEM water
// field is sampled before tessellation and can miss the surface by cm.
const down=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0),0,3);
function pondPatch(play,w,x,z,r) {
  const {world,waters}=play;
  if (!waters.openDisc(w,x,z,r+.8)) return;
  const key=chunkKey(x,z);
  const mesh=world.built.get(key)?.children.find(o=>o.material===world.mats.water);
  if (!mesh) return;
  const level=waters.level(w,x,z);
  for (let i=0;i<8;i++) {
    const t=i*Math.PI/4,u=x+r*Math.cos(t),v=z+r*Math.sin(t);
    if (!world.built.has(chunkKey(u,v)) || !waters.clear(u,v,w,.5) || waters.deck(u,v,level+6)) return;
    const f=waters.flow(w,u,v);
    if (f.fx || f.fz || world.naturalBanks?.heightAt(u,v)>level-.24) return;
  }
  mesh.updateWorldMatrix(true,false);
  down.ray.origin.set(x,level+1.5,z);
  const hit=down.intersectObject(mesh,false)[0];
  if (!hit || Math.abs(hit.point.y-level)>.1) return;
  const n=hit.face.normal;
  if (Math.abs(n.y)<.9996) return;
  return {mesh,key,water:hit.point.y,sx:-n.x/n.y,sz:-n.z/n.y,depth:.5};
}

function hollow(marsh,x,z,r,min) {
  const q=marsh?.at(x,z);
  if (!q || q.depth<min) return;
  for (let i=0;i<12;i++) {
    const t=i*Math.PI/6,u=r*Math.cos(t),v=r*Math.sin(t);
    const p=marsh.at(x+u,z+v);
    if (!p || p.depth<min*.87 || Math.abs(p.water-q.water-q.sx*u-q.sz*v)>.032) return;
  }
  return q;
}

// Fixed world lattice, independent of atlas load order and camera motion.
// Prefer already populated cells while walking to avoid reshuffling shoals.
export function survey(play,layer,eye,quality,previous) {
  const marsh=play.world.mappedWetlands, pond=play.pond.sites?.w;
  const mats=[],plants=nearbyPlants(play.world,layer,eye,mats),sites=[];
  for (const [kind,config] of Object.entries(habitats)) {
    const {reach,radius,depth,pitch}=config;
    const flying=kind==='mosquito';
    const limit=Math.ceil(config.max*quality);
    const choices=[];
    for (let i=Math.floor((eye.x-reach)/pitch);i<=Math.floor((eye.x+reach)/pitch);i++)
      for (let j=Math.floor((eye.z-reach)/pitch);j<=Math.floor((eye.z+reach)/pitch);j++) {
        const x=(i+.28+.44*jitter(i,j,61))*pitch,z=(j+.28+.44*jitter(i,j,62))*pitch;
        const d=Math.hypot(x-eye.x,z-eye.z);
        if (d>=reach) continue;
        const pool=marsh?.at(x,z);
        if (!pool && (!pond || kind==='tadpole')) continue;
        if (pool && (pool.depth<depth*.71 || (kind==='tadpole' && pool.depth>.152))) continue;
        const old=previous.find(a=>a.kind===kind && a.i===i && a.j===j);
        // A floating leaf can pass above a shoal. Prefer open windows
        // between mats, especially for larvae that stay in one pocket.
        const cover=!flying && mats.some(m=>(x-m.x)**2+(z-m.z)**2<(radius*.62+m.r)**2);
        const score=d-(old?reach*.35:0)+(cover?reach*.46:0);
        choices.push({i,j,x,z,score,old,pool});
      }
    choices.sort((a,b)=>a.score-b.score);
    let n=0;
    for (const {x,z,i,j,old,pool} of choices) {
      if (!pool && play.waters.at(x,z)!==pond) continue;
      const fits=r=>!sites.some(p=>(p.kind==='mosquito')===flying && (x-p.x)**2+(z-p.z)**2<(p.r+r+.18)**2)
        && !plants.some(p=>(x-p.x)**2+(z-p.z)**2<(r+p.r)**2);
      let scale=!pool && kind==='fish'?1.98:1,r=radius*scale;
      let q=fits(r) && (pool?hollow(marsh,x,z,r,depth):pondPatch(play,pond,x,z,r));
      if (!q && pool && kind==='fish') {
        // A smaller group of fry can use a gap too tight for adult fish.
        scale=.71;
        r=radius*scale;
        q=fits(r) && hollow(marsh,x,z,r,depth*scale);
      }
      if (!q || Math.abs(q.water-eye.y)>reach) continue;
      const seed=jitter(i,j,69);
      const count=Math.ceil(config.count*Math.min(scale,1)*(.62+.38*jitter(i,j,63))*quality);
      sites.push({i,j,x,z,r,kind,seed,count,scale,q,pond:pool?null:pond,age:old?.age??0});
      if (++n>=limit) break;
    }
  }
  return sites;
}
