import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { packVertices, ResourceCache } from '../js/webgpu/geometry.js';
import { SIGNAL } from '../js/webgpu/signals.js';
import { screenReflection } from '../js/webgpu/screen-reflection.js';
import { wetRoad } from '../js/webgpu/wet-road.js';
register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { SignalBatch }=await import('../js/signalbatch.js');
const { signalNight }=await import('../js/signalmodel.js');
const { SceneDraws,STRIDE }=await import('../js/webgpu/scene.js');
const { nearby,frameSize }=await import('../js/webgpu/lighting.js');
const { RainGear }=await import('../js/street-life-rain.js');
const { carBodyData }=await import('../js/carbody-data.js');
const { basin }=await import('../js/puddles.js');
const { weatherField }=await import('../js/weather-material.js');
const { shader }=await import('../js/webgpu/shaders.js');

test('signal phases follow each slot across shared materials, day, night and removal',t=>{
  const before=globalThis.GPUBufferUsage;
  t.after(()=>{globalThis.GPUBufferUsage=before; signalNight(.86);});
  globalThis.GPUBufferUsage={STORAGE:1,VERTEX:2,COPY_DST:4};
  let uploads=0;
  const device={createBuffer:({size})=>({size}),queue:{writeBuffer(){uploads++;}}};
  const camera=new T.PerspectiveCamera(),cache=new ResourceCache(),draws=new SceneDraws();
  camera.position.set(-95400,220,101);
  const batch=new SignalBatch(new T.Scene()),group=batch.group();
  for(let i=0;i<32;i++) group.add(batch.pole(-95400+i,219,107+i*3,0));
  group.visible=true;
  const mesh=batch.mesh,g=mesh.geometry;
  mesh.updateMatrixWorld();
  const packed=packVertices(g.attributes),bytes=new Uint8Array(packed.buffer);
  for (const [lens,channel] of [[-1,-1],[0,0],[1,0],[2,1],[3,0],[4,1]]) {
    const index=g.attributes.sigLens.array.indexOf(lens);
    assert.ok(index>=0);
    assert.equal(packed[12*index+8],lens);
    for(const field of [40,44]) {
      const [r,g,b]=bytes.slice(48*index+field,48*index+field+3);
      if (channel<0) assert.equal(r+g+b,0);
      else {
        assert.equal(channel===0?r:g,255);
        const palette=field===40 ? mesh.geometry.attributes.sigOn : mesh.geometry.attributes.sigGlow;
        assert.deepEqual([r,g,b],Array.from(palette.array.slice(3*index,3*index+3),x=>Math.round(x*255)));
        assert.ok(b<.28*Math.max(r,g));
        if(lens===1) assert.ok(g>75 && g<150);
        if(lens===0 || lens===3) assert.ok(g<15);
      }
    }
  }
  assert.match(shader,/phase==2\.-lens/);
  assert.match(shader,/lens==3\. && phase!=2\./);
  assert.match(shader,/lens==4\. && phase==2\./);
  for(let step=0;step<6;step++) {
    if(step===3) batch.fell(group.poles[4]);
    if(step===4) for(const p of group.poles.slice(5,27)) batch.fell(p);
    if(step===5) batch.fell(group.poles[27]);
    for(const [i,p] of group.poles.entries()) batch.state(p,(i+step)%3);
    batch.flush();
    signalNight(step%2 ? 2.5 : .86);
    draws.count=0;
    draws.collect(device,cache,mesh,g,mesh.material,null,camera,true,false);
    assert.equal(draws.count,batch.live.length);
    for(const p of batch.live) {
      const k=p._slot*STRIDE, a=draws.instances;
      assert.equal(a[k+27],SIGNAL);
      assert.equal(a[k+36],p._st);
      assert.equal(a[k+37],Math.fround(mesh.material.emissiveIntensity));
      assert.deepEqual([...a.slice(k+20,k+23)],[0,0,0]);
    }
    assert.equal(uploads,1,'phase edits must not repack the static geometry');
  }
});

test('street lamps cannot evict a beam and moving sources fade before crossing their budget',()=>{
  const geometry=new T.PlaneGeometry(),material=new T.MeshBasicMaterial();
  const beams=new T.InstancedMesh(geometry,material,25),pools=new T.InstancedMesh(geometry,material,50);
  const heads=new T.InstancedBufferAttribute(new Float32Array(150),3);
  const p={_on:1,pools,heads,count:50,beams,glows:{count:50}};
  const frame=new Float32Array(frameSize),eye=new T.Vector3();
  for(let i=0;i<50;i++) {
    heads.setXYZ(i,0,7,i/2);
    pools.setColorAt(i,new T.Color(1,.5,.3));
  }
  const beam=(i,d)=>beams.setMatrixAt(i,new T.Matrix4().makeScale(7.5,1,18).setPosition(0,0,-18-d));
  beams.count=1;
  let previous=0;
  for(let d=85;d>=15;d-=.25) {
    beam(0,d);
    assert.equal(nearby(frame,p,eye),24);
    const energy=frame[91]>0 ? frame[84] : 0;
    assert.ok(energy>=previous && energy-previous<.025);
    previous=energy;
  }
  assert.ok(previous>1);
  beams.count=25;
  for(let i=0;i<25;i++) beam(i,10+i);
  nearby(frame,p,eye);
  assert.ok(frame[84]>1 && frame[84+12*23]<.03);
  beams.visible=false;
  for(const [d,limit] of [[23.99,.0001],[20,.08],[12,.17]]) {
    nearby(frame,p,eye,[{x:0,y:0,z:-d,dx:0,dz:1,brake:0}]);
    assert.ok(frame[84]>0 && frame[84]<limit);
  }
  assert.match(shader,/if \(l.direction.w>=0.\) \{ return skip; \}/);
});

test('distant headlights and tails use the visible side of the lit car across the 24 m limit',()=>{
  const draws=new SceneDraws(),eye=new T.Vector3(95320,220,800);
  const g=new T.BufferGeometry(),mat=new T.MeshStandardMaterial(),o=new T.Mesh(g,mat);
  g.setAttribute('position',new T.Float32BufferAttribute([-.6,.7,-2,.6,.7,-2,-.63,.8,2,.63,.8,2],3));
  g.setAttribute('cfx',new T.Float32BufferAttribute([0,1,0,0,0,1,0,0,0,0,1,1,0,0,1,1],4));
  carBodyData.set(mat,{lit:1,brake:1});
  draws.dark=true;
  for (const d of [190,85,62,54,24.01,23.99,13,7]) for(const dir of [1,-1]) {
    draws.tails.length=draws.lenses.count=draws.count=0;
    o.position.copy(eye).add(new T.Vector3(0,0,dir*d));
    o.updateMatrixWorld();
    draws.instance(o,g,mat,0,eye);
    assert.equal(draws.tails.length,d<24?2:0);
    assert.equal(draws.lenses.count,2);
    for(const i of [0,7]) {
      assert.equal(draws.lenses.data[i+3],dir>0?3:4);
      assert.ok(Math.abs(draws.lenses.data[i+2]-dir*(d-2))<.0001);
      assert.ok(draws.lenses.data[i+4]>.95);
    }
  }
  // A damaged rear strip can lose its light without changing positions.
  g.attributes.cfx.setZ(2,0);
  g.attributes.cfx.needsUpdate=true;
  draws.tails.length=draws.lenses.count=0;
  draws.instance(o,g,mat,0,eye);
  assert.equal(draws.lenses.count,1);
  assert.equal(draws.tails.length,1);
  carBodyData.get(mat).lit=0;
  draws.tails.length=draws.lenses.count=0;
  draws.instance(o,g,mat,0,eye);
  assert.equal(draws.lenses.count+draws.tails.length,0);
});

test('umbrella identity and top stay continuous through distant, compact and rigged walkers',()=>{
  const scene=new T.Scene(),rain=new RainGear(scene),focus={x:0,z:0};
  const p={x:0,z:0,heading:.43,state:'walk',mesh:new T.Group(),prop:0,pid:57,headTop:1.75};
  p.mesh.scale.setScalar(.9);
  const handR=new T.Group();
  handR.matrix.makeTranslation(.24,1.29,-.29);
  const parts={armR:new T.Group(),elbowR:new T.Group(),handR};
  const matrix=new T.Matrix4(),tint=new T.Color(),origin=new T.Vector3(0,1,0);
  let fixed,colour;
  for (const d of [160,93,91,62,49,47,26,18.1,17.9,13,8,19,24,26,59,94]) {
    p.cit=d>=18?{compact:true}:{human:true,parts,state:{}};
    focus.z=d;
    rain.update(.04,1,[p],[],focus);
    assert.equal(rain.cloth.count+rain.distant.count,1);
    assert.equal(rain.frame.count,d<48?1:0);
    const m=rain.cloth.count?rain.cloth:rain.distant;
    m.getMatrixAt(0,matrix);
    m.getColorAt(0,tint);
    const centre=origin.clone().applyMatrix4(matrix);
    fixed??=centre;
    colour??=tint.clone();
    assert.ok(fixed.distanceTo(centre)<1e-6);
    assert.ok(tint.equals(colour));
  }
  assert.ok(rain.distant.geometry.index.count<=rain.cloth.geometry.index.count/4);
  rain.update(.04,0,[p],[],focus);
  assert.equal(rain.cloth.count+rain.distant.count,0);
  rain.dispose();
  assert.equal(scene.children.length,0);
});

test('wet street basin matches tyre sampling across 4800 m and reflection search skips the origin pixel',()=>{
  const [,a,b,c,water]=wetRoad.match(/level=([.\d]+)\*bank\+([.\d]+)\*fine\+([.\d]+)\*broad\+([.\d]+)\*\(frame.weather.y/).map(Number);
  for(const x of [-95633.27,123.121,4801.75]) for(const z of [-6000.78,835.75]) {
    const u=x%4800,v=z%4800;
    const value=a*weatherField(u/24,v/24)+b*weatherField(v/8,u/8)
      +c*weatherField((3*u+4*v)/320,(3*v-4*u)/240)+water*(.93-1);
    assert.ok(Math.abs(basin(x,z,.93)-value)<1e-9);
  }
  assert.match(shader,/smoothstep\(42\.,112\.,distance\)/);
  assert.match(screenReflection,/let start=1\.25\/spanPx/);
  assert.match(screenReflection,/let k=mix\(start,1\.,t\*/);
  for(let d=10;d<=85;d+=.1) {
    const px=2*1.35*510/d*96/(d+96);
    const t=1/15, first=1.25+(px-1.25)*t*(.35+.65*t);
    assert.ok(first>1);
  }
});
