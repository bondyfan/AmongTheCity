import * as THREE from 'three';
import { Batch, box } from '../../panel-view.js';
import { homeDetails } from '../../panel-home.js';
import { local } from '../../panel-plan.js';
import { polygonArea } from '../../geo.js';
import { finishes } from './model.js';
import { furniture } from './furniture.js';

// Clip wall finishes to the actual bays, preserving windows, doors and the
// neighbour's side of the partition. House floors use the original slab cuts.
export function surfaces(space,layout) {
  const {plan,floor,area,unit,slabs,walls}=space;
  const items=[], [,colour,style]=finishes.floor[layout.floor];
  for(const a of unit?[area]:slabs) {
    const inset=unit?.door ? .068 : 0;
    items.push(box(plan,(a.u1+a.u0)/2,floor.y+.012,(a.v1+a.v0)/2,
      a.u1-a.u0-2*inset,.009,a.v1-a.v0-2*inset,colour,0,style));
  }
  const [,paint,texture]=finishes.wall[layout.wall];
  const inner=polygonArea(plan.ring)>0?1:-1;
  for(const b of walls) {
    const lo=Math.max(floor.y,b.bot),hi=Math.min(floor.y+space.ceiling,b.top);
    if(hi-lo<.02 || b.hx<.02) continue;
    const c=Math.cos(b.yaw),s=Math.sin(b.yaw);
    for(const side of b.kind==='wall' ? [-1,1] : [inner]) {
      const t=side*(b.hz+.017);
      const x=b.x+s*t,z=b.z+c*t;
      let start=-b.hx,end=b.hx;
      if(unit) {
        const a=local(plan.fr,x,z),d=local(plan.fr,x+c,z-s);
        for(const axis of ['u','v']) {
          const delta=d[axis]-a[axis];
          const min=area[axis+'0']-a[axis], max=area[axis+'1']-a[axis];
          if(Math.abs(delta)<.00001) {
            if(min>.02 || max<-.02) end=start;
          } else {
            start=Math.max(start,Math.min(min/delta,max/delta));
            end=Math.min(end,Math.max(min/delta,max/delta));
          }
        }
      }
      if(end-start<.02) continue;
      const mid=(end+start)/2;
      items.push({x:x+c*mid,z:z-s*mid,y:(hi+lo)/2,hx:(end-start)/2,hy:(hi-lo)/2,
        hz:.003,yaw:b.yaw,col:paint,style:texture});
    }
  }
  return items;
}

async function photo(ctx,id) {
  const {getPhoto}=await import('../studio/album.js');
  const blob=await getPhoto(ctx,id);
  if(!blob) return null;
  const image=new Image(), url=URL.createObjectURL(blob);
  try {
    image.src=url;
    await image.decode();
    return image;
  } finally { URL.revokeObjectURL(url); }
}

function albumFrames(parent,ctx) {
  const active=new Map();
  function remove(i,entry) {
    const mesh=entry.mesh;
    active.delete(i);
    if(!mesh) return;
    mesh.removeFromParent();
    mesh.material.map.dispose();
    mesh.material.dispose();
    mesh.geometry.dispose();
  }
  function show(frames) {
    for(const [i,entry] of active) {
      if(frames.get(i)?.photo!==entry.photo) remove(i,entry);
    }
    for(const [i,a] of frames) {
      const place=mesh=>{
        const z=.059;
        mesh.position.set(a.x+Math.sin(a.yaw)*z,a.y+1.26,a.z+Math.cos(a.yaw)*z);
        mesh.rotation.y=a.yaw;
      };
      const entry=active.get(i);
      if(entry) {
        entry.place=place;
        if(entry.mesh) place(entry.mesh);
        continue;
      }
      const next={place,photo:a.photo};
      active.set(i,next);
      photo(ctx,a.photo).then(image=>{
        if(!image || active.get(i)!==next || ctx.signal.aborted) return;
        const map=new THREE.Texture(image);
        map.colorSpace=THREE.SRGBColorSpace;
        map.needsUpdate=true;
        const k=Math.min(.736/image.width,.49/image.height);
        const mesh=next.mesh=new THREE.Mesh(new THREE.PlaneGeometry(image.width*k,image.height*k),
          new THREE.MeshBasicMaterial({map}));
        next.place(mesh);
        parent.add(mesh);
      }).catch(()=>{}); // A missing private photo leaves its mat in place.
    }
  }
  return {show,clear:()=>show(new Map())};
}

export function mountDecor(ctx,space,initial,guest=false) {
  const {model,unit,fi}=space, h=model.house;
  const group=new THREE.Group();
  group.name='domov';
  const skins=new Batch(group), objects=new Batch(group), ghost=new Batch(group);
  const album=guest?null:albumFrames(group,ctx);
  const state={unit,fi,solids:[],brightness:1};
  let layout, closed=false, hidden, pictures;
  function show(layoutNext) {
    if(closed) return;
    layout=layoutNext;
    hidden=null;
    const changedWall=state.wall!==finishes.wall[layout.wall];
    const wasOn=state.brightness>0;
    state.wall=finishes.wall[layout.wall];
    state.brightness=finishes.light[layout.light][1];
    if(unit && model.homeDecor===state && h?.fi===fi) {
      if(changedWall && h.flat===unit) h.home.draw(homeDetails(h,unit));
      if(wasOn!==(state.brightness>0)) h.refresh();
    }
    skins.draw(surfaces(space,layout));
    draw(-1);
  }
  function draw(skip,preview,error) {
    if(closed) return;
    // Nudging the selected item changes only the preview batch. The last
    // committed placement remains solid until a successful save.
    if(hidden!==skip) {
      hidden=skip;
      const parts=[], solids=[];
      pictures=new Map();
      layout.items.forEach((a,i)=>{
        if(a.stored) return;
        const b=furniture(space,a,state.brightness,i===skip?[]:parts);
        if(a.photo && i!==skip) pictures.set(i,{...b,y:space.floor.y+.02,photo:a.photo});
        solids.push(b);
      });
      state.solids=solids;
      objects.draw(parts);
    }
    const sample=[], frames=new Map(pictures);
    if(preview) {
      const b=furniture(space,preview,state.brightness,sample,error?0xff5947:0x50f6b6);
      if(preview.photo) frames.set(skip,{...b,y:space.floor.y+.02,photo:preview.photo});
    }
    ghost.draw(sample);
    album?.show(frames);
  }
  function refresh() {
    if(unit && model.pieces.length && h?.fi===fi && h.detail && !h.inTransit && !model.damaged)
      h.show(fi,true,false,true);
  }
  function dispose() {
    if(closed) return;
    closed=true;
    album?.clear();
    group.removeFromParent();
    for(const b of [skins,objects,ghost]) b.clear();
    if(model.homeDecor===state) {
      delete model.homeDecor;
      refresh();
    }
  }
  try {
    show(initial);
    model.homeDecor=state;
    model.group.add(group);
    refresh();
    return {show,draw,dispose,refreshPhotos(){ album?.clear(); draw(-1); }};
  } catch(error) {
    dispose();
    throw error;
  }
}
