import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
register(new URL('./three-alias.mjs',import.meta.url));
const T = await import('three');
const { Vehicles, lampMats } = await import('../js/vehicles.js');
const { damageCar, repairParts } = await import('../js/shot-car.js');
const { setEpoch, resetClock } = await import('../js/worldclock.js');
const { WORLD_EPOCH_MS } = await import('../js/config.js');
const { makeGhostCars } = await import('../js/netvehicles.js');

function street(t, kind='octavia') {
  const v=new Vehicles(new T.Scene());
  const c=v.add(kind,0,0,0,0x243648);
  v.focus=c;
  c._litT=Infinity;
  lampMats.night(1);
  t.after(()=>{lampMats.night(0);v.remove(c)});
  const step=()=>{v.update(.05);return v._rear.mesh};
  return {v,c,step};
}
function at(pool,i) {
  const m=new T.Matrix4(), light=new T.Color();
  pool.getMatrixAt(i,m);
  pool.getColorAt(i,light);
  return {pos:new T.Vector3().setFromMatrixPosition(m),light};
}

test('night, pedal and damage follow the same lamp state as the model',t=>{
  const {c,step}=street(t);
  const pool=step();
  assert.equal(pool.count,2);
  assert.equal(pool.material.blendSrcAlpha,T.ZeroFactor);
  assert.equal(pool.material.blendDstAlpha,T.OneFactor);
  assert.equal(pool.material.depthWrite,false);
  const tail=at(pool,0);
  assert.ok(tail.pos.x<0 && Math.abs(tail.pos.z-c.len/2)<.01);
  assert.ok(tail.light.r>tail.light.g*10 && tail.light.r>tail.light.b*10);
  c._bLive=true; c._serviceBrake=1;
  step();
  assert.ok(c.mesh.userData.brake.visible);
  assert.ok(at(pool,0).light.r>tail.light.r*2);
  damageCar({object:c,part:'lamp',index:2});
  step();
  assert.equal(pool.count,1);
  assert.ok(at(pool,0).pos.x>0);
  damageCar({object:c,part:'lamp',index:3});
  assert.equal(step().visible,false);
  repairParts(c);
  assert.equal(step().count,2);
  lampMats.night(.33);
  assert.ok(at(step(),0).light.r<tail.light.r);
  lampMats.night(0);
  assert.equal(step().visible,false);
  assert.equal(pool.count,0);
});

test('one shared draw for nearby lit cars, no spill from a parked, hidden or distant car',t=>{
  const {v,c,step}=street(t);
  const other=v.add('fabia',3,2,Math.PI,0xabcdef);
  t.after(()=>v.remove(other));
  assert.equal(step().count,2);
  other.ai={};
  assert.equal(step().count,4);
  other.mesh.visible=false;
  assert.equal(step().count,2);
  other.mesh.visible=true;
  other.x=80;
  assert.equal(step().count,2);
  c.air=1; c.y=4; c._surf=0;
  assert.equal(step().count,0);
});

test('amber only on the side and phase of the visible turn signal',t=>{
  const {c,step}=street(t);
  c.ai={}; c.blink=-1;
  t.after(resetClock);
  resetClock();setEpoch(WORLD_EPOCH_MS+100);
  const pool=step();
  assert.ok(c._bl.L[0].visible);
  assert.ok(at(pool,0).light.g>at(pool,1).light.g*5);
  c.blink=1;step();
  assert.ok(at(pool,1).light.g>at(pool,0).light.g*5);
  resetClock();setEpoch(WORLD_EPOCH_MS+500);step();
  assert.ok(!c._bl.R[0].visible);
  assert.deepEqual(at(pool,0).light,at(pool,1).light);
});

test('rear light follows road pitch and a turned trailer',t=>{
  const {c,step}=street(t,'semi');
  c._gp=.10;c._gr=.03;c.heading=.4;
  step();
  c._tr.psi=.85;
  const pool=step();
  const centre=at(pool,0).pos.lerp(at(pool,1).pos,.5);
  const expected=c._tr.grp.localToWorld(new T.Vector3(0,0,c.len/2-c._tr.grp.position.z));
  expected.y+=.045;
  assert.ok(centre.distanceTo(expected)<.001);
  assert.ok(centre.x>4 && centre.y<-.3);
});

test('a remote vehicle uses the same lamp pool and leaves no light when removed',t=>{
  const {v,step}=street(t);
  const ghosts=makeGhostCars(v);
  ghosts.sync('other',{k:'car',kd:'octavia',cl:0x224466,x:10,z:5,h:.4,sp:0,st:0});
  ghosts.update(.05);
  assert.equal(step().count,4);
  ghosts.dispose();
  assert.equal(step().count,2);
});

test('skid smoke and exhaust follow night ambient without changing daytime colours or opacity',t=>{
  const {v,c,step}=street(t);
  const puffs=[];
  v.dust={puff(...args){puffs.push({alpha:args[6],hex:args[7]})}};
  v.smokeAmbient=new T.Color(.002,.0022,.0028);
  c.speed=10;c.slip01=.6;
  const sample=night=>{
    lampMats.night(night);
    c._tsT=c._smokeT=0;
    step();
    return puffs.splice(0);
  };
  const rain=sample(1);
  v.smokeAmbient.setRGB(.003,.0036,.0045);
  const clear=sample(1), day=sample(0);
  assert.deepEqual(day.map(p=>p.hex),[0xb9bcc2,0xb9bcc2,0x9a9894]);
  for (const [i,p] of day.entries()) {
    assert.equal(rain[i].alpha,p.alpha);
    const r=new T.Color(rain[i].hex), brighter=new T.Color(clear[i].hex);
    assert.ok(r.r>0 && r.r<=.002 && r.b<=.0028);
    assert.ok(brighter.r>r.r && brighter.b>r.b);
  }
});
