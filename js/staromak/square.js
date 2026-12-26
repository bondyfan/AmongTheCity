import * as THREE from 'three';
import { Kit, LandmarkSink } from '../landmarkskit.js';
import { HUS } from '../landmarks-sloup.js';
import { landmarkMaterial } from '../landmarksmat.js';
import { groundFor } from '../terrain.js';
import { chunkKey } from '../geo.js';
import { pushOutPart } from '../carhull.js';
import { regionId } from '../regions.js';
import { marketSeason, market } from './market.js';
import { paving } from './paving.js';
import { palace, bellHouse } from './fronts.js';

const facades=[
  ['palác Kinských',chunkKey(-95606,-6255),palace],
  ['U Kamenného zvonu',chunkKey(-95589,-6238),bellHouse],
];
const husChunk=chunkKey(...HUS);

export function squareLayer(scene,world){
  const layers=new Map(),parts=[],t=world.terrain;
  function drop(key){
    const m=layers.get(key);
    if(!m)return;
    m.removeFromParent();
    m.geometry.dispose();
    layers.delete(key);
  }
  function draw(key,build){
    const sink=new LandmarkSink();
    build(new Kit(sink,0));
    const mesh=new THREE.Mesh(sink.geo(),landmarkMaterial());
    mesh.name='Rynek / '+key;
    mesh.receiveShadow=true;
    mesh.castShadow=key!=='dlažba';
    layers.set(key,mesh);
    scene.add(mesh);
    return mesh;
  }
  function solid(F,hw,hl,h,rc){
    parts.push({x:F.ox,z:F.oz,bot:F.y-.6,top:F.y+h,ch:F.nz,sh:F.nx,hw,hl,rc});
  }
  const hus={x:HUS[0],z:HUS[1],ch:1,sh:0,hw:4.39,hl:8.56,rc:4.32};
  const husY=t.heightAt(...HUS);
  const probe={x:0,z:0};
  const owners=new Map();
  let minute,season,marketType,detail=false;
  return {
    get marketType(){return marketType;},
    solidAt(x,y,z){
      probe.x=x;
      probe.z=z;
      return this.collide(probe,0,y);
    },
    collide(pos,radius,y){
      if(Math.abs(pos.x+95644)>36+radius||Math.abs(pos.z+6206)>40+radius)return false;
      let hit=false;
      if(world.built.get(husChunk)&&(y==null||y>=husY-.7&&y<husY+3)){
        hit=pushOutPart(pos,radius,hus);
      }
      for(const p of parts){
        if(y!=null&&(y<p.bot||y>=p.top))continue;
        if(pushOutPart(pos,radius,p))hit=true;
      }
      return hit;
    },
    update(d,s,climate,ms){
      // A hysteresis band avoids reallocating at the distance boundary.
      const close=(s?.preset === 'custom' ? s.customBase : s?.preset) === 'ultra'
        && d<(detail?164:132);
      const now=Math.floor(ms/60000);
      const type=now===minute&&climate===season?marketType:marketSeason(ms,climate);
      minute=now;
      season=climate;
      if(close!==detail||type!==marketType){
        if(close!==detail)for(const [name] of facades)drop(name);
        detail=close;
        marketType=type;
        drop('trhy');
        parts.length=0;
      }
      // Build at most one new batch per frame. Only the market creates
      // seasonal solids. Remove them in the same update as the geometry.
      if(type&&!layers.has('trhy')){
        draw('trhy',k=>market(k,world,type,detail,solid));
        return;
      }
      if(d>208)drop('dlažba');
      else if(d<180&&!layers.has('dlažba')){
        draw('dlažba',k=>paving(k,world));
        return;
      }
      for(const [name,key,build] of facades){
        const cell=world.city.chunkIndex.get(key);
        let f=owners.get(name);
        if(!cell||!f||!world.built.get(f._home)){
          f=cell?.buildings?.find(b=>b.n===name);
          owners.set(name,f);
        }
        if(!f||!world.built.get(f._home)){
          drop(name);
          continue;
        }
        const m=layers.get(name);
        const intact=!world.interiors?.models?.get(f._id)?.damaged;
        if(m)m.visible=intact;
        else if(intact){
          draw(name,k=>build(k,groundFor(f,t),detail));
          return;
        }
      }
    },
    dispose(){
      parts.length=0;
      for(const key of layers.keys())drop(key);
      if(world.oldSquare===this)delete world.oldSquare;
    },
  };
}

let active;
export function updateSquare(scene,world,d,s,season,ms){
  if(active&&(d>320||world!==active.world||scene!==active.scene)){
    active.layer.dispose();
    active=null;
  }
  if(!active&&d<274&&regionId()==='cz'&&world.terrain.ready(-95620,-6180)){
    const layer=squareLayer(scene,world);
    active={layer,scene,world};
    world.oldSquare=layer;
  }
  active?.layer.update(d,s,season,ms);
}
