import test from 'node:test';
import assert from 'node:assert/strict';
import { ghostField, spectate } from '../js/race/ghosts.js';
import { drivingClock, personalRecord, poseAt } from '../js/race/timing.js';
import { chaseCamera } from '../js/race/spectator.js';
import { drawRadar, radarMarks } from '../js/race/radar.js';

const run=(id,ms,x=100)=>({id,name:'Míša',ms,trace:[[0,0,0,2210,0],[ms,x*10,0,2220,0]]});
const friend=run('blue',115000), own=run('gold',120000);

test('Dubina: zero ghosts, separate attempts with identical names, hidden personal and shared duplicates',()=>{
  const alone=ghostField('Míša',null);
  const challenge=ghostField('Míša',friend);
  assert.deepEqual(alone(0,null,true),[]);
  assert.deepEqual(alone(0,own,false),[]);
  assert.deepEqual(challenge(0,own,true).map(g=>g.personal),[false,true]);
  assert.deepEqual(challenge(0,own,false).map(g=>g.run),[friend]);
  assert.deepEqual(challenge(0,structuredClone(friend),true).map(g=>g.personal),[true]);
  assert.deepEqual(challenge(0,structuredClone(friend),false),[]);
  assert.equal(challenge(115000,own,true).length,1);
  assert.equal(challenge(120000,own,true).length,0);
  assert.equal(challenge(115000,run('tie',115000),true).length,0);
});

function finish(ms,other=friend) {
  const pb=personalRecord(), clock=drivingClock();
  pb.offer(own);
  const elapsed=clock.advance(ms/1000);
  const field=ghostField('Karel',other);
  const active=field(elapsed,pb.best,true);
  pb.offer(run('new',elapsed));
  return {watch:spectate(active,clock,elapsed),pb,field};
}
test('Dubina: a new record leaves the original personal trace running, even if the friend already finished',()=>{
  const {watch,pb,field}=finish(117000);
  assert.equal(watch.active.length,1);
  assert.equal(watch.current.run,own);
  assert.equal(watch.current.name,'Karel');
  assert.equal(pb.best.ms,117000);
  watch.switchView();
  assert.equal(watch.current.run,own);
  assert.equal(field(0,pb.best,true)[1].run,pb.best);
  for (let i=0;i<60;i++) watch.advance(.05);
  assert.equal(watch.current,undefined);
  assert.equal(pb.best.ms,117000);
});

test('Dubina: switches keep fractional race time, automatic fallback and simultaneous finishes',()=>{
  const {watch}=finish(114949.6);
  assert.deepEqual(watch.current.pose,poseAt(friend.trace,114950));
  for (let n=0;n<10;n++) watch.switchView();
  assert.equal(watch.current.run,friend);
  watch.advance(0);
  assert.equal(watch.ms,114950);
  watch.advance(.016);
  assert.equal(watch.ms,114966);
  watch.advance(.034);
  assert.equal(watch.current.run,own);
  assert.deepEqual(watch.current.pose,poseAt(own.trace,115000));
  assert.equal(watch.active.length,1);
  const tie=finish(119970,run('tie',120000)).watch;
  tie.advance(.05);
  assert.equal(tie.active.length,0);
  assert.equal(tie.current,undefined);
});

test('Dubina: camera follows the recorded pose and cuts immediately to the next rider, even beyond model range',()=>{
  const {watch}=finish(100000,run('far',130000,3000));
  const camera={position:{set(x,y,z){Object.assign(this,{x,y,z});}},lookAt(x,y,z){this.target={x,y,z};}};
  const chase=chaseCamera();
  for (let i=0;i<2;i++) {
    const original=structuredClone(watch.current.pose);
    chase(camera,watch.current,.016);
    assert.deepEqual(watch.current.pose,original);
    assert.equal(camera.position.x,original.x);
    assert.equal(camera.position.z,original.z+8.6);
    assert.equal(camera.position.y,original.y+3.75);
    assert.ok(camera.target.z<original.z);
    watch.switchView();
  }
});

test('Dubina: map keeps both distances at the player and aims off-disc arrows with camera rotation',()=>{
  const T={ox:100,oz:100,c:0,s:1,k:.5,cx:110,cy:110};
  for (const distance of [0,.5,2,900,4500]) {
    const active=[false,true].map(personal=>({personal,pose:{x:100+distance,z:100}}));
    const marks=radarMarks(active,T,108,11,9,null);
    const [a,b]=marks;
    assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>a.size+b.size);
    for (const m of marks) {
      assert.equal(m.edge,distance>420);
      if (distance) assert.ok(m.y>0);
      if (m.edge) assert.equal(m.angle,Math.PI/2);
      assert.ok(Math.hypot(m.x,m.y)>15 && Math.hypot(m.x,m.y)<108);
    }
    const labels=[];
    const canvas=new Proxy({measureText:s=>({width:s.length*6}),fillText:(...args)=>labels.push(args)},
      {get:(target,key)=>target[key] || (()=>{})});
    drawRadar(canvas,active,T,108,11,9,null,1);
    assert.deepEqual(labels.map(l=>l[0]),Array(2).fill(Math.round(distance)+' m'));
    assert.notDeepEqual(labels[0],labels[1]);
  }
});

test('Dubina: both distances fit on a small touch radar even along the same bearing',()=>{
  const T={ox:0,oz:0,c:1,s:0,k:.25,cx:43,cy:43};
  for (const metres of [0,5,85,200,1700,4600]) for (let i=0;i<36;i++) {
    const t=i*Math.PI/18;
    const pose={x:metres*Math.sin(t),z:-metres*Math.cos(t)};
    const active=[{personal:false,pose},{personal:true,pose}];
    const labels=[];
    const canvas=new Proxy({measureText:s=>({width:s.length*5}),fillText:(...args)=>labels.push(args)},
      {get:(target,key)=>target[key] || (()=>{})});
    drawRadar(canvas,active,T,41,6,6,{x:0,z:-350},1);
    assert.equal(labels.length,2,'missing label at '+metres+' m, '+i*10+'°');
    const [[text,x,y],[,u,v]]=labels;
    assert.ok(Math.abs(x-u)>=text.length*5+4 || Math.abs(y-v)>=12);
  }
});
