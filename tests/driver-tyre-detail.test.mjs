import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
import {climate} from '../js/climate.js';
register(new URL('./three-alias.mjs',import.meta.url));
const T = await import('three');
const {makeArms} = await import('../js/first-person/arms.js');
const {Steering} = await import('../js/first-person/steering.js');
const {driverHand} = await import('../js/webgpu/driver-hands.js');
const {collectWheelSpray} = await import('../js/webgpu/wheel-spray.js');
const {SceneDraws,STRIDE} = await import('../js/webgpu/scene.js');
const {ResourceCache} = await import('../js/webgpu/geometry.js');
const {Vehicles,attachCabin,detachCabin,eyeAnchor} = await import('../js/vehicles.js');
const {cabinLights,updateCabinLight} = await import('../js/cabin-light.js');
const {RainTyres} = await import('../js/rain-tyres.js');
const {SkidMarks} = await import('../js/skidmarks.js');
const {SnowRuts} = await import('../js/snow-ruts.js');
const {SnowSpray} = await import('../js/snow-spray.js');
const {SURF} = await import('../js/surfaces.js');
const {looseSoil} = await import('../js/tyre-imprint.js');

const close = (x,y) => assert.ok(Math.abs(x-y)<1e-5, x+' vs '+y);
test('Golf driver keeps two independent, outward-facing grips through a handover',t=>{
  const scene=new T.Scene(), fleet=new Vehicles(scene);
  const car=fleet.add('golf4',0,0,0,0x014680);
  const root=attachCabin(car), wheel=root.userData.steering, eye=eyeAnchor(car);
  t.after(()=>{updateCabinLight(null,{},0);detachCabin(car);fleet.remove(car);});
  const {arms}=makeArms(root);
  const steering=new Steering();
  const original=arms[0].hand.geometry;
  assert.equal(arms[0].hand.morphTargetDictionary.wheel,4);
  const ix=original.index.array.slice();
  const rest=original.attributes.position.array.slice();
  let prev;
  for (const turn of [0,.38,-.2,0]) {
    wheel.rotation.z=turn;
    steering.step(arms,wheel,eye,1/60,.2);
    scene.updateMatrixWorld(true);
    const [left,right]=arms.map(a=>driverHand(a.hand));
    assert.notEqual(left,right);
    assert.deepEqual([...left.index.array.slice(0,3)],[ix[1],ix[0],ix[2]]);
    assert.equal(right.index,original.index);
    for(const {hand} of arms) {
      const posed=driverHand(hand);
      const version=posed.attributes.position.version;
      assert.equal(driverHand(hand).attributes.position.version,version);
      assert.equal(hand.material.depthWrite,true);
      assert.equal(hand.material.transparent,false);
      for(const field of ['position','normal']) {
        const a=posed.attributes[field].array;
        const [grip,sliding]=original.morphAttributes[field].slice(4);
        for(let i=0;i<a.length;i+=7) {
          close(a[i],grip.array[i]*hand.morphTargetInfluences[4]+sliding.array[i]*hand.morphTargetInfluences[5]);
        }
      }
    }
    if (prev) assert.equal(prev,left);
    prev=left;
  }
  assert.deepEqual(original.attributes.position.array,rest);
  assert.deepEqual(original.index.array,ix);
  updateCabinLight(car,{},0);
  const {uCabinBounds:{value:bounds},uCabinLocal:{value:local}}=cabinLights;
  const p=new T.Vector3(eye.x,eye.y,eye.z).applyMatrix4(root.matrixWorld).applyMatrix4(local);
  assert.ok(bounds.x>Math.abs(p.x)&&bounds.y>Math.abs(p.y)&&bounds.z>Math.abs(p.z));
  assert.equal(bounds.w,0);
  updateCabinLight(null,{},0);
  assert.equal(bounds.x,0);
});

test('sliding the Golf throws dry dust only before the ground is saturated',t=>{
  const saved={...climate};
  const fleet=new Vehicles(new T.Scene());
  const car=fleet.add('golf4',0,0,0,0x014680);
  t.after(()=>{Object.assign(climate,saved);fleet.remove(car);});
  Object.assign(car,{slip01:.8,offroad:.56,_smokeT:1});
  const opacity=[];
  fleet.dust={puff(...args){opacity.push(args[6]);}};
  Object.assign(climate,{wet:1,snow:0});
  fleet.update(1/60);
  assert.equal(opacity.length,0);
  climate.wet=0;
  fleet.update(1/60);
  assert.equal(opacity.length,2);
  assert.ok(opacity[0]>.4);
});

function lane(t) {
  const saved={...climate};
  Object.assign(climate,{rain:1,wet:1,snow:0});
  const scene=new T.Scene(), marks=new SkidMarks(scene), group=new T.Group();
  t.after(()=>{marks.dispose(); Object.assign(climate,saved);});
  for (const [x,id] of [[-4,SURF.dirt],[4,SURF.asphalt]]) {
    const geo=new T.PlaneGeometry(8,20).rotateX(-Math.PI/2);
    const p=geo.attributes.position;
    for(let i=0;i<p.count;i++) p.setY(i,(x+p.getX(i))*.09);
    geo.setAttribute('surf',new T.Uint8BufferAttribute([id,id,id,id],1));
    group.add(new T.Mesh(geo,new T.MeshBasicMaterial()).translateX(x));
  }
  const world={built:new Map([['0,0',group]]),surfaceY:x=>({road:true,y:.09*x})};
  const car={x:0,y:0,z:0,speed:14,slipF:2.9,slipR:2.9,_serviceBrake:1,heading:0,offroad:.56,
    wheels:[[-.73,-1.2],[.73,-1.2],[-.7,1.26],[.7,1.26]].map(([x,z])=>({position:{x,z}}))};
  return {scene,marks,world,car};
}

test('Pindula tyre edges follow millimetre changes at the real map coordinates',t=>{
  const {marks,car}=lane(t);
  const world={surfaceY:()=>({y:0,road:false})};
  car.x=139791.4236196;
  car.z=94230.89867;
  marks.update(.03,car,world);
  car.z-=.36;
  marks.update(.03,car,world);
  const {position:p}=marks.mesh.geometry.attributes;
  const center=marks.mesh.position.x+.5*(p.getX(0)+p.getX(1));
  assert.ok(Math.abs(center-(car.x-.73))<.0001);
  car.x+=1300;
  marks.update(.03,car,world);
  car.z-=.36;
  marks.update(.03,car,world);
  assert.ok(Math.abs(center-marks.mesh.position.x-.5*(p.getX(0)+p.getX(1)))<.0001);
});

test('split surface picks individual tyre material, slope, continuous UVs and rain erosion',t=>{
  const {marks,world,car}=lane(t);
  for(let i=0;i<5;i++){car.z-=.36;marks.update(.03,car,world);}
  assert.equal(marks._n,16);
  const {position:p,uv,color:c}=marks.mesh.geometry.attributes;
  close((p.getX(0)+p.getX(1))*.5,-.73);
  for(let i=0;i<64;i++) close(p.getY(i),.09*p.getX(i)+.014);
  for(let wheel=0;wheel<4;wheel++){
    const v=4*wheel;
    assert.equal(uv.getX(v),wheel%2?0:.5);
    assert.equal(c.getW(v),0);
    assert.ok(c.getW(v+2)>.4);
    close(uv.getY(v+2),uv.getY(v+16));
    close(c.getW(v+2),c.getW(v+16));
  }
  const m=marks.mesh.material;
  assert.equal(m.blendSrc,T.DstColorFactor);
  assert.ok(m.premultipliedAlpha && !m.depthWrite && m.forceSinglePass);
  const {width:w,data}=m.map.image;
  const a=new Set();
  for(let j=0;j<512;j++) a.add(data[(j*w+w*.75)*4+3]);
  assert.ok(a.size>80);
  const wet=c.getW(2),rubber=c.getW(6);
  marks.update(34,null,world);
  assert.ok(c.getW(2)<wet && c.getW(2)>0);
  close(c.getW(6),rubber);
  marks.update(5,null,world);
  assert.equal(c.getW(2),0);
  marks.update(190,null,world);
  assert.equal(c.getW(6),0);
  assert.equal(looseSoil({id:SURF.asphalt},.88),0);
});

test('wet rolling compresses only soil, hard braking deepens it, gaps break the chain',t=>{
  const {car,world,marks}=lane(t);
  car.slipF=car.slipR=car._serviceBrake=0;
  const step=()=>{car.z-=.36;marks.update(.03,car,world);};
  step();step();
  assert.equal(marks._n,2);
  const rolling=marks._col[11];
  car._serviceBrake=1; car.slipF=car.slipR=2.9;step();
  assert.ok(marks._col[2*16+11]>2*rolling);
  const count=marks._n;
  car.air=.2;step();car.air=0;step();
  car.z-=4;step();
  assert.equal(marks._n,count);
});

test('snow pressure and tread speed follow the trailing wheel, including lockup',()=>{
  const ruts=new SnowRuts(new T.Scene());
  const point=z=>({x:136223,y:384,z:92136+z,sx:0,sz:0,depth:1});
  const add=(chain,i)=>ruts.add(chain,point(-i),point(-i-1),0,-1,1,.05,.3,.4);
  const rear={rotation:1.28};
  add({front:true},0);add(rear,0);
  const {uv,color,position:p}=ruts.mesh.geometry.attributes;
  assert.ok(color.getW(4)<color.getW(24));
  close(uv.getY(34),3.2);
  rear.rotation=0;add(rear,1);
  close(uv.getY(54),3.2);
  for(let j=0;j<10;j++) close(p.getY(30+j),p.getY(40+j));
  assert.ok(p.getY(51)>p.getY(54));
  ruts.dispose();
});

test('only the powered contact throws powder, following the incline between grip samples',async t=>{
  const {Roost}=await import('../js/motocross/roost.js');
  const roost=new Roost(new T.Scene());
  t.after(()=>roost.snow?.dispose());
  const rear={depth:0,x:0,y:1,z:1,sx:.05,sz:.12,id:SURF.asphalt};
  const bike={x:0,z:0,floor:1,grade:.12,scale:1,heading:0,slip:.32,v:13,snow:.4,loose:.39,rear};
  roost.step(.03,bike);
  assert.equal(roost.snow,undefined);
  assert.equal(roost.soil,undefined);
  rear.depth=.8;
  bike.snow=.04;
  roost.step(.03,bike);
  assert.ok(roost.snow.n>0);
  for (const p of roost.snow.particles.slice(0,roost.snow.n)) {
    close(p.floor,rear.y+p.x*rear.sx+(p.z-rear.z)*rear.sz);
    const scale=Math.sqrt(.061/.115)*(1+.25*bike.slip);
    assert.ok(p.size < scale*(p.mist ? .66 : .142));
    if (p.mist) close(p.opacity,.6*scale*Math.sqrt(.8));
  }
});

test('WebGPU shows mud from the wet wheel, with airborne powder in a separate live batch',t=>{
  const {scene,world,car}=lane(t);
  const old=globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage={VERTEX:1,INDEX:2,COPY_DST:4};
  t.after(()=>{globalThis.GPUBufferUsage=old;});
  // Give the left side a surveyed dirt rut, with standing water between
  // clods instead of relying on the asphalt on the right for a splash.
  const {uv}=world.built.get('0,0').children[0].geometry.attributes;
  for(let i=0;i<uv.count;i++) uv.setXY(i,-.77,-.1075);
  let hits=0;
  const rain=new RainTyres(scene,()=>hits++);
  for(let i=0;i<8;i++){car.z-=.36;rain.update(.03,world,car,car,[],climate,false);}
  const mud=rain.spray;
  const soil=mud.drops.slice(0,mud.n).filter(d=>d.soil);
  assert.ok(soil.length>10);
  assert.ok(soil.every(d=>d.x<0 && d.vx<0 && d.vz>=0 && d.y>d.floor));
  assert.ok(mud.drops.slice(0,mud.n).some(d=>d.x<0 && !d.soil));
  assert.ok(hits<=1);
  const snow=new SnowSpray(scene);
  snow.scatter({dust:0},{x:0,y:0,z:-2,depth:.9,sx:.12,sz:.01},0,-.7,.7,1,0,10,.4);
  snow.step(.03,null);
  const cache=new ResourceCache(), draws=new SceneDraws();
  const device={createBuffer:({size})=>({size,destroy(){}}),queue:{writeBuffer(){}}};
  const camera=draws.camera=new T.PerspectiveCamera(70,1.8,.04,110);
  camera.position.set(0,.8,4);
  camera.updateMatrixWorld(true);
  draws.cameraView.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  draws.count=0;
  for (const o of [mud.mesh,snow.mesh]) collectWheelSpray(draws,o,device,cache,STRIDE);
  assert.equal(draws.blended.length,2);
  assert.equal(draws.blended[0].count,mud.n);
  assert.equal(draws.blended[1].count,snow.n);
  assert.equal(draws.blended[1].first,mud.n);
  const out=draws.instances;
  for(let i=0;i<draws.count;i++) {
    const k=STRIDE*i;
    assert.ok(out[k+19]>0 && out[k+14]<0);
    assert.ok(out[k]*out[k+5]-out[k+1]*out[k+4]>0);
    if(i<mud.n) assert.ok(out[k+26]>=1);
    else { close(out[k+20],.064); close(out[k+21],.12); }
  }
  assert.ok(out.every(Number.isFinite));
  cache.dispose();snow.dispose();
});

test('the return stroke keeps its wet pattern across a crank cycle until the next sweep',async()=>{
  const {windscreen}=await import('../js/webgpu/windscreen.js');
  const body=windscreen.slice(windscreen.indexOf('let time='),windscreen.indexOf('let swept='));
  const run=new Function('acos','select','t','phase','cycle','id',body+'return {passId,age};');
  const pass=(phase,cycle=1)=>run(Math.acos,(a,b,c)=>c?b:a,.5,phase,cycle,0);
  const last=pass(.999,0), first=pass(.001);
  assert.equal(first.passId,last.passId);
  close(first.age-last.age,.002);
  close(first.age,.001+1-.4425);
  assert.notEqual(first.passId,pass(.15).passId);
  close(pass(.15).age,.0025);
  close(pass(.445).age,.0025);
  assert.notEqual(pass(.445).passId,pass(.15).passId);
});

test('mirror height is measured along the car normal, independent of grade',async()=>{
  const {lens}=await import('../js/driver-mirror.js');
  const car={x:139770,y:430,z:94200,offroad:.56};
  const vertices=new Float32Array(51);
  vertices.set([.53,1.26,-1.47]);
  const {mesh,pose}=lens({vertices,side:1},car);
  mesh.position.set(car.x,car.y,car.z);
  mesh.rotation.set(.217,.25,-.13,'YXZ');
  mesh.updateMatrixWorld(true);
  pose();
  close(mesh.userData.lensHeight,1.26);
  close(mesh.userData.loose,.56);
});

test('depth-tested windscreen follows exterior spray and keeps both mirrors opaque',async t=>{
  const {windscreen}=await import('../js/driver-rain.js');
  const {lens}=await import('../js/driver-mirror.js');
  const old=globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage={VERTEX:1,INDEX:2,COPY_DST:4};
  t.after(()=>{globalThis.GPUBufferUsage=old;});
  const device={createBuffer:({size})=>({size,destroy(){}}),queue:{writeBuffer(){}}};
  const cache=new ResourceCache(), draws=new SceneDraws();
  draws.count=draws.boneCount=0;
  const camera=new T.PerspectiveCamera();
  const rain=windscreen({iwF:.6,pillarX:.6,cowlZ:-1,hdrZ:-.5,roofY:1.55,
    scrY:.91,beltY:.85,dashZ:-.85,seatX:.3,kind:'golf4'}).mesh;
  const glass=side=>lens({vertices:new Float32Array(51),side},{}).mesh;
  const spray=new SnowSpray(new T.Scene());
  for(const o of [rain,glass(-1),glass(0),spray.mesh]) {
    draws.collect(device,cache,o,o.geometry,o.material,null,camera,true,false);
  }
  assert.deepEqual(draws.opaque.map(d=>d.kind),[17,17]);
  assert.ok(draws.opaque.every(d=>d.material.depthWrite && d.material.depthTest));
  assert.equal(draws.blended.length,1);
  assert.equal(draws.afterRain[0].kind,16);
  assert.ok(rain.material.depthTest && !rain.material.depthWrite && rain.material.transparent);
  cache.dispose();spray.dispose();
});
