import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { DUPLEX } from '../js/clubs/plan.js';
import { planFor, stage } from '../js/clubs/duplex/plan.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { SceneDraws,STRIDE }=await import('../js/webgpu/scene.js');
const { VENUE,venueOf }=await import('../js/webgpu/venue-data.js');
const { indoorProfile }=await import('../js/indoor-light/profiles.js');
const { GARMENT }=await import('../js/webgpu/garments.js');
const { packVertices }=await import('../js/webgpu/geometry.js');
const { EyeExposure }=await import('../js/exposure.js');
const { packRoom,roomSize }=await import('../js/webgpu/room-light.js');
const { WindowViews }=await import('../js/webgpu/window-views.js');
const { lightFloor }=await import('../js/clubs/duplex/light.js');
const { room,palettes }=await import('../js/clubs/duplex/rooms.js');

function fixture() {
  const d=new SceneDraws();
  d.camera=new T.PerspectiveCamera();
  d.boneCount=16;
  d.upload=(o,first=0,count=1)=>{
    const draw={first,count};
    const info=venueOf(o,o.material);
    assert.ok(info);
    d.venues.pack(d,draw,o,info,STRIDE,src=>src);
    assert.equal(draw.kind,VENUE);
    return draw;
  };
  return d;
}

test('DupleX packs the actual six beam paths once per room and preserves the wardrobe slot',()=>{
  for(const i of [2,3]){
    const root=new T.Group(),clock={value:new T.Vector2()},plan=planFor(i);
    const run=room(root,{...DUPLEX,palette:palettes[i]},plan,clock);
    const mesh=root.children.find(m=>m.geometry?.attributes.surface);
    const source=new T.MeshStandardMaterial(),guest=new T.Mesh(new T.BoxGeometry(),source.clone());
    const [u,v]=stage[i];
    const crowd={people:[{source,mat:guest.material,c:{group:new T.Group()},u,v}]};
    const d=fixture(),a=d.instances;
    let last;
    for(const t of [0,2.1]) {
      run(t,.74);
      lightFloor({root,plan,crowd},t,.74,{u,v});
      d.boneCount=16;
      d.venues.slots.clear();
      const uniforms=venueOf(mesh,mesh.material).uniforms;
      assert.equal(d.upload(mesh).layer,uniforms.indoorAtlas.value);
      a[STRIDE+23]=-17;
      a[STRIDE+27]=GARMENT;
      a[STRIDE+33]=5;
      d.upload(guest,1);
      assert.equal(d.boneCount,80);
      assert.equal(a[24],20);
      assert.equal(a[STRIDE+24],21);
      assert.equal(a[25],1);
      assert.equal(a[STRIDE+25],1);
      assert.equal(a[STRIDE+23],-17);
      assert.equal(a[STRIDE+27],GARMENT);
      assert.equal(a[STRIDE+33],5);
      assert.equal(guest.material.emissiveMap,null);
      assert.equal(venueOf(guest,source),null);
      for(const [offset,key] of [[32,'dxSource'],[56,'dxHit']]) {
        const path=uniforms[key].value.flatMap(p=>p.toArray().map(Math.fround));
        assert.deepEqual([...d.bones.slice(offset,offset+24)],path);
      }
      const hits=d.bones.slice(56,80);
      if(last)assert.notDeepEqual(hits,last);
      last=hits;
    }
  }
});

test('gallery guests keep their incoming colour and never inherit a full-surface emission map',()=>{
  const d=fixture(),o=new T.Mesh();
  indoorProfile(o.material,'club-guest');
  d.instances.set([.25,.125,.75,1],20);
  d.upload(o);
  assert.deepEqual([...d.instances.slice(20,25)],[.25,.125,.75,0,23]);
});

test('a late stock instance keeps its own label cell and packed face marker',()=>{
  const g=new T.PlaneGeometry();
  g.setAttribute('tex',new T.Float32BufferAttribute([1,0,1,0],1));
  g.setAttribute('aCell',new T.InstancedBufferAttribute(new Float32Array(64),2));
  g.attributes.aCell.setXY(31,4,6);
  const a=packVertices(g.attributes);
  assert.equal(a[3],1);
  assert.equal(a[15],0);
  const o=new T.InstancedMesh(g,indoorProfile(new T.MeshBasicMaterial(),'store-fitting'),32);
  const d=fixture();
  d.upload(o,2,32);
  const k=33*STRIDE;
  assert.deepEqual([...d.instances.slice(k+20,k+22)],[4,6]);
  assert.equal(d.instances[k+24],6);
  assert.equal(d.instances[STRIDE+27],0);
});

test('restaurant finishes survive metre-space vertex packing',()=>{
  const g=new T.PlaneGeometry(19,5);
  g.setAttribute('finish',new T.Float32BufferAttribute([1,2,4,5],1));
  const packed=packVertices(g.attributes);
  assert.deepEqual([3,15,27,39].map(i=>packed[i]),[1,2,4,5]);
  assert.equal(packed[0],-9.5);
});

test('the eye and roof reach both renderers in the same frame and clear on exit',()=>{
  const eye=new EyeExposure(),camera=new T.PerspectiveCamera();
  camera.position.set(105001,221.75,-64998);
  const plan={y0:220,top:234,sH:3,fr:{cx:105000,cz:-65000,hu:8,hv:6,ux:1,uz:0}};
  const sky={exposure:.86,sunI:3.1,nightK:0,sunDir:{y:.8}};
  const renderer={toneMappingExposure:.86};
  const data=new Float32Array(roomSize);
  const pack=()=>packRoom(data,0,camera.position,renderer.toneMappingExposure,sky.exposure);
  for(let i=0;i<60;i++){
    eye.begin(renderer,sky,{interiors:{modelAt:()=>({plan})}},camera,.1);
    pack();
    eye.end(renderer);
  }
  assert.deepEqual([...data.slice(0,6)],[-1,-2,8,6,1,0]);
  assert.ok(data[8]>.89);
  const net=(1-data[8])/data[9];
  assert.ok(net>.65 && net<.95);
  assert.ok(data.every(Number.isFinite));
  pack();
  assert.equal(data[8],0);
  assert.equal(data[9],1);
});

test('the panel lift mirror participates in planar reflections without calling a WebGL target',()=>{
  const object=new T.Mesh(new T.PlaneGeometry(1.1,1.9));
  object.userData.interiorMirror=true;
  object.position.z=-1.2;
  new T.Scene().add(object).updateMatrixWorld();
  const camera=new T.PerspectiveCamera(60,1.7,.1,1000),views=new WindowViews();
  views.track(object);
  assert.equal(views.previous.get(object),33);
  views.prepare(camera,camera.projectionMatrix,{preset:'ultra'});
  assert.equal(views.active.length,1);
  assert.equal(venueOf(object,object.material).profile,'lift-mirror');
});

test('the lift diffuser follows the active cabin and clears when the lens breaks',()=>{
  const data=new Float32Array(roomSize),eye=new T.Vector3(300,220,-2050);
  const cab={y:218.5,rider:true};
  const house={ride:cab,p:{fr:{ux:1,uz:0,vx:0,vz:-1}},
    lights:[{x:300.25,y:220.625,z:-2050.5,target:{d:{cab}}}]};
  const pack=()=>packRoom(data,0,eye,4,.86,house);
  pack();
  assert.deepEqual([...data.slice(-8)],[.25,.625,-.5,2.125,1,0,0,-1]);
  house.lights.length=0;
  pack();
  assert.ok(data.slice(-8).every(v=>v===0));
});

test('the local player borrows the entrance wash only at the door, leaving the shared material untouched',()=>{
  const d=fixture(),actor=new T.Mesh(),root=new T.Group();
  const club={p:DUPLEX,base:197,floors:[{root}]};
  const player={pos:DUPLEX.at(-17.45,-4),y:197};
  indoorProfile(root,'dx-guest-0',{});
  d.venues.begin(actor,player,club);
  assert.equal(d.venues.actor,actor);
  assert.equal(d.venues.wash.profile,'dx-guest-0');
  assert.equal(venueOf(actor,actor.material),null);
  player.pos=DUPLEX.at(-17.45,-14);
  d.venues.begin(actor,player,club);
  assert.equal(d.venues.actor,null);
  assert.equal(d.venues.wash,null);
});

test('the meter uses the resolved camera even if a street cut leaves the character indoors',()=>{
  const camera=new T.PerspectiveCamera(),eye=new EyeExposure();
  const update=camera.updateMatrixWorld.bind(camera);
  camera.position.set(1,2,1);
  camera.updateMatrixWorld=()=>{camera.position.set(-20,6,9);update();};
  let reading;
  const world={interiors:{modelAt(x,z){reading=[x,z];return null;}}};
  const sky={exposure:.86,sunI:3.1,nightK:0,sunDir:{y:.8}};
  const renderer={toneMappingExposure:.86};
  eye.begin(renderer,sky,world,camera,.1);
  assert.deepEqual(reading,[-20,9]);
  assert.equal(renderer.toneMappingExposure,.86);
  eye.end(renderer);
});
