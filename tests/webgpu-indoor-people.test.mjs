import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { BASE,H,local,inside,worldAt } from '../js/palac/plan.js';
import { bottom,threshold,axis } from '../js/palac/garage-plan.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { SceneDraws,STRIDE }=await import('../js/webgpu/scene.js');
const { personLight,IndoorPeople }=await import('../js/webgpu/indoor-people.js');
const { VENUE,venueOf }=await import('../js/webgpu/venue-data.js');
const { GARMENT }=await import('../js/webgpu/garments.js');
const { makeCitizen }=await import('../js/citizen.js');
const { installDummies }=await import('../js/characters/dummy.js');
const { FirstPerson }=await import('../js/first-person/view.js');

function mall(){
  const power={value:new T.Texture()}, visitor={profile:'gallery-visitor'};
  const palac={ready:true,plan:{y0:bottom,top:BASE+3*H},k:{lighting:{power,visitor}}};
  const world={interiors:{palac,modelAt(x,z){
    const {u,v}=local(x,z);
    return inside(u,v)?palac:null;
  }}};
  const at=(u,v,y)=>{
    const p=worldAt(u,v);
    return personLight(world,p.x,y,p.z);
  };
  return {power,visitor,world,at};
}

test('Palác uses the actual parking slab and covered tunnel, independently of the gallery above',()=>{
  const {at,power,visitor}=mall();
  assert.equal(inside(116,81),false);
  const garage=at(116,81,bottom);
  assert.equal(garage.profile,'parking-person');
  assert.equal(garage.uniforms.mallPower,power);
  assert.equal(at(132,92,bottom),garage);
  assert.equal(at(axis(190),190,bottom+.4),garage);
  assert.equal(at(axis(200),threshold+4,bottom+1),null);
  assert.equal(at(116,81,BASE-1),null);
  assert.equal(at(116,81,bottom-1),null);
  assert.equal(at(132,92,BASE),visitor);
  assert.equal(at(160,11,BASE+H),visitor);
  assert.equal(at(160,11,BASE+3*H),null);
  assert.equal(at(180,12,BASE),null);
});

test('one light follows skin, accessories and replacement avatars without touching shared materials',t=>{
  installDummies();
  const {world,visitor}=mall(),scene=new T.Scene(), cache=new IndoorPeople();
  const profile=o=>venueOf(o,o.material) || cache.forMesh(o,o.material);
  const set=(c,u,v,y)=>{
    const p=worldAt(u,v);
    c.group.position.set(p.x,y,p.z);
    c.group.updateMatrixWorld(true);
  };
  for(const seed of [101,522]){
    const c=makeCitizen({seed,archetype:seed===101?'m30':'f30',prop:'bag'});
    t.after(()=>c.dispose());
    scene.add(c.group);
    const body=c.parts.cluster,bag=c.parts.handR.children.find(m=>m.isMesh);
    const twin=new T.Mesh(body.geometry,body.material);
    scene.add(twin);
    cache.begin(world,null,scene);
    set(c,116,81,bottom);
    assert.equal(profile(body).profile,'parking-person');
    assert.equal(profile(bag),profile(body));
    assert.equal(profile(twin),null);
    c.setLod('far');
    const far=c.group.children.find(m=>m.isInstancedMesh);
    assert.equal(profile(far),profile(body));
    set(c,160,11,BASE);
    cache.begin(world,null,scene);
    assert.equal(profile(far),visitor);
    c.group.galleryVisitor=visitor;
    assert.equal(profile(body),visitor);
    assert.equal(profile(bag),visitor);
    c.group.galleryVisitor=null;
    set(c,180,12,BASE);
    cache.begin(world,null,scene);
    assert.equal(profile(far),null);
    assert.equal(profile(bag),null);
    assert.equal(body.material.emissiveMap,null);
  }
});

test('first-person arms sample player feet only on foot',()=>{
  const {world}=mall(),scene=new T.Scene(),cache=new IndoorPeople();
  const {root}=new FirstPerson(),hand=new T.Mesh();
  scene.add(root);
  root.add(hand);
  const player={pos:worldAt(116,81),y:bottom};
  cache.begin(world,player,scene);
  assert.equal(cache.forMesh(hand,hand.material).profile,'parking-person');
  new T.Group().add(root);
  cache.begin(world,player,scene);
  assert.equal(cache.forMesh(hand,hand.material),null);
});

test('mixed crowd splits at doors while keeping pose indices, original shadow range and lamp map',()=>{
  const {world,power}=mall(),d=new SceneDraws(),o=new T.Mesh();
  d.camera=new T.PerspectiveCamera();
  const eye=d.camera.position.set(882,217,-582);
  d.boneCount=16;
  d.indoorPeople.begin(world);
  const draw={first:1,count:4,kind:GARMENT};
  for(let i=1;i<=4;i++){
    const p=worldAt(i===1||i===4?108:116,81),k=i*STRIDE;
    d.instances.set([p.x-eye.x,bottom-eye.y,p.z-eye.z],k+12);
    d.instances[k+23]=-42-i;
    d.instances[k+27]=GARMENT;
    d.instances[k+33]=8+i;
  }
  d.indoorPeople.walkers(d,d.opaque,draw,o,STRIDE,data=>data);
  assert.deepEqual(d.opaque.map(r=>[r.first,r.count,r.kind]),[[1,1,GARMENT],[2,2,VENUE],[4,1,GARMENT]]);
  assert.equal(d.opaque[1].layer,power.value);
  assert.deepEqual(draw,{first:1,count:4,kind:GARMENT});
  for(let i=1;i<=4;i++){
    const k=i*STRIDE;
    assert.equal(d.instances[k+23],-42-i);
    assert.equal(d.instances[k+24],i===2||i===3?43:0);
    assert.equal(d.instances[k+27],GARMENT);
    assert.equal(d.instances[k+33],8+i);
  }
});

test('store uses the building axes and current power even if the actor draws first',()=>{
  const group=new T.Group(),d=new SceneDraws(),o=new T.Mesh();
  group.position.set(12,2,15);
  group.rotation.y=Math.PI/2;
  group.updateMatrixWorld(true);
  const uniforms={shopOrigin:{value:new T.Vector3()},shopExposure:{value:.5},shopPower:{value:.25},
    indoorBounds:{value:new T.Vector4()},shopBounds:{value:new T.Vector4()},lampTint:{value:new T.Vector3()},
    stoneTint:{value:new T.Vector3()},shopSlope:{value:0},indoorAtlas:{value:new T.Texture()}};
  const rec={base:2,site:{floor:.2},fx:{lighting:{uniforms},group}};
  const world={stores:{at:()=>rec,lid:()=>6}};
  const profile=personLight(world,12,2.2,15);
  assert.equal(personLight(world,12,6,15),null);
  assert.equal(personLight(world,12,1,15),null);
  d.camera=new T.PerspectiveCamera();
  d.camera.position.set(2,1,5);
  d.boneCount=0;
  const draw={first:0,count:1};
  d.venues.pack(d,draw,o,profile,STRIDE,data=>data);
  assert.equal(draw.layer,uniforms.indoorAtlas.value);
  assert.equal(d.instances[24],44);
  assert.equal(d.bones[3],.125);
  assert.deepEqual([...d.bones.slice(20,23)],[10,1,10]);
  assert.equal(d.bones[25],-1);
  assert.equal(d.bones[26],1);
});

test('room, club, station and terminal bounds exclude exterior and terrace',()=>{
  const sample=(world,y=2)=>personLight(world,0,y,0)?.profile;
  const rooms={interiors:{modelAt:()=>({plan:{y0:2,top:12}})}};
  assert.equal(sample(rooms),'room-person');
  assert.equal(sample(rooms,12),undefined);
  assert.equal(sample(rooms,0),undefined);
  const clubs={inside:()=>true,near:{terrace:()=>false}};
  assert.equal(sample({clubs}),'club-person');
  clubs.near.terrace=()=>true;
  assert.equal(sample({clubs}),undefined);
  assert.equal(sample({brezuvky:{inside:()=>true}}),'club-person');
  const airport={floor:()=>2,lid:()=>8,covered:()=>true};
  assert.equal(sample({airport}),'hall-person');
  assert.equal(sample({airport},9),undefined);
  assert.equal(sample({stationPassages:{inside:()=>true}}),'hall-person');
  assert.equal(sample({stationPassages:{covered:()=>true,inside:()=>false}}),undefined);
});

test('the loaded stage lights take priority for the player, except on the terrace',async()=>{
  const {indoorProfiles}=await import('../js/indoor-light/profiles.js');
  const body=new T.Mesh(),site={room:new T.Group()};
  const world={clubs:{near:site,inside:()=>true}};
  const stage={profile:'dance-person',uniforms:{}};
  assert.equal(personLight(world,0,0,0).profile,'club-person');
  indoorProfiles.set(site.room,stage);
  const first=personLight(world,0,0,0);
  assert.equal(first,stage);
  const d=new SceneDraws();
  d.boneCount=0;
  d.instances[23]=-12;
  d.instances[27]=GARMENT;
  d.venues.pack(d,{first:0,count:1},body,first,STRIDE,data=>data);
  assert.equal(d.instances[23],-12);
  assert.equal(d.instances[24],48);
  site.terrace=()=>true;
  assert.equal(personLight(world,0,0,0),null);
  assert.equal(venueOf(body,body.material),null);
});
