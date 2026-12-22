import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {Wake} from '../js/water/wake.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {groundRay}=await import('../js/shot-ground.js');
const {GroundContact}=await import('../js/ground-contact.js');
const {craft,floatBoat}=await import('../js/boating/motion.js');
const {types}=await import('../js/boating/models.js');
const {LocalDetail,refineWater}=await import('../js/water/detail.js');
const {makeWaterMaterial}=await import('../js/water/inland.js');
const {Splashes}=await import('../js/boating/effects.js');

function run(hz=30,speed=15) {
  const b=craft(types[1],{},-96360,-6020,0),wake=new Wake();
  b.speed=speed;
  for(let i=1;i<=hz;i++) {
    b.z=-6020-speed*i/hz;
    wake.update(1/hz,b);
  }
  return {wake,b};
}

test('the water stays in world space through a turn, drifts after a stop and clears on expiry',()=>{
  const {wake,b}=run();
  // Sample a crest, independent of where the oscillating jet crosses zero.
  const x=b.x;
  let z=b.z+5;
  for(let d=5;d<=8;d+=.1)
    if(wake.elevation(x,b.z+d)>wake.elevation(x,z))z=b.z+d;
  const before=wake.elevation(x,z);
  assert.ok(before>.01);
  b.heading=1.1;
  wake.update(0,b);
  assert.equal(wake.elevation(x,z),before);
  b.speed=0;
  wake.update(.05,b);
  assert.notEqual(wake.elevation(x,z),before);
  assert.ok(Math.max(...wake.foam)>.45);
  for(let i=0;i<73;i++)wake.update(.05,null);
  assert.equal(wake.update(.05,null),false);
  assert.ok(Math.max(...wake.foam)<.04);
});

test('high-speed substeps keep a continuous jet through the stern at both frame rates',()=>{
  const {wake:a,b}=run(30),{wake:c}=run(60);
  for(let d=3.6;d<14;d+=.18){
    const j=Math.round((b.z+d-a.z)*a.size/a.width);
    assert.ok(a.foam[j*a.size+128]>.2);
    assert.ok(Math.abs(a.elevation(b.x,b.z+d)-c.elevation(b.x,b.z+d))<.001);
  }
  const crest=Math.max(...a.height);
  assert.ok(crest>.07 && crest<.24);
  assert.ok(a.elevation(b.x+1.15,b.z)>.04);
  assert.ok(a.elevation(b.x-1.15,b.z)>.04);
  assert.ok(Math.max(...run(30,2).wake.height)<crest*.4);
});

test('reverse prop wash, no wake connecting respawns, no idle field',()=>{
  const {wake,b}=run(30,-5);
  assert.ok(Math.abs(wake.elevation(b.x,b.z-3.5))>.001);
  b.x+=100;b.speed=0;
  wake.update(1/30,b);
  assert.equal(Math.max(...wake.foam),0);
  assert.equal(wake.elevation(b.x-100,b.z),0);
  const scene=new T.Scene(),water=makeWaterMaterial();
  const fx=new Splashes(scene,{mats:{water}},null);
  const update=()=>fx.update(1/30,b,null,null,null,0);
  update();
  assert.ok(!fx.wake);
  b.speed=12;update();
  assert.ok(fx.mesh.count>=25 && fx.mesh.count<800);
  assert.equal(water.uniforms.uWake.value.image.data,fx.wake.map);
  b.speed=0;
  for(let i=0;i<115;i++)update();
  assert.equal(water.uniforms.uWake.value,null);
  assert.equal(water.uniforms.uWakeBox.value.z,0);
  assert.equal(fx.mesh.count,0);
});

test('another hull responds to the passing wave only within the same body',()=>{
  const {wake,b}=run(), water={level:()=>184.5,wave:()=>0};
  const hull=craft(types[0],{},b.x+2.25,b.z+6,0);
  hull.mesh=new T.Group();
  floatBoat(hull,water,0,1/30,1,wake);
  assert.equal(hull.roll,0);
  hull.w=b.w;
  floatBoat(hull,water,0,1/30,1,wake);
  assert.ok(Math.abs(hull.roll)>1e-5);
});

test('detail respects the packed river triangle, interpolates the bank and releases the temporary buffers',()=>{
  const g=new T.BufferGeometry(),water=makeWaterMaterial();
  g.setAttribute('position',new T.Float32BufferAttribute([0,0,0,0,0,.1,.1,0,0],3));
  g.setAttribute('color',new T.Uint8BufferAttribute([255,127,0,255,127,0,255,127,0],3,true));
  g.setAttribute('uv1',new T.Float32BufferAttribute([0,0,0,0,1,0],2));
  g.setAttribute('surf',new T.Uint8BufferAttribute([10,10,10],1));
  const mesh=new T.Mesh(g,water);
  mesh.position.set(-96360,184.5,-6020);mesh.scale.setScalar(60);
  const {x,z}=mesh.position;
  assert.equal(refineWater(mesh,g,x+100,z),g);
  const group=new T.Group();
  group.position.set(x,0,z);
  mesh.position.set(0,184.5,0);
  group.add(mesh);
  const index=new Map([['-803,-51',group]]);
  const manager=new LocalDetail({built:index,mats:{water}});
  manager.update(x,z);
  const refined=mesh.geometry;
  assert.notEqual(refined,g);
  const {position:p,uv1,color,surf}=refined.attributes;
  assert.ok(p.count>100);
  assert.equal(p.version,0);
  assert.equal(p.array.length,p.count*3);
  let area=0;
  for(let j=0;j<refined.index.count;j+=3) {
    const [a,b,c]=[0,1,2].map(n=>refined.index.getX(j+n));
    const dx=i=>p.getX(i)-p.getX(a), dz=i=>p.getZ(i)-p.getZ(a);
    area+=.5*(dx(c)*dz(b)-dx(b)*dz(c))*3600;
    assert.ok(Math.abs(uv1.getX(a)-p.getX(a)*10)<1e-5);
    assert.equal(color.getX(a),1);
    assert.equal(surf.getX(a),10);
  }
  assert.ok(Math.abs(area-18)<.0001);
  const origin=new T.Vector3(x+1.25,189,z+1);
  const hit=groundRay(manager.world,origin,new T.Vector3(0,-1,0),10);
  assert.equal(hit.material,'water');
  assert.equal(hit.distance,4.5);
  const probe=new GroundContact();
  probe.prepare(manager.world,x+1,z+1,.05);
  assert.ok(probe.triangles.length>0);
  let released=0;
  refined.addEventListener('dispose',()=>released++);
  index.clear();manager.update(x,z);
  assert.equal(mesh.geometry,g);
  assert.equal(released,1);
});

test('the transom stays supported when the bow passes a step in the sampled river level',()=>{
  const b=craft(types[1],{},0,6,0);
  b.moored=false;
  b.mesh=new T.Group();
  b.speed=16;
  const water={level:(_,x,z)=>z>0?185.52:184.79,wave:()=>0};
  for(let i=0;i<30;i++) {
    const prev=b.y;
    b.z-=b.speed/30;
    floatBoat(b,water,i/30,1/30,1);
    if(prev!=null)assert.ok(Math.abs(b.y-prev)<.13);
    if(Math.abs(b.z)<.5) {
      assert.ok(b.pitch<0);
      assert.ok(b.y-3*b.pitch+.45>185.52);
    }
  }
  assert.ok(Math.abs(b.waterline-184.79)<.01);
});
