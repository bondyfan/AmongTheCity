import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { makeDrivetrain, drivetrainStep } from '../js/drivetrain.js';
import { engineKind } from '../js/enginekinds.js';
import { CarVoices } from '../js/carvoices.js';
import { CarMixer } from '../public/worklets/carmixer.js';
import { packExhaust } from '../js/webgpu/exhaust.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { Vehicles, driveStep } = await import('../js/vehicles.js');
const { Scene, Vector3 } = await import('three');
const { carStart, carStop, carDrive, carAudioFrame, carAudioState, carEngineStop } = await import('../js/caraudio.js');
const world={surfaceY:()=>({y:0,road:true}),heightAt:()=>0,collide:()=>false};
const kinds=['silvia','rx7'];

test('quiet running stays dark and other cars have no exhaust scheduler',()=>{
  assert.equal(makeDrivetrain(engineKind('golf4').box,'golf4').afterfire,null);
  for (const kind of kinds) {
    const d=makeDrivetrain(engineKind(kind).box,kind);
    for (let i=0;i<600;i++) drivetrainStep(d,i<100 ? 0 : 8,i%60<45 ? .28 : 0,1/60);
    assert.equal(d.afterfire.id,0);
    assert.equal(d.afterfire.pending,null);
  }
});

for (const kind of kinds) {
  test(kind+' limiter bursts are sparse, uneven, and replay deterministically',()=>{
    function run(hz) {
      const d=makeDrivetrain(engineKind(kind).box,kind);
      let active=0, last=-1;
      const events=[];
      for (let i=0;i<18*hz;i++) {
        drivetrainStep(d,10,.63,1/hz,1,1);
        const a=d.afterfire;
        if (a.age<a.duration) active++;
        if (!a.pulse) continue;
        assert.ok(i/hz-last>.36);
        assert.equal(a.cause,'cut');
        assert.equal(a.age,0);
        assert.ok(a.duration>.055 && a.duration<.15);
        last=i/hz;
        events.push([i,a.pulse,a.duration]);
      }
      assert.ok(active/(18*hz)<.29);
      assert.ok(events.length>5);
      assert.ok(new Set(events.slice(1).map(([f],i)=>f-events[i][0])).size>=3);
      return events;
    }
    for(const hz of [30,60,120]) assert.deepEqual(run(hz),run(hz));
  });

  test(kind+' silent gameplay, visible nozzle and mixer follow one clock',()=>{
    const cars=new Vehicles(new Scene());
    cars.world=world;
    const car=cars.add(kind,0,0,0);
    cars.focus=car;
    car.ignition='running';
    const u=car.mesh.userData, tip=new Vector3().fromArray(u.tailpipe);
    assert.equal(Math.sign(tip.x),kind==='silvia'?-1:1);
    // Locate the actual centre of the dark cap in the deformed body mesh.
    const point=new Vector3();
    let nearest=Infinity;
    u.lod.near.traverse(o=>{
      const a=o.geometry?.attributes.position;
      if (a) for(let j=0;j<a.count;j++) nearest=Math.min(nearest,point.fromBufferAttribute(a,j).distanceTo(tip));
    });
    assert.ok(nearest<.001,'bore offset '+nearest);
    const mixer=new CarMixer(48000), voices=new CarVoices(m=>mixer.message(m));
    voices.playerStart(kind);
    const engine=mixer.voices[0].eng;
    assert.equal(engine.P.pops,0);
    const sounds=[], lights=[], causes=new Set();
    const pop=engine.afterfire.bind(engine);
    engine.afterfire=p=>{sounds.push(p);pop(p);};
    carStart(kind);
    try {
      const dt=1/60;
      for(let f=0;f<450;f++) {
        const ctl={gas:+(f<348),steer:f>=176 && f<348 ? 1 : 0,brake:f>=176 && f<191};
        driveStep(car,ctl,dt,world);
        carDrive(dt,car,car.driveLoad,ctl.gas,ctl.brake,null);
        carAudioFrame(dt,null,0,0,0,-1,false,null);
        cars.update(dt);
        const a=car.afterfire, d=carAudioState().drivetrain;
        assert.equal(d.afterfire,a);
        const age=a.age;
        voices.frame(dt,{speed:car.speed,drivetrain:d,throttle:car.driveLoad},0,[],null);
        assert.equal(a.age,age,'one step per game frame');
        assert.equal(!!u.exhaust?.visible,age<a.duration);
        if (!a.pulse) continue;
        causes.add(a.cause);
        lights.push(Math.fround(a.pulse));
        assert.equal(a.id,sounds.length);
        assert.equal(u.exhaust.parent,u.lod.near);
        assert.ok(u.exhaust.position.equals(tip));
        car.mesh.updateMatrixWorld(true);
        const data=new Float32Array(40), local=[];
        u.exhaust.matrixWorld.toArray(data);
        const jet=u.exhaust.userData.exhaustJet;
        packExhaust(data,0,jet,local);
        const pos=new Vector3(0,0,jet.length*.32).applyMatrix4(u.exhaust.matrixWorld);
        assert.equal(local.length,1);
        assert.ok(pos.distanceTo(new Vector3().copy(local[0]))<.0001);
        // A paused tick can hold the picture but must not retrigger audio.
        drivetrainStep(d,car.speed,car.driveLoad,0);
        assert.equal(a.pulse,0);
        assert.equal(a.age,age);
      }
      assert.deepEqual(causes,new Set(['lift','cut','shift']));
      assert.deepEqual(sounds,lights);
      assert.equal(u.exhaust.visible,false);
      carEngineStop();
      assert.equal(car.afterfire,null);
      assert.equal(carAudioState().drivetrain,null);
    } finally { carStop();cars.remove(car); }
  });
}

test('recorded pulses replace the simulation, including explicitly silent ticks',()=>{
  const mixer=new CarMixer(48000), voices=new CarVoices(m=>mixer.message(m));
  voices.playerStart('rx7');
  const events=[];
  mixer.voices[0].eng.afterfire=p=>events.push(p);
  for(let i=0;i<300;i++) voices.frame(1/60,{speed:12,throttle:.67,slip:1,driftPower:1,
    afterfirePulse:i===72 ? .75 : 0},0,[],null);
  assert.ok(voices.player.afterfire.id>0);
  assert.deepEqual(events,[.75]);
});

test('one engine discharge changes the rendered signal at the recorded sample',()=>{
  function render(kind,strength) {
    const mixer=new CarMixer(48000), voices=new CarVoices(m=>mixer.message(m));
    voices.playerStart(kind);
    const samples=new Float32Array(20*800), right=new Float32Array(128);
    for(let i=0;i<20;i++) {
      voices.frame(1/60,{speed:14,throttle:.83,afterfirePulse:i===12 ? strength : 0},0,[],null);
      for(let j=0;j<800;j+=128) {
        const n=Math.min(128,800-j), off=i*800+j;
        right.fill(0);
        mixer.process(samples.subarray(off,off+n),right,n);
      }
    }
    return samples;
  }
  for(const kind of kinds) {
    const dry=render(kind,0), fired=render(kind,.86);
    const diff=fired.map((v,i)=>Math.abs(v-dry[i]));
    assert.equal(diff.findIndex(v=>v>0),12*800);
    assert.ok(Math.max(...diff.subarray(9600,9900))>.12);
    assert.ok(Math.max(...diff.subarray(15000))<.09);
  }
});
