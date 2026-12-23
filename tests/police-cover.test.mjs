import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));

const { Officers } = await import('../js/policecops.js');
const { crossesCar, coverPose } = await import('../js/police-cover.js');
const { copReact } = await import('../js/copfists.js');
const { Gunfire } = await import('../js/copfire.js');
const { tierFor } = await import('../js/policetune.js');
const { makeCitizen } = await import('../js/citizen.js');

function scene({ heading=0, x=12, z=0, blocked, los, dt=1/30 }={}) {
  const car = { x: 14, z: 8, y: 0, wid: 1.83, len: 4.69, heading };
  const ctx = { t:0, px:car.x+x, pz:car.z+z, py:0, tier:tierFor(2),
    onFoot:true, pspeed:2, canFire:true };
  const shots = [];
  const gunfire = { shoot(x,y,z) {
    const r = officers.out.find(o => o.nextShot && o.nextShot <= ctx.t &&
      Math.hypot(o.x-x,o.z-z)<.7);
    assert.ok(r);
    shots.push({t:ctx.t, slot:r.slot, phase:r.phase, duck:r.duck, speed:r.speed});
    assert.ok(!crossesCar(car,{x,z},{x:ctx.px,z:ctx.pz}));
  } };
  const officers = new Officers({ rnd:()=>.5, gunfire, blocked, los });
  const unit = {car};
  officers.deploy(unit,2);
  const crew = officers._rec.filter(r => !r.free);
  function run(t, check) {
    for(let i=0; i<Math.round(t/dt); i++){
      ctx.t += dt;
      officers.update(dt,ctx);
      for(const r of crew){
        assert.ok(!crossesCar(car,r,r,.19),'entered car');
        check?.(r);
      }
    }
  }
  return {run, car, crew, unit, officers, shots, ctx};
}

test('partners round the vehicle, hide, peek, fire a burst and duck back down', () => {
  for (const heading of [0,.48,1.57,2.1,3.14,4.71,5.48]) {
    const { run, car, ctx, shots, crew } = scene({ heading });
    const cycles=[[],[]];
    run(13,r=>{
      if(r.phase==='hide') {
        assert.ok(crossesCar(car,r,{x:ctx.px,z:ctx.pz}),'no cover');
        if(r.duck>.9 && cycles[r.slot].at(-1)!=='hide') cycles[r.slot].push('hide');
      } else if(r.phase==='peek' && cycles[r.slot].at(-1)!=='peek') cycles[r.slot].push('peek');
    });
    for(const r of crew) {
      const events=shots.filter(s=>s.slot===r.slot);
      assert.ok(events.length>=3,JSON.stringify({ heading,slot:r.slot,events,cycles }));
      assert.ok(events.every(s=>s.phase==='peek' && s.duck<.3 && !s.speed));
      assert.ok(events[1].t-events[0].t >= .39);
      assert.ok(events[2].t-events[1].t > 1.4);
      assert.deepEqual(cycles[r.slot].slice(0,4),['hide','peek','hide','peek']);
    }
  }
});

test('the patrol switches sides with the player, stops firing immediately and can return', () => {
  const {run, crew, officers, unit, shots, car, ctx} = scene();
  run(6);
  assert.ok(shots.length);
  assert.ok(crew.every(r=>r.plan.hide.x < car.x));
  ctx.px=car.x-10;
  run(6);
  assert.ok(crew.every(r=>r.plan.hide.x > car.x));
  const n=shots.length;
  ctx.pspeed=0;
  run(.5);
  assert.ok(crew.every(r=>r.state==='seize' && !r.plan && !r.duck && !r.aimK));
  officers.recall(unit);
  run(5);
  assert.ok(officers.allIn(unit));
  assert.equal(shots.length,n);
  officers.deploy(unit,2);
  assert.ok(crew.every(r=>!r.duck && !r.plan && !r.phase && !r.kick));
});

test('a flinch interrupts a burst and sends the officer back behind the car', () => {
  const {run,crew,ctx,shots}=scene();
  for(let i=0;i<240&&!shots.length;i++) run(1/30);
  const r=crew[shots[0].slot];
  const start = r.duck;
  copReact(r,'flinch',{hit:'hitChest'},ctx.px,ctx.pz,ctx.t);
  run(.3);
  assert.equal(r.phase, 'return');
  assert.ok(r.duck > start && r.duck > .65, 'the hit must not lift the officer out of cover');
  run(1.7);
  assert.equal(shots.filter(s=>s.slot===r.slot).length,1);
  assert.equal(r.nextShot===0 || r.nextShot>ctx.t,true);
});

test('an obstructed muzzle, loss of sight or an unavailable warning blocks fire',()=>{
  let sight=true;
  const {run,car,crew,ctx,shots}=scene({los:()=>sight});
  car.mesh={userData:{traceCar:()=>({distance:.1})}};
  run(4);
  assert.equal(shots.length,0);
  assert.ok(crew.some(r=>r.useEdge));
  sight=false;
  run(5);
  ctx.canFire=false;
  sight=true;
  run(2);
  assert.equal(shots.length,0);
});

test('a scattered shot intercepted by the patrol car cannot injure the player',()=>{
  const gun=new Gunfire({rnd:()=>.5,vitals:{damage:()=>assert.fail('hit through car')}});
  const car={x:0,z:0,mesh:{userData:{traceCar:()=>({distance:.45})}}};
  assert.equal(gun.shoot(1.4,1.36,0,{foot:true,x:-5,y:0,z:0,speed:2},false,1,1,false,car),'wall');
  assert.equal(gun.stats.hitFoot,0);
});

test('crouch bends both knees without translating the whole character below the ground',()=>{
  const b=makeCitizen({archetype:'m30',role:'police'});
  try {
    b.walk(0,0,0,0);
    const p=b.parts;
    b.group.updateMatrixWorld(true);
    const start=p.head.matrixWorld.elements[13];
    const y=p.footL.matrixWorld.elements[13];
    coverPose(b,{duck:1,lean:0,speed:0});
    b.group.updateMatrixWorld(true);
    assert.ok(start-p.head.matrixWorld.elements[13]>.4);
    for(const s of ['L','R']) {
      assert.ok(p['knee'+s].rotation.x < -1);
      assert.ok(Math.abs(y-p['foot'+s].matrixWorld.elements[13]) < .03);
    }
    assert.equal(b.group.position.y,0);
  } finally { b.dispose(); }
});

test('a peek starts with bent elbows and extends the arms only to fire', () => {
  const b = makeCitizen({archetype:'m30',role:'police'});
  const officers = new Officers();
  const r = {body:b,x:0,y:0,z:0,heading:0,walkT:0,speed:0,lean:0,kick:0,plan:{},duck:.47,aimK:0};
  const { armR, armL, elbowR, elbowL } = b.parts;
  try {
    officers._pose(r,1/60);
    const low = armR.rotation.x;
    assert.ok(elbowR.rotation.x > .65 && elbowL.rotation.x > .65);
    assert.ok(armL.rotation.z > .4 && armR.rotation.z < -.1);
    r.duck = .19; r.aimK = 1;
    officers._pose(r,1/60);
    assert.ok(armR.rotation.x > low+.6);
    assert.ok(elbowR.rotation.x < .15 && elbowL.rotation.x < .25);
    r.plan = null; r.duck = r.aimK = 0;
    officers._pose(r,1/60);
    assert.ok(!armR.rotation.z && !armL.rotation.z);
  } finally { b.dispose(); }
});

test('when the far side is inside a building the officer with a clear lane can still fire',()=>{
  const {run,shots,crew}=scene({ blocked:x=>x < 13 });
  run(6);
  assert.ok(crew.every(r=>!r.plan));
  assert.ok(shots.some(s=>s.slot===1));
});

test('the real patrol blocks a low round but allows a peek over the bonnet',async t=>{
  await import('./car-canvas.mjs');
  const THREE=await import('three');
  const {Vehicles}=await import('../js/vehicles.js');
  const {Traffic}=await import('../js/traffic.js');
  const {coverHit,coverPlan}=await import('../js/police-cover.js');
  const vehicles=new Vehicles(new THREE.Scene());
  const traffic=new Traffic({roads:[],signals:[],onTileLoaded(){}},vehicles);
  const car=traffic.spawnPatrol(0,0,0);
  t.after(()=>{
    traffic.setSiren(car,false);
    vehicles.remove(car);
  });
  car.mesh.position.set(0,0,0);
  for(const x of [-10,10]) {
    const rear = coverPlan(car,{slot:x>0?1:0},x,2.2,()=>false);
    const front = coverPlan(car,{slot:x>0?0:1},x,2.2,()=>false);
    assert.ok(front.over && front.peek.z < 0);
    assert.ok(!rear.over && rear.peek.z > car.len/2);
    const head = new THREE.Vector3(rear.peek.x,1.28,rear.peek.z);
    const toPlayer = new THREE.Vector3(x,1.4,2.2).sub(head);
    assert.equal(coverHit(car,head,toPlayer.clone().normalize(),toPlayer.length()),Infinity);
  }
  const o={ x:-1.38, y:.61, z:-2.0 };
  const d={ x:1, y:0, z:0 };
  assert.ok(coverHit(car,o,d,12)<1);
  o.y=1.35;
  assert.equal(coverHit(car,o,d,12),Infinity);
  o.z=0;
  assert.ok(coverHit(car,o,d,12)<1);
});
