import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { climate } from '../js/climate.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T = await import('three');
const { driveStep, kindOf } = await import('../js/vehicles.js');
const { SkidMarks } = await import('../js/skidmarks.js');
const { RainTyres } = await import('../js/rain-tyres.js');
const { driftScrub } = await import('../js/tyre-smoke.js');
const { offroadWheels } = await import('../js/offroad-contact.js');
const { SceneDraws, STRIDE } = await import('../js/webgpu/scene.js');
const { ResourceCache } = await import('../js/webgpu/geometry.js');
const { collectWheelSpray } = await import('../js/webgpu/wheel-spray.js');
const { TyreVolume } = await import('../js/webgpu/tyre-volume.js');

const road = { collide:()=>false, surfaceY:()=>({y:0,road:true}) };
const drift = {gas:1,brake:true,steer:1};
const full = {gas:1,steer:1};

function run(t,kind,hz=60,wet=0) {
  const scene = new T.Scene(), marks = new SkidMarks(scene), smoke = marks.smoke;
  const spray = new RainTyres(scene,()=>{});
  const {len,wid} = kindOf(kind);
  const car = {kind,len,wid,x:0,y:0,z:0,speed:14,heading:0,steer:0,espEnabled:true};
  function drive(ctl,seconds,adjust) {
    Object.assign(climate,{wet,rain:wet,snow:0,wind:.6});
    for (let i=0;i<Math.round(seconds*hz);i++) {
      driveStep(car,ctl,1/hz,road);
      adjust?.(offroadWheels(car));
      marks.update(1/hz,car,road);
      if (wet) spray.update(1/hz,road,car,car,[],climate,false);
      assert.ok(smoke.n<=144);
    }
  }
  t.after(()=>{
    marks.dispose();
    spray.spray?.mesh.removeFromParent();
    assert.ok(!smoke.mesh?.parent);
  });
  return {smoke,marks,car,drive,spray};
}

for (const kind of ['silvia','rx7']) {
  test(kind+' rolls and stops without smoke, then spins the rear tyres on throttle',t=>{
    for (const hz of [20,60,120]) {
      const {car,smoke,drive}=run(t,kind,hz);
      drive({gas:1},.4);
      drive({brake:true},.2);
      assert.equal(smoke.mesh,undefined);
      drive(drift,.15);
      assert.equal(smoke.n,0);
      drive(full,.65);
      const early=smoke.n;
      drive(full,1.35);
      assert.ok(Math.abs(car._lat)>10 && early>0 && smoke.n>early);
      assert.ok(smoke.n>=40 && smoke.mesh.visible);
      assert.ok(smoke.rear.every(w=>w.heat>.7));
      assert.ok(smoke.pool.slice(0,smoke.n).every(p=>!p.steam && p.y>p.floor));
      drive({},.15);
      assert.ok(smoke.n>0);
      drive({},1.65);
      assert.equal(smoke.n,0);
      assert.equal(smoke.mesh.visible,false);
    }
  });

  test(kind+' on rain film produces water, short-lived steam and less rubber smoke',t=>{
    const density=[];
    for (const wet of [0,1]) {
      const {smoke,drive,spray}=run(t,kind,60,wet);
      drive(drift,10/60);
      drive(full,2.1);
      const cloud=smoke.pool.slice(0,smoke.n);
      const steam=cloud.filter(p=>p.steam);
      assert.equal(steam.length>0,!!wet);
      assert.ok(steam.every(p=>p.life<.75));
      assert.equal(!!spray.spray?.n,!!wet);
      if (wet) {
        const {drops,n}=spray.spray;
        assert.ok(drops.slice(0,n).some(q=>q.glint>1 && q.y>=q.floor));
      }
      density.push(cloud.reduce((sum,p,i)=>sum+(p.steam ? 0 : smoke.mesh.geometry.attributes.color.getW(i)),0));
    }
    assert.ok(density[1]>0 && density[1]<.5*density[0]);
  });

  test(kind+' keeps visible smoke outside both rear sidewalls through either drift direction',t=>{
    for (const steer of [-1,1]) for (const wet of [0,1]) for (const hz of [20,60]) {
      const {car,smoke,drive}=run(t,kind,hz,wet);
      drive({...drift,steer},.15);
      const turn={gas:1,steer};
      drive(turn,1.3);
      for (let frame=0;frame<hz;frame++) {
        drive(turn,1/hz);
        const tyres=offroadWheels(car);
        const {centre,color}=smoke.mesh.geometry.attributes;
        for (const side of [-1,1]) {
          const p=tyres[side<0 ? 2 : 3];
          let visible=0;
          for (let i=0;i<smoke.n;i++) {
            const x=centre.getX(i)-p.x, z=centre.getZ(i)-p.z;
            const out=side*(x*Math.cos(car.heading)-z*Math.sin(car.heading));
            const height=centre.getY(i)-p.y;
            if (out>.14 && Math.hypot(x,z)<.55 && height>.05 && height<.55)
              visible+=color.getW(i);
          }
          assert.ok(visible>.28,'smoke missing at side '+side+' in frame '+frame);
        }
      }
      drive({},.2);
      assert.ok(smoke.pool.slice(0,smoke.n).every(p=>!p.wheel));
    }
  });
}

test('only the loaded, grounded, slipping rear patch emits and a teleport starts cold',t=>{
  const {drive,smoke,car}=run(t,'rx7');
  drive(drift,.16);
  drive(full,2,w=>{w[2].grounded=false;});
  assert.ok(smoke.n>0 && !smoke.rear[0].live && smoke.rear[1].live);
  assert.ok(smoke.pool.slice(0,smoke.n).every(p=>p.spin>0));
  assert.equal(driftScrub({...car,kind:'golf4'}),0);
  assert.equal(driftScrub({...car,air:1}),0);
  assert.equal(driftScrub({...car,flats:{count:1}}),0);
  car.x+=100;
  drive(full,1/60);
  assert.equal(smoke.n,0);
  for (const invalid of [{loose:1},{load:0},{onWater:true},{slip:0}]) {
    drive(full,.65,w=>{
      for (const p of w.slice(2)) Object.assign(p,{loose:0,load:1,onWater:false},invalid);
    });
    assert.equal(smoke.n,0);
  }
});

test('a released wake grows, drifts with the wind, fades and clears on a time jump',t=>{
  const {drive,smoke,marks}=run(t,'rx7');
  drive(drift,.16);
  drive(full,1.4);
  const q=smoke.pool.slice(0,smoke.n).find(p=>p.age<.12);
  const {color,spread}=smoke.mesh.geometry.attributes;
  const start=smoke.pool.indexOf(q);
  const size=spread.getX(start), alpha=color.getW(start);
  const original={...q};
  smoke.advance(.2,0);
  const calm=q.x;
  Object.assign(q,original);
  smoke.advance(.2,1.25);
  const end=smoke.pool.indexOf(q);
  assert.ok(q.x>calm && spread.getX(end)>size && color.getW(end)<alpha);
  marks.update(.4,null,road);
  assert.equal(smoke.n,0);
  assert.equal(smoke.mesh.visible,false);
});

test('a sustained burnout casts a wake behind the wheels without stacking a wall of smoke', t=>{
  for (const kind of ['silvia','rx7']) for (const hz of [20,60,120]) {
    const {drive,smoke,car}=run(t,kind,hz);
    car.speed=0;
    drive({gas:1,brake:true},4);
    assert.ok(car._drift.burn && !car.vGround);
    const {air}=smoke.mesh.userData.wheelSpray;
    assert.ok(air.y>2 && air.z>3);
    const cloud=smoke.pool.slice(0,smoke.n);
    const rearZ=offroadWheels(car)[2].z;
    assert.ok(cloud.some(q=>q.z>rearZ+1.25 && q.y>q.floor+.45));
    for (const side of [-1,1]) {
      const shoulder=cloud.filter(q=>q.wheel && Math.sign(q.x)===side);
      assert.ok(shoulder.length>=4 && shoulder.every(q=>q.alpha>0 && q.alpha<.16));
    }
    drive({gas:1},2.5);
    assert.equal(smoke.n,0);
    assert.ok(!smoke.mesh.visible);
  }
});

test('WebGPU uses a single bounded smoke draw with ground clearance and varying eddies',t=>{
  const usage=globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage={VERTEX:1,INDEX:2,COPY_DST:4};
  t.after(()=>{globalThis.GPUBufferUsage=usage;});
  const {drive,smoke,car}=run(t,'silvia');
  drive(drift,.16);
  drive(full,4);
  const cache=new ResourceCache(), draws=new SceneDraws();
  const device={createBuffer:({size})=>({size,destroy(){}}),queue:{writeBuffer(){}}};
  const camera=draws.camera=new T.PerspectiveCamera(70,1.8,.04,110);
  camera.position.set(car.x,28,car.z);
  camera.lookAt(car.x,0,car.z);
  camera.updateMatrixWorld(true);
  draws.cameraView.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  draws.count=0;
  collectWheelSpray(draws,smoke.mesh,device,cache,STRIDE);
  assert.equal(draws.blended.length,1);
  assert.ok(draws.blended[0].tyreSmoke);
  assert.equal(draws.blended[0].count,draws.count);
  assert.ok(draws.count>40 && draws.count<=smoke.n);
  const data=draws.instances, seeds=new Set();
  for (let i=0;i<draws.count;i++) {
    const k=STRIDE*i;
    assert.equal(data[k+26],4);
    assert.ok(data[k+24]>0);
    assert.ok(Math.abs(data[k+29]-(smoke.mesh.userData.wheelSpray.air.y-camera.position.y))<1e-4);
    assert.ok(data[k+20]>0 && data[k+23]>=0 && data[k+23]<1);
    assert.ok(data[k+19]>=0 && data[k+19]<.6);
    seeds.add(data[k+38]);
  }
  assert.equal(seeds.size,draws.count);
  assert.ok(data.subarray(0,draws.count*STRIDE).every(Number.isFinite));
  // Two identical puffs, one in front of the car and one off its flank.
  const g=smoke.mesh.geometry;
  g.instanceCount=2;
  for (let i=0;i<2;i++) {
    g.attributes.centre.setXYZ(i,car.x+3*i,.8,car.z+4);
    g.attributes.color.setW(i,.5);
  }
  camera.position.set(car.x,.8,car.z+9);
  camera.lookAt(car.x,.8,car.z);
  camera.updateMatrixWorld(true);
  draws.cameraView.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  draws.count=0;
  collectWheelSpray(draws,smoke.mesh,device,cache,STRIDE);
  assert.equal(draws.count,2);
  assert.ok(data[19]>0 && data[19]<.15);
  assert.equal(data[STRIDE+19],.5);
  // Reverse the pool order and check that the farther volume is still first.
  g.attributes.centre.setZ(0,car.z+5);
  draws.count=0;
  collectWheelSpray(draws,smoke.mesh,device,cache,STRIDE);
  assert.equal(draws.count,2);
  assert.ok(data[14]<data[STRIDE+14]);
  cache.dispose();
});

test('only active smoke reads camera depth, preserves reflection masks and refreshes on resize',t=>{
  const views=[],calls=[];
  const saved=[globalThis.GPUShaderStage,globalThis.GPUColorWrite];
  globalThis.GPUShaderStage={FRAGMENT:2};
  globalThis.GPUColorWrite={RED:1,GREEN:2,BLUE:4,ALPHA:8};
  t.after(()=>{[globalThis.GPUShaderStage,globalThis.GPUColorWrite]=saved;});
  const renderer={
    depth:{createView:()=>1},post:{sceneView:{}},
    device:{createBindGroupLayout:o=>o,createPipelineLayout:o=>o,
      createBindGroup({entries}){views.push(entries[0].resource);return {};}},
  };
  const encoder={beginRenderPass({colorAttachments}){
    assert.equal(colorAttachments[0].view,renderer.post.sceneView);
    assert.equal(colorAttachments[0].loadOp,'load');
    return {setPipeline(){},setBindGroup(){},draw(...args){calls.push(args);},end(){}};
  }};
  const prepare=(target,key,descriptor)=>{target[key]=descriptor;};
  const volume=new TyreVolume(renderer,prepare,'rgba16float',{});
  assert.equal(volume.pipeline.fragment.targets[0].writeMask,7);
  volume.render(encoder,renderer);
  assert.equal(views.length,0);
  for (let i=0;i<3;i++) {
    if (i===2) renderer.depth={createView:()=>2};
    volume.batch={count:13,first:105};
    volume.render(encoder,renderer);
    volume.render(encoder,renderer);
  }
  assert.deepEqual(views,[1,2]);
  assert.deepEqual(calls,Array(3).fill([6,13,0,105]));
});
