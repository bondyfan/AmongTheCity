import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import './car-canvas.mjs';
import { CHUNK } from '../js/config.js';
import { chunkKey, pointInPolygon } from '../js/geo.js';
import { KIND } from '../js/birdsites.js';
import { BAR, DOG } from '../js/clubs/plan.js';
import { worldAt as mallAt, BASE } from '../js/palac/plan.js';
import { axis, garageCamera, mouth, threshold } from '../js/palac/garage-plan.js';
import { worldAt } from '../js/station-layout.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { scanStep }=await import('../js/birdscan.js');
const { StationPassages }=await import('../js/station-passages.js');
const { MusicClubs }=await import('../js/clubs/world.js');
const { GrassAccess }=await import('../js/grass-access.js');
const { SceneDraws, STRIDE }=await import('../js/webgpu/scene.js');
const { ResourceCache }=await import('../js/webgpu/geometry.js');
const { shader }=await import('../js/webgpu/shaders.js');

function fixture(t) {
  const {window,document,GPUBufferUsage}=globalThis;
  Object.assign(globalThis,{window:new EventTarget(),
    document:Object.assign(new EventTarget(),{createElement:document.createElement}),
    GPUBufferUsage:{VERTEX:1,INDEX:2,COPY_DST:4}});
  t.after(()=>Object.assign(globalThis,{window,document,GPUBufferUsage}));
  const scene=new T.Scene(), world={};
  world.clubs=new MusicClubs(scene,world);
  world.stationPassages=new StationPassages(scene,world);
  return world;
}

test('only streamed surfaces get openings, including after a late height survey and camera move',t=>{
  const {clubs,stationPassages:passages}=fixture(t);
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(), draws=new SceneDraws();
  const renderer={info:{render:{frame:0}}}, cache=new ResourceCache();
  const device={createBuffer:({size})=>({size,destroy(){}}),queue:{writeBuffer(){}}};
  const mat=new T.MeshLambertMaterial(), geometry=new T.PlaneGeometry();
  t.after(()=>{cache.dispose();geometry.dispose();mat.dispose();});
  function mesh(site,name='') {
    const o=new T.Mesh(geometry,mat);
    o.name=name;
    o.frustumCulled=false;
    if(site)passages.cut(o,Math.floor(site.x/CHUNK),Math.floor(site.z/CHUNK),CHUNK);
    scene.add(o);
    return o;
  }
  const trench=passages.parkingCut, bar=clubs.cut;
  mesh(trench);mesh(trench);mesh(bar);
  mesh(null);mesh(bar,'terraces');
  for(const s of passages.stations)mesh(s);
  const eye=camera.position;
  function frame() {
    cache.advance();
    draws.prepare({scene,renderer,camera,settings:{preset:'medium'},sky:{nightK:0}},cache,device);
  }
  const tag=i=>draws.instances[i*STRIDE+33];
  // Decode the actual eye-relative upload, independent of the material hook.
  function open(i,{x,z},y) {
    const b=draws.bones,k=(-tag(i)-2)*16;
    assert.ok(k>=0 && k<draws.boneCount);
    const dx=x-eye.x-b[k],dz=z-eye.z-b[k+1];
    const u=dx*b[k+4]+dz*b[k+5],v=dx*b[k+6]+dz*b[k+7];
    for(let n=0;n<b[k+3];n++){
      const j=k+16+n*8;
      if(u>b[j] && v>b[j+1] && u<b[j+2] && v<b[j+3] && y-eye.y<b[k+2]-b[j+4])return true;
    }
    return false;
  }
  frame();
  assert.equal(tag(0),tag(1));
  assert.notEqual(tag(0),tag(2));
  assert.equal(tag(3),0);
  assert.equal(tag(4),0);
  assert.equal(open(2,BAR.at(0,3),220),false);
  bar.ceiling.value=221.45;
  for(const s of passages.stations)s.ceiling.value=230;
  eye.set(BAR.x,221,BAR.z);
  frame();
  for(const v of [197,216,237.9]) for(const dir of [-1,1])
    assert.ok(open(0,mallAt(axis(v)+dir*4.94,v),220));
  for(const [u,v] of [[121,215],[130,238.1],[130,195.9]])assert.ok(!open(1,mallAt(u,v),220));
  assert.ok(!open(1,mallAt(130,216),BASE+2.1));
  assert.ok(open(2,BAR.at(1.25,3),220.7));
  assert.ok(!open(2,BAR.at(1.4,3),220.7));
  assert.ok(open(2,BAR.at(2,12),220));
  assert.ok(!open(2,BAR.at(2,12),220.7));
  for(const [n,s] of passages.stations.entries()){
    for(const {span:r,below=0} of [...s.flights,...(s.cuts??[])]){
      const p=worldAt(s,(r.u0+r.u1)/2,(r.v0+r.v1)/2);
      assert.ok(open(n+5,p,230-below-.1),s.name);
      assert.ok(!open(n+5,p,230-below+.1),s.name);
    }
  }
  for(const pass of ['fn shade(', 'fn paneFragment('])
    assert.match(shader.split(pass)[1].split('\n}')[0],/passageOpening\(item.flags.y,v.position\)/);
});

test('the distant Pardubice rail yard cannot cover platform 2 when its home cell arrives',t=>{
  const world=fixture(t), passages=world.stationPassages;
  const station=passages.stations.find(s=>s.name==='Pardubice hl. n.');
  const p=worldAt(station,8,0);
  const tile=JSON.parse(readFileSync(new URL('../public/data/tiles/0_0.json',import.meta.url)));
  const yard=tile.paved.find(f=>f.t==='yard' && pointInPolygon(p.x,p.z,f.o));
  assert.ok(yard);
  const key=yard._home=chunkKey(...yard.o[0]);
  const [cx,cz]=key.split(',').map(Number);
  assert.equal(passages.cutAt(cx,cz,CHUNK),undefined);
  world.city={chunkIndex:new Map([[key,{paved:[yard]}]])};
  const batch=new T.Group(), ground=new T.Mesh(), furniture=new T.Mesh();
  ground.material.userData.streetSurface=true;
  batch.add(ground,furniture);
  passages.cut(batch,cx,cz,CHUNK);
  assert.equal(ground.passageCut,station);
  assert.equal(furniture.passageCut,undefined);
  for (const mesh of batch.children) {mesh.geometry.dispose();mesh.material.dispose();}
});

test('street placement respects the opening without removing pavement above the cellar',t=>{
  const world=fixture(t), key=chunkKey(BAR.x,BAR.z);
  const mouth={...BAR.at(.45,4.43),kind:KIND.GROUND};
  const lamp={...mouth,kind:KIND.LAMP}, shop={...BAR.at(0,12),kind:KIND.GROUND};
  world.built=new Map([[key,true]]);
  const ch={masts:0,t:0,ids:[],cands:[mouth,lamp,shop]};
  const B={env:{world},_t:10,density:0,chunks:new Map([[key,ch]])};
  scanStep(B,BAR.x,BAR.z);
  assert.deepEqual(ch.spares,[lamp,shop]);
  const p=mallAt(axis(215),215);
  assert.equal(world.stationPassages.surfaceOpening(p.x,p.z),true);
});

test('the street boom clears the club canopy when walking out, including the first frame',t=>{
  const {clubs}=fixture(t);
  clubs.near=clubs.sites.find(s=>s.p===BAR);
  clubs.near.base=216;
  const y=216+BAR.drop+1.5;
  for(const v of [-.01,-.5,-1.7,-3.3,-4.2,-7]){
    const p=BAR.at(0,v),eye={...BAR.at(0,v+4.83),y:y+2.08};
    const hide=clubs.clipEntrance(p.x,y,p.z,eye);
    const e=BAR.local(eye.x,eye.z);
    assert.ok(e.v>v && e.v<=Math.max(v+.13,-1.449));
    assert.equal(hide,v> -2);
    if(v===-7)assert.equal(eye.y,y+2.08);
  }
  const p=BAR.at(0,-2),out={...BAR.at(0,-7),y:y+2};
  assert.equal(clubs.clipEntrance(p.x,y,p.z,out),false);
  clubs.near=clubs.sites.find(s=>s.p===DOG);
  assert.equal(clubs.clipEntrance(p.x,y,p.z,{...BAR.at(0,3),y:y+2}),false);
});

test('the garage camera eases in both lanes before the roof and the open trench stays unplanted',t=>{
  const world=fixture(t), access=new GrassAccess();
  const mid=mallAt(130,217);
  access.update(world,mid.x,mid.z);
  for(const side of [-2.5,2.5]){
    let prev=0;
    for(let v=mouth+7;v>threshold-1;v-=.2){
      const {x,z}=mallAt(axis(v)+side,v);
      const k=garageCamera(x,z,219);
      assert.ok(k>=prev && k-prev<.013);
      if(v<mouth)assert.ok(access.contains(x,z,{distance:Infinity}));
      if(v<threshold+15)assert.equal(k,1);
      prev=k;
    }
  }
  const p=mallAt(130,180);
  assert.equal(garageCamera(p.x,p.z,BASE),0);
  const lawn=mallAt(142,215);
  assert.equal(access.contains(lawn.x,lawn.z,{distance:Infinity}),false);
});
