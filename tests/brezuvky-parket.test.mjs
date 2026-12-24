import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
import {resolve} from '../js/brezuvky/site.js';
import {WALK} from '../js/config.js';
import {setDevTime,pauseDevTime,resetClock,overrideTod,overrideSky} from '../js/worldclock.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {makeIndoor}=await import('../js/brezuvky/indoor.js');
const {nightProgram}=await import('../js/brezuvky/indoor/people.js');
const {pose}=await import('../js/brezuvky/indoor/parket/routine.js');
const {performer}=await import('../js/brezuvky/indoor/parket/costume.js');
const {floorPlan}=await import('../js/brezuvky/indoor/parket/guests.js');
const {pole}=await import('../js/brezuvky/indoor/parket/stage.js');

const here={x:18.1,y:0,z:-4.12};
function setup(t) {
  const group=new T.Group();
  const api=makeIndoor({THREE:T,group});
  const visible=name=>{
    const found=[];
    group.traverseVisible(o=>{if(o.name===name)found.push(o);});
    return found;
  };
  t.after(()=>{api.dispose();resetClock();});
  return {api,group,visible,act:group.getObjectByName('Moulin Rouge | Noční program')};
}

test('one HUD cue for stage and counter, including clock jumps and a different sky',t=>{
  for(let m=0;m<1440;m++)assert.equal(nightProgram(m/1440),m>=1380||m<240);
  const {act,api,visible}=setup(t);
  assert.equal(act.visible,false);
  pauseDevTime(true);
  for(const [h,m,on] of [[22,59,false],[23,0,true],[0,0,true],[1,29,true],[1,30,true],[3,59,true],
    [4,0,false],[2,11,true],[19,0,false],[23,30,true]]) {
    setDevTime(h,m);
    api.update(.016,here,on?0:1);
    assert.equal(act.visible,on);
    const second=h*60+m>=90 && h<4;
    assert.equal(visible('Moulin Rouge | Rubín').length,on&&!second?1:0);
    assert.equal(visible('Moulin Rouge | Safír').length,on&&second?1:0);
    const servers=visible('Barmanka').filter(o=>o.isSkinnedMesh);
    assert.equal(servers.length,2);
    for(const o of servers)assert.equal(o.geometry.drawRange.start>0,on);
  }
  overrideSky(.52);
  overrideTod(23/24);
  api.update(.1,here,0);
  assert.ok(act.visible);
  overrideTod(4/24);
  api.update(.1,here,1);
  assert.ok(!act.visible);
});

test('adults talk and dance before 23, yield to walkers and stay beside the pool',t=>{
  const plan=floorPlan(),dancers=plan.filter(a=>a.role==='dance');
  assert.equal(new Set(dancers.map(a=>a.style)).size,7);
  assert.ok(plan.filter(a=>a.role==='talk').length>=4);
  assert.ok(dancers.every(a=>a.u>20 && a.u<24.5 && a.v< -2.38 && a.v> -6.97));
  const {visible,api}=setup(t);
  overrideTod(22/24);
  for(let i=0;i<8;i++)api.update(.04,here,1);
  const bodies=visible('club-dance');
  assert.equal(bodies.length,dancers.length);
  assert.equal(visible('club-sit').length,6);
  const p=bodies[0].position.clone();
  for(let i=0;i<10;i++)api.update(.04,p,1);
  assert.ok(p.distanceTo(bodies[0].position)>.5);
  for(let n=0;n<100;n++) {
    api.update(.05,{x:18.7+.068*n,z:-3.24,y:0},1);
    for(const body of bodies) {
      const {x,z}=body.position;
      assert.ok(x>18.1 && x<26 && z< -2.4 && z> -7);
      assert.ok(Math.hypot(x-pole.x,z-pole.z)>1.49);
    }
  }
});

test('a single protected pole is beside the water and visible from the gallery',t=>{
  const {api,act,visible,group}=setup(t);
  const basin=group.getObjectByName('Bazén s mozaikovým lemem a vstupními schůdky');
  const {position}=basin.geometry.attributes;
  const onMast=(i)=>Math.hypot(position.getX(i)-pole.x,position.getZ(i)-pole.z)<.027;
  let base=false,top=false;
  for(let i=0;i<position.count;i++)if(onMast(i)) {
    if(Math.abs(position.getY(i)-pole.y)<.012)base=true;
    if(position.getY(i)>5.9)top=true;
  }
  assert.ok(base && top);
  assert.deepEqual(act.position.toArray(),[pole.x,pole.y,pole.z]);
  overrideTod(0);
  for(let i=0;i<8;i++)api.update(.03,{x:19.25,y:3.15,z:8.91},1);
  assert.equal(visible('Moulin Rouge | Rubín').length,1);
  assert.equal(visible('club-dance').length,11);
  const counter=group.getObjectByName('Noční obsluha');
  const floor=group.getObjectByName('Parket u bazénu');
  assert.ok(counter.position.z<floor.position.z && floor.position.z<pole.z);
  assert.ok(Math.abs(counter.position.x-floor.position.x)<.2);
  assert.match(api.prompt({x:counter.position.x,z:counter.position.z+.82,y:0}),/limonádu/);
  assert.equal(api.prompt({x:11.07,z:-8.12,y:0}),'');
  const hit=(x,z)=>resolve({x,z},WALK.radius,.49,1.79,api.solids);
  assert.ok(hit(pole.x,pole.z));
  assert.ok(resolve({x:pole.x,z:pole.z},WALK.radius,1.1,2.7,api.solids));
  for(let x=3.56;x<20.86;x+=.05)assert.ok(!hit(x,-4.12));
  for(let z=-4.12;z<2.55;z+=.05)assert.ok(!hit(14.112,z));
  for(let z=-4.12;z<9.34;z+=.05)assert.ok(!hit(18.1,z));
});

test('both routines hold the pole, plant the loaded foot and keep the full costume over the deck',t=>{
  for(const index of [0,1]) {
    const actor=performer({T,clock:new T.Vector4()},index);
    t.after(()=>actor.dispose());
    const {J,D,group,mesh}=actor;
    const point=new T.Vector3(),last=new Map();
    const position=mesh.geometry.attributes.position;
    let flight=0,standing=0,open=0;
    for(let n=0;n<=1024;n++) {
      pose(actor,n/32,index);
      group.updateMatrixWorld(true);
      let planted=0,grips=0;
      for(const side of ['L','R']) {
        const hand=J['hand'+side],foot=J['foot'+side];
        point.set(0,-.072,0).applyMatrix4(hand.matrixWorld);
        const r=Math.hypot(point.x,point.z);
        if(r<.001)grips++;
        if(r>.38)open++;
        point.set(0,-D.ankleY,0).applyMatrix4(foot.matrixWorld);
        const prev=last.get(foot);
        if(Math.abs(point.y)<.00001) {
          planted++;
          if(prev && Math.abs(prev.y)<.00001)assert.ok(prev.distanceTo(point)<.002);
        }
        last.set(foot,point.clone());
        for(const joint of [hand,J['elbow'+side],J['knee'+side]]) {
          point.setFromMatrixPosition(joint.matrixWorld);
          if(last.has(joint))assert.ok(last.get(joint).distanceTo(point)<.065);
          last.set(joint,point.clone());
        }
      }
      assert.ok(grips>=1);
      if(!planted) {
        assert.equal(grips,2);
        flight++;
      }
      if(planted===2)standing++;
      if(n%8)continue;
      for(let j=0;j<position.count;j++) {
        point.fromBufferAttribute(position,j);
        mesh.applyBoneTransform(j,point).applyMatrix4(mesh.matrixWorld);
        assert.ok(point.y>=-.00001 && point.y<2.5);
        assert.ok(Math.hypot(point.x,point.z)<.94);
        assert.ok(point.z+pole.z<-.44,'clear of the rock face');
      }
    }
    assert.ok(standing>200 && flight>100 && open>50);
  }
});

test('reception and restaurant staff work upstairs and streaming releases the entire show once',t=>{
  const {act,api,group,visible}=setup(t);
  overrideTod(0);
  for(let i=0;i<8;i++)api.update(.03,here,1);
  assert.equal(visible('club-staff').length,0);
  api.update(.016,{x:-15.58,y:0,z:-7.3},1);
  assert.equal(visible('club-staff')[0].position.y,3.15);
  api.update(.016,{x:-4.19,y:3.15,z:-7.35},1);
  assert.equal(act.visible,false);
  assert.equal(visible('club-dance').length,0);
  assert.equal(visible('Noční obsluha').length,0);
  const [staff,server]=visible('club-staff');
  assert.deepEqual(staff.position.toArray(),[-2.15,3.15,-9.44-.776]);
  assert.equal(staff.rotation.y,Math.PI);
  assert.deepEqual(server.position.toArray(),[4.5+.814,3.15,-7.35-.291]);
  assert.equal(server.rotation.y,Math.PI/2);
  api.update(.016,{x:34,y:0,z:0},1);
  assert.equal(visible('club-staff').length,0);
  api.update(.016,here,1);
  assert.equal(visible('Moulin Rouge | Rubín').length,1);
  overrideTod(2/24);
  api.update(.016,here,1);
  assert.equal(visible('Moulin Rouge | Safír').length,1);
  let released=0;
  act.traverse(o=>{
    if(o.isSkinnedMesh)for(const resource of [o.geometry,o.material])
      resource.addEventListener('dispose',()=>released++);
  });
  api.dispose();api.dispose();
  assert.equal(released,4);
  assert.equal(group.children.length,0);
  overrideTod(4/24);
  const next=setup(t);
  next.api.update(.016,here,1);
  assert.equal(next.act.visible,false);
  assert.equal(next.act.children.length,0);
});
