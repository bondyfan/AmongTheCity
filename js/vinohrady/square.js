// Everything that changes with the Prague calendar lives on the main
// thread. Static landmarks remain byte-identical across worker builds.
import { Mesh } from 'three';
import { Kit, LandmarkSink } from '../landmarkskit.js';
import { landmarkMaterial } from '../landmarksmat.js';
import { Frame } from '../landmarksframe.js';
import { basilica, stairY, capek, pavedAt, pavingHeight } from './plan.js';
import { benches, lamps, borderPlants } from './park.js';
import { eventAt, stalls, treeAt, fair, wares } from './market.js';

const axis=basilica(null);
const [cx,cz]=axis.xz(0,39);
function obstacle(frame,w,d,h) {
  return {x:frame.ox,z:frame.oz,ring:frame.ring(-w/2,w/2,-d/2,d/2),reach:Math.hypot(w,d)/2,h};
}
const fixed=[
  ...benches.map(([u,v,a])=>obstacle(axis.sub(u,v,0,a),2.08,.56,1.04)),
  ...lamps.map(([u,v])=>obstacle(axis.sub(u,v),.29,.29,4.6)),
  obstacle(new Frame(null,...capek,.98,-.21),1.58,.65,2.69),
  ...[-1,1].map(s=>obstacle(axis.sub(4.44*s,3.18),.44,6.36,3.25)),
];
export const movable=[
  ...stalls.map(([u,v,a])=>obstacle(axis.sub(u,v,0,a),2.98,2.33,3.32)),
  obstacle(axis.sub(...treeAt),2.03,1.95,9.78),
];
const stairBlock=obstacle(axis.sub(0,3.18),8.96,6.36,2.66);

export class Square {
  constructor(scene,world) {
    this.scene=scene;
    this.world=world;
    this.meshes=[];
  }
  floor(x,z,maxY) {
    const terrain=this.world.terrain;
    const step=stairY(terrain,x,z,maxY);
    if(Number.isFinite(step) || !pavedAt(x,z))return step;
    const top=terrain.heightAt(x,z)+pavingHeight;
    return top<=maxY ? top : -Infinity;
  }
  collide(pos,radius,opts) {
    if(Math.abs(pos.x-cx)>51+radius || Math.abs(pos.z-cz)>45+radius)return false;
    let hit=false;
    const push=o=>{
      if(Math.abs(pos.x-o.x)>o.reach+radius || Math.abs(pos.z-o.z)>o.reach+radius)return;
      if(opts?.aboveY>this.world.terrain.heightAt(o.x,o.z)+o.h+.2)return;
      hit=this.world._pushOutOfPoly(pos,radius,o.ring,null,true)||hit;
    };
    for(const o of fixed)push(o);
    if(this.season)for(const o of movable)push(o);
    if(!opts?.interior)push(stairBlock);
    return hit;
  }
  dispose() {
    for(const mesh of this.meshes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    this.meshes.length=0;
    this.key=null;
    this.season=null;
  }
  update(d2,s,weather,climate,ms) {
    const event=eventAt(ms,weather);
    const ultra=(s?.preset === 'custom' ? s.customBase : s?.preset) === 'ultra';
    const close=d2<(this.close?113:95)**2;
    const flowers=climate.bare || climate.autumn>.33 ? null :
      climate.spring>.22 ? [0xf8e2ac,0xe37535,0xffeed9] : [0xbe4150,0xeca5ad,0xe58552];
    const key=[event,close,ultra,flowers?.[0]].join('/');
    if(this.key===key)return;
    this.dispose();
    this.key=key;
    this.close=close;
    this.season=event;
    if(!event && !(close && flowers))return;
    const sink=new LandmarkSink(),k=new Kit(sink,0,this.world.terrain);
    if(event)fair(k,event,close);
    if(close && flowers)borderPlants(k,null,flowers,ultra);
    if(close && event && ultra)wares(k,event);
    // Keep vertices relative to the market for GPU precision at 94 km.
    for(let i=0;i<sink.pos.length;i+=3) {
      sink.pos[i]-=cx;
      sink.pos[i+2]-=cz;
    }
    const mesh=new Mesh(sink.geo(),landmarkMaterial());
    mesh.name='Vinohrady';
    mesh.position.set(cx,0,cz);
    mesh.castShadow=mesh.receiveShadow=true;
    this.scene.add(mesh);
    this.meshes.push(mesh);
  }
}

// Called on the existing climate tick. No calendar lookup, extra scene
// traversal or parked GPU allocation in other neighbourhoods.
export function updateSquare(scene,world,pos,s,weather,climate,ms) {
  if(!world || !pos)return;
  const d2=(pos.x-cx)**2+(pos.z-cz)**2;
  if(d2>(world.vinohrady?270:235)**2 || !world.terrain.ready(cx,cz)) {
    if(world.vinohrady) {
      world.vinohrady.dispose();
      world.vinohrady=null;
    }
    return;
  }
  (world.vinohrady??=new Square(scene,world)).update(d2,s,weather,climate,ms);
}
