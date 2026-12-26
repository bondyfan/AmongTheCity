import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs',import.meta.url));

const T=await import('three');
const { SkidMarks }=await import('../js/skidmarks.js');
const { Roost }=await import('../js/motocross/roost.js');
const { RainTyres }=await import('../js/rain-tyres.js');
const { driveStep }=await import('../js/vehicles.js');
const { startMotor, driveMoto }=await import('../js/motocross/drive.js');
const { MX }=await import('../js/motocross/spec.js');
const { SURF }=await import('../js/surfaces.js');
const { offroadWheels, publishWheels, mudAt }=await import('../js/offroad-contact.js');
const { climate }=await import('../js/climate.js');

function rig(t,bike=false,id=SURF.meadow) {
  const scene=new T.Scene(), marks=new SkidMarks(scene), spray=marks.debris;
  const v={x:0,y:0,z:0,heading:0,scale:1,v:14,speed:14,slip:.7,grade:0,slipF:0,slipR:0};
  const wheels=Array.from({length:bike ? 2 : 4},(_,i)=>({
    x:bike ? 0 : (i&1 ? .8 : -.8),y:0,z:i<(bike ? 1 : 2) ? -1.3 : 1.3,
    sx:0,sz:0,up:1,id,grounded:true,treadSpeed:14,slip:.65,grass:id<=1 ? 1 : 0,mud:0,
  }));
  const world={surfaceY(){assert.fail('duplicate contact survey');}};
  const state={wheels};
  const step=(dt=1/60,dz=-14*dt,dx=0)=>{
    v.x+=dx; v.z+=dz;
    for (const w of wheels) { w.x+=dx; w.z+=dz; }
    publishWheels(v,state);
    marks.update(dt,bike ? null : v,world,bike ? v : null);
  };
  t.after(()=>marks.dispose());
  return {scene,marks,spray,v,wheels,step,world};
}

test('surface, load and grounding control each wheel independently, without draining contacts',t=>{
  const {step,wheels,spray,marks,v}=rig(t);
  Object.assign(wheels[1],{id:SURF.asphalt,grass:0});
  Object.assign(wheels[2],{id:SURF.dirt,mud:1,grass:0});
  wheels[3].load=0;
  for(let i=0;i<24;i++) step();
  assert.equal(offroadWheels(v),wheels);
  assert.ok(wheels.every(p=>p.slip===.65 && p.treadSpeed===14));
  assert.ok(spray.meshes.every(m=>m.visible && m.count && m.receiveShadow && m.isInstancedMesh));
  const live=spray.pool.slice(0,spray.n);
  assert.ok(live.every(p=>p.x<0 && p.z>=wheels[0].z && p.vz>-14 && p.y>p.floor));
  assert.ok(live.some(p=>p.vz>0) && live.some(p=>p.vz<0 && p.y>.4));
  assert.deepEqual(marks._live,[true,false,true,false]);
  assert.ok(marks._col[27]>marks._col[11]);
  const count=marks._n;
  v.air=.1;
  for(let i=0;i<55;i++) step();
  assert.equal(spray.n,0);
  assert.equal(marks._n,count);
  assert.ok(spray.meshes.every(m=>!m.visible));
  v.air=0;
  step();
  assert.equal(spray.n,0);
  step(.02,-40);
  assert.equal(marks._n,count);
  assert.equal(spray.n,0);
});

test('rear drive dominates, stalls need actual tread motion and lockup follows a lateral skid',t=>{
  const {step,spray,v,wheels,marks}=rig(t,true);
  const counts=[0,0];
  const scatter=spray.scatter.bind(spray);
  spray.scatter=(...args)=>{counts[args[0]]+=args[10]; scatter(...args);};
  for(let i=0;i<28;i++) step();
  assert.ok(counts[0]>0 && counts[1]>counts[0]*3);
  const p=marks.mesh.geometry.attributes.position;
  assert.ok(Math.abs(p.getX(0))<Math.abs(p.getX(4)) && Math.abs(p.getX(4))<.11);
  v.v=0;
  wheels[0].treadSpeed=wheels[1].treadSpeed=0;
  for(let i=0;i<60;i++) step(1/60,0);
  assert.equal(spray.n,0);
  wheels[0].grounded=false;
  wheels[1].treadSpeed=12;
  const front=counts[0];
  for(let i=0;i<9;i++) step(1/60,0);
  assert.ok(spray.n>0 && counts[0]===front);
  step(.03,-60);
  assert.equal(spray.n,0);
  wheels[1].treadSpeed=0;
  v.v=13;
  for(let i=0;i<10;i++) step(.02,0,.26);
  assert.ok(spray.n>0 && spray.pool.slice(0,spray.n).every(a=>a.vx<0));
});

test('signed tread reverses the plume and the distance budget is stable at 30, 60 and 120 Hz',t=>{
  const totals=[];
  for (const fps of [30,60,120]) {
    const {step,wheels,v,spray}=rig(t);
    v.speed=v.v=-14;
    for(const w of wheels) w.treadSpeed=-14;
    step(1/fps,0);
    let total=0;
    const scatter=spray.scatter.bind(spray);
    spray.scatter=(...args)=>{total+=args[10]; scatter(...args);};
    for(let i=0;i<fps;i++) step(1/fps,14/fps);
    const live=spray.pool.slice(0,spray.n);
    assert.ok(live.every(a=>a.z<=wheels[2].z && a.vz<14));
    assert.ok(live.some(a=>a.vz<0) && live.some(a=>a.vz>0));
    totals.push(total);
  }
  assert.ok(totals[0]>90 && Math.max(...totals)-Math.min(...totals)<=4);
});

test('one wet clod emitter, dry dirt keeps only the diffuse dust plume, snow suppresses solids',t=>{
  const {step,wheels,scene,world,v,spray}=rig(t,false,SURF.meadow);
  const rain=new RainTyres(scene,()=>assert.fail('no standing pool'));
  for (const p of wheels) p.mud=1;
  for (let i=0;i<15;i++) {
    step();
    rain.update(1/60,world,v,v,[],{wet:1,snow:0},false);
  }
  assert.ok(spray.n>0 && !rain.spray);
  const b=rig(t,true,SURF.dirt), roost=new Roost(b.scene);
  t.after(()=>roost.soil?.dispose());
  for(let i=0;i<20;i++) {b.step();roost.step(1/60,b.v);}
  assert.ok(roost.soil.n && roost.soil.particles.slice(0,roost.soil.n).every(a=>a.mist));
  b.wheels[1].mud=1;
  for(let i=0;i<70;i++) {b.step();roost.step(1/60,b.v);}
  assert.equal(roost.soil.n,0);
  for(let i=0;i<60;i++) spray.step(1/60,v,world,wheels,15);
  assert.equal(spray.n,0);
});

test('powder uses sampled wheel contacts and skips a raised wheel without probing again',t=>{
  const snow=climate.snow;
  t.after(()=>{climate.snow=snow;});
  climate.snow=1;
  for(const bike of [false,true]) {
    const {marks,step,wheels,spray}=rig(t,bike);
    wheels[0].grounded=false;
    for(let i=0;i<20;i++) step();
    assert.equal(marks.snow.mask,bike ? 2 : 14);
    assert.ok(marks.snow.ruts.count>0);
    assert.equal(spray.n,0);
    assert.equal(marks._n,0);
  }
});

test('live Octavia and Yamaha physics feed the same forest patches without another ground query',t=>{
  const old={...climate};
  Object.assign(climate,{rain:0,wet:.2,soilWet:.96,snow:0});
  t.after(()=>{delete climate.soilWet; Object.assign(climate,old);});
  const group=new T.Group();
  const g=new T.PlaneGeometry(60,60).rotateX(-Math.PI/2);
  g.setAttribute('surf',new T.Uint8BufferAttribute([2,2,2,2],1));
  group.add(new T.Mesh(g,new T.MeshBasicMaterial()));
  let queries=0;
  const world={built:new Map([['0,0',group]]),surfaceY(){queries++;return {y:0,road:false};},
    supportY:()=>0,heightAt:()=>0,collide:()=>false};
  for(const bike of [false,true]) {
    const marks=new SkidMarks(new T.Scene());
    t.after(()=>marks.dispose());
    const v={x:4,y:0,z:7,heading:0,steer:0,kind:'octavia',len:4.7,wid:1.8,speed:11,
      type:MX,v:11,scale:.9,spin:0,gear:0,stand:0,floor:0,grade:0};
    if(bike) startMotor(v);
    const input={moveX:0,moveZ:-1,keys:new Set()};
    for(let i=0;i<48;i++) {
      if(bike) driveMoto(v,1/60,input,{world});
      else driveStep(v,{gas:1,brake:false,steer:0},1/60,world);
      const before=queries;
      marks.update(1/60,bike ? null : v,world,bike ? v : null);
      assert.equal(queries,before);
      for(const p of offroadWheels(v)) {
        assert.equal(p.id,SURF.forest);
        assert.equal(p.mud,mudAt(p.x,p.z,p.id));
      }
    }
    assert.ok(marks._n>0 && marks.debris.n>0);
    assert.ok(marks.debris.meshes[2].visible);
  }
});

test('forest passes reuse bounded batches and upload only changed strips on both APIs',async t=>{
  const {geometryBuffers,packVertices}=await import('../js/webgpu/geometry.js');
  const {marks,step,wheels,spray,world}=rig(t,false,SURF.forest);
  const old=globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage={VERTEX:1,INDEX:2,COPY_DST:4};
  t.after(()=>{globalThis.GPUBufferUsage=old;});
  for(const w of wheels) Object.assign(w,{grass:.38,slip:1,mud:.85,treadSpeed:28});
  const entry={},g=marks.mesh.geometry;
  let bytes=0,peak=0;
  const device={createBuffer:({size})=>({size,data:new Uint8Array(size)}),
    queue:{writeBuffer(buffer,offset,data,start=0,size=data.length){
      buffer.data.set(new Uint8Array(data.buffer,start*data.BYTES_PER_ELEMENT,size*data.BYTES_PER_ELEMENT),offset);
      bytes+=size*data.BYTES_PER_ELEMENT;
    }}};
  const render=()=>{
    bytes=0;
    geometryBuffers(device,entry,g);
    for (const attr of Object.values(g.attributes)) {
      assert.ok(attr.updateRanges.length<=1);
      attr.clearUpdateRanges();
    }
  };
  step(.02,-.4);step(.02,-.4);render();
  const stream=entry.stream, pool=spray.pool;
  step(.02,-.4);
  assert.equal(g.attributes.position.updateRanges[0].count,4*12);
  render();
  assert.equal(bytes,4*4*48);
  const start=performance.now();
  for(let i=0;i<3200;i++) {
    step(.02,-.4);
    peak=Math.max(peak,spray.n);
    if(i%3===0) render();
  }
  const elapsed=performance.now()-start;
  render();
  assert.equal(entry.stream,stream);
  assert.equal(spray.pool,pool);
  assert.ok(peak>50 && peak<=144);
  assert.equal(marks._n,2400);
  assert.deepEqual(entry.vertices.data,new Uint8Array(packVertices(g.attributes).buffer));
  marks.update(230,null,world);
  render();
  assert.deepEqual(entry.vertices.data,new Uint8Array(packVertices(g.attributes).buffer));
  t.diagnostic('3200 steps, 1067 mock uploads, peak '+peak+' particles, '+(elapsed/3200).toFixed(4)+' ms/step');
});
