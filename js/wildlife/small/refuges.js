import { chunkKey, distPointToSegment } from '../../geo.js';
import { metalFence } from '../../metal-fence-plan.js';
import { SEAT_H } from '../../street-benches.js';
import { brookAt } from '../../water/brook.js';
import { clearGround } from '../habitat.js';
import { verge } from './habitat.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const cityAnimal=k=>k==='cat'||k==='rat'||k==='mouse';

// Use the drawn trunk's axis, including its lean. near() also returns
// garden posts on CityWorld, so read the tree index itself here.
function trunk(world,a) {
  let best=6.5,tree;
  world.trunks?.visitTrees(a.x,a.z,best,(x,z,r,y,h,cx,cz)=>{
    const d=Math.hypot(x-a.x,z-a.z);
    if(d>=best || d<r+1 || h<1.6 || Math.abs(y-a.y)>1.5) return;
    const dx=(x-a.x)/d,dz=(z-a.z)/d;
    const height=Math.min(h-.25,1.8+a.seed*1.35);
    best=d;
    tree={type:'tree',x:x-dx*(r+.09),z:z-dz*(r+.09),height,
      leanX:(cx-x)/h,leanZ:(cz-z)/h,r};
  });
  return tree;
}

function furniture(world,a,cell) {
  const targets=[];
  const cat=a.kind==='cat';
  for(const item of cell.furniture??[]) {
    if(item.k!=='bench'||item._bench==='divided') continue;
    const [x,z]=item.p[0],d=Math.hypot(a.x-x,a.z-z);
    if(d>=6.8 || d<1.1) continue;
    const seat=world.built.get(chunkKey(x,z))?.userData?.benches?.[item._id];
    if(!seat || Math.abs(a.y-seat[0])>1 || cat && (a.x-x)*Math.sin(seat[1])+(a.z-z)*Math.cos(seat[1])<.52*d) continue;
    targets.push({x,z,d,type:cat?'bench':'under',top:seat[0]+SEAT_H,yaw:seat[1]});
  }
  if(!cat) return targets;
  const hit={};
  function offer(x,z,u,v,height,barrier,piece,base,lotId,lot) {
    const d=distPointToSegment(a.x,a.z,x,z,u,v,hit);
    if(d<1.5 || d>=6.8 || Math.min(hit.t,1-hit.t)*Math.hypot(u-x,v-z)<.45) return;
    const dx=(hit.x-a.x)/d,dz=(hit.z-a.z)/d;
    targets.push({x:hit.x+dx*1.1,z:hit.z+dz*1.1,d,type:'fence',barrier,piece,lotId,lot,
      top:(base??world.terrain.heightAt(hit.x,hit.z))+height});
  }
  // Rendered garden frontages include procedural panels that do not
  // appear in the map. Broken panels and open gates are not obstacles.
  const fences=world.gardens?.fences;
  for(const [id,lot] of fences?.active??[]) {
    if(a.x<lot.x0-7 || a.x>lot.x1+7 || a.z<lot.z0-7 || a.z>lot.z1+7) continue;
    for(const piece of lot.parts) {
      const height=piece.metalHeight??lot.item?.high;
      if(piece.broken || !height || height>1.85 || piece.kind==='gate') continue;
      for(const {a:p,b:q} of piece.panels??[piece])
        offer(p.x,p.z,q.x,q.z,height,null,piece,Math.max(p.y,q.y),id,lot);
    }
  }
  for(const f of cell.barriers??[]) {
    if(f.k!=='fence' || (f.h??1.7)>1.85 || f._rim || (fences?.metal && metalFence(f))) continue;
    for(let i=1;i<f.p.length;i++) {
      const [x,z]=f.p[i-1],[u,v]=f.p[i];
      offer(x,z,u,v,f.h??1.7,f);
    }
  }
  return targets.sort((p,q)=>p.d-q.d).slice(0,3);
}

function greenery(world,a) {
  let best=4.8,target;
  const find=(x,z)=>{
    const d=Math.hypot(x-a.x,z-a.z);
    if(d>1.3 && d<best) {best=d;target={type:'bush',x,z};}
  };
  const forest=world.forest;
  if(forest?.growth && !forest.bare) {
    const patches=forest.underwood?.patches;
    if(patches) {
      for(let i=Math.floor((a.x-5)/10);i<=Math.floor((a.x+5)/10);i++)
        for(let j=Math.floor((a.z-5)/10);j<=Math.floor((a.z+5)/10);j++)
          for(const p of patches.get(i+','+j)?.sites??[])
            if(p.kind==='fern'||p.kind==='berry'||p.kind==='beech') find(p.x,p.z);
    } else {
      const brush=forest.brush,m=brush?.instanceMatrix.array;
      for(let i=0;i<brush?.count;i++) find(m[16*i+12],m[16*i+14]);
    }
  }
  return target;
}

// Probe a short route only when a territory enters the ring. Never use a
// saved surfaceY object, since the city overwrites it on the next query.
function* route(world,a,end) {
  const d=distance(a,end),n=Math.ceil(d/.29);
  const dx=(end.x-a.x)/d,dz=(end.z-a.z)/d;
  const pad=a.kind==='cat'?.18:.08;
  const heights=[],owners=new Map();
  let y=a.y;
  for(let i=0;i<=n;i++) {
    if(i%4===0) yield;
    const x=a.x+dx*d*i/n,z=a.z+dz*d*i/n,key=chunkKey(x,z);
    const cell=world.city.chunkIndex.get(key),group=world.built.get(key);
    if(!cell || !group || world.terrain.ready?.(x,z)===false) return;
    owners.set(key,group);
    const {y:base,road}=world.surfaceY(x,z);
    if(road && (!cityAnimal(a.kind)||verge(cell,x,z)<.65)) return;
    // The wheel contact is 5 cm above grass but can be below paving.
    // Plant cat paws on the walking surface in both cases.
    const floor=a.kind==='cat'?world.walkY(x,z):cityAnimal(a.kind)?Math.max(base,world.walkY(x,z)):base;
    if(Math.abs(floor-base)>.52 || i && Math.abs(y-floor)>.21) return;
    y=floor;
    if(!clearGround(world,x,z,y,pad) || world.mappedWetlands?.at(x,z)?.depth>0 ||
       brookAt(cell.local??cell,x,z,world.terrain)?.depth>0) return;
    const above=end.type==='fence' && Math.abs(d*(1-i/n)-1.1)<.45;
    if(!above && world.gardens?.contacts.collide({x,z},pad+.08,{y})) return;
    for(const f of cell.barriers??[]) {
      if(above && (f===end.barrier || end.piece?.metalHeight && f.k==='fence')) continue;
      for(let j=1;j<f.p.length;j++) {
        const [u,v]=f.p[j-1],[b,c]=f.p[j];
        if(distPointToSegment(x,z,u,v,b,c)<pad+.16) return;
      }
    }
    heights.push(y);
  }
  if(end.type==='bench' && Math.abs(end.top-SEAT_H-y)>.18) return;
  if(end.type==='fence' && (!(end.top>Math.max(y,heights[0])+.25) ||
      end.top-Math.min(y,heights[Math.floor((d-2.2)*n/d)])>2.05)) return;
  const approach=end.type==='fence'?d-2.2:end.type==='bench'?d-.91:d;
  return {d,dx,dz,heights,owners,end,approach,yaw:Math.atan2(-dz,dx)};
}

export function* refuge(world,a,grass,trees) {
  const path=yield* shelter(world,a,grass,trees);
  if(!path) return;
  // A second, short checked exit lets the animal bolt away when the
  // player is standing between it and its usual shelter.
  const d=Math.min(path.d,2.4);
  path.back=yield* route(world,a,{type:'ground',x:a.x-path.dx*d,z:a.z-path.dz*d});
  return path;
}

function* shelter(world,a,grass,trees) {
  const cell=world.city.chunkIndex.get(chunkKey(a.x,a.z));
  const options=a.kind==='squirrel' && trees?[trunk(world,a)]:cityAnimal(a.kind)?furniture(world,a,cell):[];
  for(const preferred of options) {
    if(!preferred) continue;
    const path=yield* route(world,a,preferred);
    if(path) return path;
  }
  const cover=greenery(world,a);
  if(cover) {
    const path=yield* route(world,a,cover);
    if(path) return path;
  }
  const range=a.kind==='cat'?5.4:a.kind==='newt'||a.kind==='grasshopper'?1.45:3.1;
  let fallback;
  for(let i=0;i<4;i++) {
    const t=a.angle+i*1.57,x=a.x+Math.cos(t)*range,z=a.z+Math.sin(t)*range;
    // Uncommitted grass masks would queue streaming work just for an animal.
    const tall=grass?.enabled && grass.mask.masks.has(chunkKey(x,z)) && grass.mask.heightAt(x,z)>=17;
    if(!tall && fallback) continue;
    const path=yield* route(world,a,{type:tall?'grass':'ground',x,z});
    if(path && tall) return path;
    fallback??=path;
  }
  return fallback;
}
