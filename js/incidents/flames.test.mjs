// Run via atc-heavy with node --test --test-concurrency=1.
import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
register(new URL('../../tests/three-alias.mjs',import.meta.url));

const T=await import('three');
const {createLayer}=await import('./flames.js');
const {findFlameSites}=await import('./flame-sites.js');
const {indoorNight}=await import('../indoor-light/core.js');
const {packVertices}=await import('../webgpu/geometry.js');
const {nearby,frameSize}=await import('../webgpu/lighting.js');

const event={id:1,buildingId:42,x:0,y:4,z:0,groundY:0,radius:7,age:4,intensity:1,wetness:0,phase:'burn'};
const box={x:0,z:.12,hx:.9,hz:.12,yaw:0,leaf:'ext'};
const sill={...box,y:3.6,hy:.4,kind:'ext'};
const pane={...box,y:4.7,hy:.7,kind:'glass',dead:true};

test('opening requires an intact sill on the struck face, independent of winding',()=>{
  const ring=[[-8,0],[0,0],[8,0],[8,3],[-8,3]];
  const pieces=[sill,pane,{...sill,z:2.88},{...pane,z:2.88}];
  for (const o of [ring,[...ring].reverse()]) {
    const m={f:{o},pieces};
    const {sites,face}=findFlameSites(null,m,event);
    assert.equal(face.nz,-1);
    assert.equal(sites.filter(s=>s.kind==='opening').length,1);
    assert.equal(sites[0].y,4);
    assert.ok(sites.every(s=>s.z<=0));
    for (const changes of [[{...sill,dead:true},pane],[sill,{...pane,dead:false}]]) {
      const {sites}=findFlameSites(null,{f:{o},pieces:changes},event);
      assert.ok(sites.length && sites.every(s=>s.kind==='ground' && s.y===0));
    }
  }
});

test('rotated wall and courtyard point out of the solid building',()=>{
  const model={f:{o:[[-5,-5],[5,5],[0,10],[-10,0]]},pieces:[]};
  const {face,sites}=findFlameSites(null,model,event);
  assert.ok(Math.abs(face.nx-Math.SQRT1_2)<1e-6);
  assert.ok(sites.every(s=>s.x>s.z));
  const courtyard={f:{o:[[-10,-10],[10,-10],[10,10],[-10,10]],i:[[[-4,0],[4,0],[4,4],[-4,4]]]},pieces:[]};
  assert.equal(findFlameSites(null,courtyard,event).face.nz,1);
});

test('breaking only the lower sash refreshes the anchor even with the same live box count',()=>{
  const glass={...pane,dead:false,openMask:0,sections:[{...pane,hx:.41,x:.43,dead:false}]};
  const m={f:{o:[[-8,0],[8,0],[8,4],[-8,4]]},pieces:[sill,glass],alive:2,_ver:1};
  const world={interiors:{models:new Map([[42,m]])}}, scene=new T.Scene();
  const layer=createLayer({scene,world});
  layer.update(.05,[event]);
  const old=scene.getObjectByName('Building flames');
  glass.openMask=1;
  glass.sections[0].dead=true;
  m._ver++;
  layer.update(.05,[event]);
  assert.equal(old.parent,null);
  const {sites}=findFlameSites(world,m,event);
  assert.equal(sites[0].kind,'opening');
  assert.ok(Math.abs(sites[0].x-.43)<1e-6);
  layer.dispose();
});

test('a deep breach seats on a real deck and stays below the next ceiling',()=>{
  const floor={kind:'floor',x:0,z:0,y:2.9,hx:10,hz:10,hy:.1,yaw:0};
  const roof={...floor,y:4.7,kind:'ceil'};
  const m={f:{o:[[-25,-25],[25,-25],[25,25],[-25,25]]},pieces:[floor,roof],alive:2};
  const world={interiors:{models:new Map([[42,m]])}}, scene=new T.Scene();
  const {sites}=findFlameSites(world,m,event);
  assert.ok(sites.length>1 && sites.every(s=>s.y===3 && s.kind==='deck'));
  const layer=createLayer({scene,world});
  layer.update(.05,[event]);
  function bounds() {
    const g=scene.getObjectByName('Building flames').geometry;
    g.computeBoundingBox();
    return g.boundingBox;
  }
  assert.ok(bounds().min.y>2.9 && bounds().max.y<4.6);
  floor.dead=true;
  m.alive--;
  layer.update(.01,[event]);
  assert.ok(bounds().min.y<.01);
  layer.dispose();
});

test('moving receivers use the flame pulse in daylight and after dark, with no residual light',t=>{
  const scene=new T.Scene(), eye=new T.Vector3(0,1,-7);
  const m={f:{o:[[-8,0],[8,0],[8,3],[-8,3]]},pieces:[sill,pane]};
  const ctx={scene,world:{interiors:{models:new Map([[42,m]])}},camera:{position:eye}};
  const layer=createLayer(ctx), frame=new Float32Array(frameSize);
  t.after(()=>{indoorNight.value=0;layer.dispose();});
  const sample=(pools=null)=>nearby(frame,pools,eye,[],ctx.scene.userData.fireLights);
  const hit={...event};
  layer.update(0,[hit]);
  const fire=scene.getObjectByName('Building flames');
  const pos=fire.geometry.attributes.position;
  assert.equal(sample({_on:0}),1);
  assert.equal(frame[87],4);
  assert.equal(frame[91],0);
  assert.ok(frame[84]>frame[85] && frame[85]>frame[86]);
  assert.ok(frame[400+8*16+8]);
  assert.ok(Math.abs(frame[90]+1)<1e-5 && Math.abs(eye.z+frame[82]+frame[89])<1e-5);
  const red=frame[84]/fire.material.color.r;
  let low=Infinity,high=0;
  const initial=pos.version;
  for (let n=1;n<=60;n++) {
    hit.age=event.age+n/60;
    layer.update(1/60,[hit]);
    assert.equal(sample(),1);
    assert.ok(Math.abs(frame[84]/fire.material.color.r-red)<1e-4);
    low=Math.min(low,frame[84]);
    high=Math.max(high,frame[84]);
  }
  assert.equal(pos.version-initial,60);
  assert.ok(high>low*1.25);
  const day=frame[84];
  indoorNight.value=1;
  layer.update(0,[hit]);
  assert.equal(sample({_on:1,pools:{visible:false},beams:{visible:false}}),1);
  assert.ok(frame[84]>0 && frame[84]<day);
  const dry=frame[84];
  layer.update(.05,[{...hit,intensity:.4,wetness:.75}]);
  assert.equal(sample(),1);
  assert.ok(Math.abs(frame[84]/dry-.1)<1e-5);
  for (const phase of ['smoulder','out']) {
    layer.update(.05,[{...hit,phase}]);
    assert.equal(sample(),0);
    assert.equal(frame[400+8*16+8],0);
  }
  layer.update(.05,[hit]);
  ctx.scene=new T.Scene();
  layer.update(.05,[hit]);
  assert.equal(scene.userData.fireLights,undefined);
  assert.equal(sample(),1);
  layer.reset();
  assert.equal(sample(),0);
});

test('two nearest fires share the 24-slot grid with patrol and car lamps',()=>{
  const frame=new Float32Array(frameSize), eye=new T.Vector3();
  const scene=new T.Scene(), layer=createLayer({scene,camera:{position:eye}});
  layer.update(.05,[28,9,13,31].map((x,id)=>({...event,x,id})));
  const sources=scene.userData.fireLights;
  assert.equal(sources.length,4);
  assert.equal(nearby(frame,null,eye,[],sources),2);
  assert.ok(Math.abs(frame[80]-9)<1 && Math.abs(frame[92]-13)<1);
  const tails=Array.from({length:25},(_,i)=>({x:i/3,y:1,z:4,dx:1,dz:0,brake:0}));
  tails.push({x:1,y:2,z:5,beacon:new T.Color(0x397dff)});
  const pools={_on:1,pools:{visible:false},beams:{visible:false}};
  assert.equal(nearby(frame,pools,eye,tails,sources),24);
  assert.deepEqual([frame[87],frame[99],frame[111],frame[123]],[3,4,4,2]);
  assert.ok(frame.every(Number.isFinite));
  assert.equal(nearby(frame,null,new T.Vector3(200,0,0),[],sources),0);
  layer.dispose();
  assert.equal(scene.userData.fireLights,undefined);
});

test('layer handles missing context, independent fires, distance, reset and disposal',()=>{
  const ctx={scene:null,world:null,camera:null,climate:null};
  const layer=createLayer(ctx), hit=Object.freeze({...event});
  layer.update(0,[hit]);
  ctx.scene=new T.Scene();
  layer.update(.1,[hit,{...hit,id:2,x:12}]);
  assert.equal(ctx.scene.children.length,2);
  const mesh=ctx.scene.getObjectByName('Building flames');
  assert.ok(mesh.material.isMeshBasicMaterial && mesh.material.map.isDataTexture);
  assert.ok(mesh.material.depthTest && !mesh.material.depthWrite);
  assert.ok(packVertices(mesh.geometry.attributes).length>0);
  const {position:pos,color,uv}=mesh.geometry.attributes;
  const first=pos.array.slice(), gas=color.array.slice(), flow=uv.array.slice();
  layer.update(.1,[{...hit,age:5}]);
  assert.notDeepEqual(pos.array,first);
  assert.notDeepEqual(color.array,gas);
  assert.notDeepEqual(uv.array,flow);
  assert.ok(color.array.every(c=>c>=0 && c<=1));
  assert.ok(uv.array.every(Number.isFinite));
  assert.equal(ctx.scene.children.length,1);
  assert.ok(pos.array.every(Number.isFinite));
  let freed=false;
  mesh.geometry.addEventListener('dispose',()=>{freed=true;});
  ctx.camera={position:{x:500,y:0,z:0}};
  layer.update(.1,[hit]);
  assert.ok(freed && !ctx.scene.children.length);
  ctx.camera=null;
  layer.update(.1,[hit]);
  layer.update(.1,[]);
  assert.equal(ctx.scene.children.length,0);
  layer.update(.1,[hit]);
  layer.reset();
  assert.equal(ctx.scene.children.length,0);
  layer.update(.1,[hit]);
  layer.dispose();
  layer.update(.1,[hit]);
  assert.equal(ctx.scene.children.length,0);
});

test('real blast moves fire to grounded plates and water dims the visible layers',async t=>{
  const {BuildingModel,Debris}=await import('../destructible.js');
  const {buildingPlan}=await import('../interiors.js');
  const {buildingWallHex}=await import('../meshes.js');
  const scene=new T.Scene(), debris=new Debris(scene,()=>0);
  const f={_id:42,h:10,lv:3,t:'residential',o:[[-10,0],[10,0],[10,8],[-10,8]]};
  const plan=buildingPlan(f,[],[],0);
  plan.facades=false;
  plan.wallHex=buildingWallHex(f);
  const model=new BuildingModel(scene,f,plan,{debris},{shellOnly:true});
  model.bb={minX:-10,maxX:10,minZ:0,maxZ:8};
  const world={interiors:{models:new Map([[42,model]])}};
  const layer=createLayer({scene,world});
  t.after(()=>{indoorNight.value=0;layer.dispose();model.dispose();});
  model.addShell();
  model.blast(0,4,0,7);
  layer.update(0,[event]);
  assert.equal(findFlameSites(world,model,event).rubble.length,0);
  for (let i=0;i<240;i++) model.update(1/60);
  layer.update(4,[event]);
  const {sites}=findFlameSites(world,model,event);
  const slabs=sites.filter(s=>s.kind==='rubble');
  assert.ok(slabs.length>0 && sites.length<=7);
  for (const s of slabs) {
    assert.ok(!model._wreck.slots[s.slot]?.active);
    const m=new T.Matrix4();
    model._rubble.getMatrixAt(s.slot,m);
    assert.ok(new T.Vector3(0,.52,0).applyMatrix4(m).distanceTo(s)<1e-5);
  }
  const group=scene.getObjectByName('Building fire');
  assert.equal(group.children.length,3);
  assert.ok(group.children.every(m=>!m.isLight && m.geometry.attributes.position.array.every(Number.isFinite)));
  const light=group.getObjectByName('Firelight on street and masonry');
  const coals=group.getObjectByName('Hot rubble seams');
  const fire=group.getObjectByName('Building flames');
  const day=light.material.color.r;
  indoorNight.value=1;
  layer.update(.01,[event]);
  assert.ok(light.material.color.r<day);
  const dry=coals.material.color.r;
  layer.update(.1,[{...event,wetness:.7,intensity:.4}]);
  assert.ok(coals.material.color.r<dry && fire.material.opacity<.5);
  layer.update(.1,[{...event,phase:'smoulder',intensity:.25}]);
  assert.ok(!fire.visible && !light.visible && coals.visible);
  layer.update(.1,[{...event,phase:'out'}]);
  assert.equal(group.parent,null);
});
